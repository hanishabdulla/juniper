import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { BrowserContext } from 'playwright'
import {
  classifyDeadlineKind,
  classifyMaterialKind,
  inferModuleCode,
} from '../../src/lib/parsers'
import { isAuthRedirectUrl, navigateWithSilentSso } from './auth'
import {
  AuthExpiredError,
  type SyncAnnouncementInput,
  type SyncDeadlineInput,
  type SyncGradeInput,
  type SyncMaterialInput,
  type SyncModuleInput,
} from './types'

export { isAuthRedirectUrl }

interface UltraMembership {
  courseId: string
  course?: {
    id: string
    courseId?: string
    name?: string
    description?: string
    term?: { name?: string }
    effectiveAvailability?: { available?: string }
  }
}

interface UltraContentItem {
  id: string
  title?: string
  body?: string
  contentHandler?: string | { id?: string; url?: string }
  contentDetail?: {
    'resource/x-bb-file'?: {
      file?: {
        permanentUrl?: string
        viewerUrl?: string
        fileName?: string
        mimeType?: string
        fileSize?: number
      }
    }
    'resource/x-bb-externallink'?: {
      url?: string
    }
    'resource/x-bb-folder'?: {
      isFolder?: boolean
    }
  }
}

interface UltraAnnouncement {
  id: string
  title?: string | { rawValue?: string }
  body?: string | { rawText?: string; displayText?: string; rawValue?: string }
  createdDate?: string
  modifiedDate?: string
  created?: string
  modified?: string
}

interface UltraCalendarItem {
  itemSourceId?: string
  id?: string
  calendarId?: string
  calendarNameLocalizable?: { rawValue?: string }
  title?: string
  description?: string
  startDate?: string
  endDate?: string
  start?: string
  end?: string
}

interface UltraGradeColumn {
  id: string
  effectiveColumnName?: string
  columnName?: string
  possible?: number
  visible?: boolean
  visibleInBook?: boolean
  deleted?: boolean
  calculationType?: string
  dueDate?: string
  gradebookCategory?: { title?: string }
}

interface UltraGradeEntry {
  id: string
  columnId: string
  effectiveScore?: number | null
  averageScore?: number | null
  pointsPossible?: number | null
  status?: string
  isExempt?: boolean
  isCalculatedColumnGrade?: boolean
  studentReviewedTimestamp?: string
  displayGrade?: { score?: number | null; text?: string | null }
  feedback?: string | { rawText?: string; displayText?: string }
}

export interface MinervaScrapeOptions {
  baseUrl: string
  downloadDir: string
  moduleFilter?: string
  skipFiles?: boolean
  maxFileSizeBytes?: number
  log: (msg: string) => void
}

export interface MinervaScrapeResult {
  modules: SyncModuleInput[]
  materials: SyncMaterialInput[]
  deadlines: SyncDeadlineInput[]
  announcements: SyncAnnouncementInput[]
  grades: SyncGradeInput[]
  discoveredPanoptoIds: Array<{ sessionId: string; moduleCode: string; title?: string }>
}

const CONTAINER_HANDLERS = new Set([
  'resource/x-bb-folder',
  'resource/x-bb-lesson',
  'resource/x-bb-document',
])

function getHandlerId(handler: UltraContentItem['contentHandler']): string {
  if (typeof handler === 'string') return handler
  return handler?.id ?? ''
}

function extractTextField(val: unknown): string {
  if (typeof val === 'string') return val
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>
    for (const k of ['displayText', 'rawText', 'rawValue', 'text', 'web']) {
      if (typeof obj[k] === 'string' && obj[k]) return obj[k] as string
    }
  }
  return ''
}

function stripHtml(input: unknown): string {
  const html = extractTextField(input)
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\/(p|div|li|br|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function extractPanoptoSessionIds(text: string): string[] {
  const ids = new Set<string>()
  const patterns = [
    /panopto[^"'\s<>]*[?&]id=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi,
    /Sessions\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi,
  ]
  for (const re of patterns) {
    let m: RegExpExecArray | null
    while ((m = re.exec(text)) !== null) {
      if (m[1]) ids.add(m[1])
    }
  }
  return Array.from(ids)
}

function safeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 140)
}

function cleanLeedsModuleTitle(rawName: string, code: string): string {
  // e.g. "26/27(3) COMP2850 Software Engineering (41382)" -> "Software Engineering"
  return (
    rawName
      .replace(/^\d{2}\/\d{2}\([^)]*\)\s*/i, '')
      .replace(new RegExp(`\\b${code}\\b`, 'i'), '')
      .replace(/\(\d{4,6}\)\s*$/, '')
      .replace(/^[\s\-–:|]+/, '')
      .trim() || rawName
  )
}

/**
 * Deterministic University of Leeds Minerva (Blackboard Ultra) scraper.
 * Uses Leeds Minerva's authenticated internal `/learn/api/v1/...` JSON APIs
 * directly via Playwright's authenticated `context.request`.
 */
export async function scrapeMinerva(
  context: BrowserContext,
  opts: MinervaScrapeOptions,
): Promise<MinervaScrapeResult> {
  const baseUrl = opts.baseUrl.replace(/\/$/, '')
  const maxFileBytes = opts.maxFileSizeBytes ?? 25 * 1024 * 1024
  const page = await context.newPage()
  const result: MinervaScrapeResult = {
    modules: [],
    materials: [],
    deadlines: [],
    announcements: [],
    grades: [],
    discoveredPanoptoIds: [],
  }

  async function apiGet<T>(apiPath: string): Promise<T | null> {
    try {
      const resp = await context.request.get(`${baseUrl}${apiPath}`, {
        timeout: 25_000,
        headers: { Accept: 'application/json' },
      })
      if (!resp.ok()) return null
      return (await resp.json().catch(() => null)) as T | null
    } catch {
      return null
    }
  }

  try {
    const ultraUrl = `${baseUrl}/ultra/course`
    opts.log(`Opening Minerva: ${ultraUrl}`)
    await navigateWithSilentSso(page, ultraUrl, 'Minerva', opts.log)

    // 1. Fetch authenticated user ID via Ultra v1 API
    const me = await apiGet<{ id?: string; userName?: string }>(
      '/learn/api/v1/users/me',
    )
    if (!me?.id) {
      throw new AuthExpiredError(
        'Minerva /learn/api/v1/users/me returned unauthorized. Run login to refresh Leeds SSO.',
      )
    }

    // 2. Fetch enrolled courses via Ultra v1 memberships API
    const memberships = await apiGet<{ results?: UltraMembership[] }>(
      `/learn/api/v1/users/${encodeURIComponent(me.id)}/memberships?expand=course.effectiveAvailability,course.term&limit=200`,
    )

    const allCourses = (memberships?.results ?? [])
      .map((m) => m.course)
      .filter((c): c is NonNullable<UltraMembership['course']> => Boolean(c?.id))

    // Keep taught modules that carry a Leeds module code (e.g. COMP2850, COMP2860, COMP2870)
    // Prefer the most recent academic term if multiple years exist
    const taughtCourses = allCourses.filter((c) => {
      const code = inferModuleCode(c.courseId ?? '') ?? inferModuleCode(c.name ?? '')
      if (!code) return false
      if (c.effectiveAvailability?.available === 'No') return false
      return true
    })

    // Detect newest academic year prefix (e.g. "202627") if present so archived prior-year modules don't drown current ones
    const terms = taughtCourses
      .map((c) => c.term?.name)
      .filter((t): t is string => Boolean(t && /^\d{6}$/.test(t)))
      .sort()
    const latestTerm = terms[terms.length - 1]
    const activeCourses = latestTerm
      ? taughtCourses.filter((c) => !c.term?.name || c.term.name === latestTerm)
      : taughtCourses

    opts.log(
      `Discovered ${activeCourses.length} active Leeds Minerva modules${latestTerm ? ` (term ${latestTerm})` : ''} out of ${allCourses.length} total memberships`,
    )

    const courseIdToCode = new Map<string, string>()

    for (const course of activeCourses) {
      const rawName = course.name?.trim() || course.courseId || course.id
      const code =
        inferModuleCode(course.courseId ?? '') ??
        inferModuleCode(rawName) ??
        course.id.slice(0, 12).toUpperCase()

      if (opts.moduleFilter && !code.includes(opts.moduleFilter.toUpperCase())) {
        continue
      }

      courseIdToCode.set(course.id, code)
      const cleanTitle = cleanLeedsModuleTitle(rawName, code)
      const courseUrl = `${baseUrl}/ultra/courses/${course.id}/outline`
      const termLabel = course.term?.name
        ? `${course.term.name.slice(0, 4)}/${course.term.name.slice(4)}`
        : '2026/27'

      result.modules.push({
        code,
        name: cleanTitle,
        term: termLabel,
        description: course.description ? stripHtml(course.description) : undefined,
        externalId: `minerva_${course.id}`,
        minervaUrl: courseUrl,
      })

      // 3. Walk course content tree via `/contents/ROOT/children` (BFS, max depth 4)
      const queue: Array<{ contentId: string; depth: number; folderLabel?: string }> = [
        { contentId: 'ROOT', depth: 0 },
      ]
      const visited = new Set<string>()
      let courseMaterials = 0

      while (queue.length > 0 && visited.size < 250) {
        const next = queue.shift()!
        if (next.depth > 4) continue

        const listing = await apiGet<{ results?: UltraContentItem[] }>(
          `/learn/api/v1/courses/${encodeURIComponent(course.id)}/contents/${encodeURIComponent(next.contentId)}/children?limit=100`,
        )

        for (const item of listing?.results ?? []) {
          if (!item.id || visited.has(item.id)) continue
          visited.add(item.id)

          const title = stripHtml(item.title) || 'Untitled Material'
          const handler = getHandlerId(item.contentHandler)
          const bodyText = extractTextField(item.body)
          const extUrl = item.contentDetail?.['resource/x-bb-externallink']?.url ?? ''

          for (const pid of extractPanoptoSessionIds(`${bodyText} ${extUrl}`)) {
            result.discoveredPanoptoIds.push({
              sessionId: pid,
              moduleCode: code,
              title,
            })
          }

          // Handle direct file items (`resource/x-bb-file`) — slides, PDFs, handbooks, lab sheets
          if (handler === 'resource/x-bb-file') {
            let fileInfo = item.contentDetail?.['resource/x-bb-file']?.file
            if (!fileInfo?.permanentUrl) {
              const detail = await apiGet<UltraContentItem>(
                `/learn/api/v1/courses/${encodeURIComponent(course.id)}/contents/${encodeURIComponent(item.id)}`,
              )
              fileInfo = detail?.contentDetail?.['resource/x-bb-file']?.file
            }

            if (fileInfo?.permanentUrl) {
              const fileName = fileInfo.fileName?.trim() || `${safeFileName(title)}.pdf`
              const downloadUrl = fileInfo.permanentUrl.startsWith('http')
                ? fileInfo.permanentUrl
                : `${baseUrl}${fileInfo.permanentUrl}`
              const weekContext = `${next.folderLabel ?? ''} ${title} ${fileName}`
              const weekMatch = weekContext.match(/\b(?:week|w)\s*0?(\d{1,2})\b/i)

              let localFilePath: string | undefined
              let contentHash: string | undefined
              let fileSizeBytes = fileInfo.fileSize

              if (!opts.skipFiles && (!fileSizeBytes || fileSizeBytes <= maxFileBytes)) {
                try {
                  const resp = await context.request.get(downloadUrl, { timeout: 30_000 })
                  if (resp.ok()) {
                    const buf = await resp.body()
                    if (buf.byteLength <= maxFileBytes) {
                      fileSizeBytes = buf.byteLength
                      contentHash = crypto.createHash('sha256').update(buf).digest('hex')
                      const modDir = path.join(opts.downloadDir, 'modules', code, 'materials')
                      await fs.mkdir(modDir, { recursive: true })
                      localFilePath = path.join(modDir, safeFileName(fileName))
                      await fs.writeFile(localFilePath, buf)
                    }
                  }
                } catch (err) {
                  opts.log(`Skipped download for ${fileName}: ${(err as Error).message}`)
                }
              }

              result.materials.push({
                moduleCode: code,
                title: next.folderLabel ? `${next.folderLabel} — ${title}` : title,
                kind: classifyMaterialKind(fileName, `${next.folderLabel ?? ''} ${title}`),
                fileName,
                mimeType: fileInfo.mimeType,
                fileSizeBytes,
                localFilePath,
                contentHash,
                sourceUrl: downloadUrl,
                externalId: `minerva_file_${item.id}`,
                weekNumber: weekMatch ? Number(weekMatch[1]) : undefined,
              })
              courseMaterials++
            }
            continue
          }

          // Recurse into folders, lessons, and Ultra documents
          if (
            CONTAINER_HANDLERS.has(handler) ||
            item.contentDetail?.['resource/x-bb-folder']?.isFolder
          ) {
            queue.push({
              contentId: item.id,
              depth: next.depth + 1,
              folderLabel: title,
            })
          }
        }
      }

      // 4. Fetch course announcements via Ultra v1 API
      const annRes = await apiGet<{ results?: UltraAnnouncement[] }>(
        `/learn/api/v1/courses/${encodeURIComponent(course.id)}/announcements?limit=25`,
      )
      for (const a of annRes?.results ?? []) {
        const postedAt =
          Date.parse(a.createdDate ?? a.created ?? a.modifiedDate ?? a.modified ?? '') ||
          Date.now()
        result.announcements.push({
          moduleCode: code,
          title: stripHtml(a.title) || 'Minerva Announcement',
          body: stripHtml(a.body),
          postedAt,
          externalId: `minerva_ann_${a.id}`,
          sourceUrl: courseUrl,
        })
      }

      // 5. Fetch course gradebook columns + student grades
      const [colsRes, gradesRes] = await Promise.all([
        apiGet<{ results?: UltraGradeColumn[] }>(
          `/learn/api/v1/courses/${encodeURIComponent(course.id)}/gradebook/columns?includeInvisible=false&limit=100`,
        ),
        apiGet<{ results?: UltraGradeEntry[] }>(
          `/learn/api/v1/courses/${encodeURIComponent(course.id)}/gradebook/grades?userId=${encodeURIComponent(me.id)}&limit=100`,
        ),
      ])

      const gradeByColumn = new Map<string, UltraGradeEntry>(
        (gradesRes?.results ?? []).map((g) => [g.columnId, g]),
      )

      let courseGradedCount = 0
      for (const col of colsRes?.results ?? []) {
        if (col.deleted || col.visible === false || col.visibleInBook === false) continue
        const title = (col.effectiveColumnName || col.columnName || '').trim()
        if (!title) continue

        const entry = gradeByColumn.get(col.id)
        const rawScore =
          entry?.effectiveScore ??
          entry?.displayGrade?.score ??
          entry?.averageScore ??
          undefined
        const score = typeof rawScore === 'number' && !Number.isNaN(rawScore) ? rawScore : undefined
        const rawPossible = entry?.pointsPossible ?? col.possible
        const possible =
          typeof rawPossible === 'number' && rawPossible > 0 ? rawPossible : undefined

        const isCalculated =
          Boolean(entry?.isCalculatedColumnGrade) ||
          (Boolean(col.calculationType) && col.calculationType !== 'NON_CALCULATED')

        let status = 'ungraded'
        if (entry?.isExempt) status = 'exempt'
        else if (entry?.status === 'GRADED' || score !== undefined) status = 'graded'
        else if (entry?.status === 'NEEDS_GRADING' || entry?.status === 'IN_PROGRESS') {
          status = 'submitted'
        }

        // Skip unattempted "LATE/RESUBMISSIONS" shadow columns so the gradebook stays clean
        if (status === 'ungraded' && /\blate\s*\/\s*resubmission/i.test(title)) {
          continue
        }

        const percentage =
          score !== undefined && possible !== undefined
            ? Math.round((score / possible) * 1000) / 10
            : undefined

        const displayGrade =
          entry?.displayGrade?.text?.trim() ||
          (score !== undefined && possible !== undefined
            ? `${score} / ${possible}`
            : score !== undefined
              ? `${score}`
              : undefined)

        const rawCategory = col.gradebookCategory?.title?.replace(/\.name$/i, '').trim()
        const dueAt = col.dueDate ? Date.parse(col.dueDate) || undefined : undefined
        const gradedAt = entry?.studentReviewedTimestamp
          ? Date.parse(entry.studentReviewedTimestamp) || undefined
          : undefined
        const feedback = entry?.feedback ? stripHtml(entry.feedback) || undefined : undefined

        if (status === 'graded' && !isCalculated) courseGradedCount++

        result.grades.push({
          moduleCode: code,
          title,
          category: rawCategory || undefined,
          score,
          possible,
          percentage,
          displayGrade,
          status,
          isCalculated,
          dueAt,
          gradedAt,
          feedback,
          externalId: `minerva_grade_${course.id}_${col.id}`,
        })
      }

      opts.log(
        `  [${code}] ${cleanTitle} — ${courseMaterials} files, ${annRes?.results?.length ?? 0} announcements, ${courseGradedCount} graded marks`,
      )
    }

    // 5. Fetch Minerva calendar deadlines (`calendarItems`)
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
    const until = new Date(Date.now() + 150 * 24 * 60 * 60 * 1000).toISOString()
    const calRes = await apiGet<{ results?: UltraCalendarItem[] }>(
      `/learn/api/v1/calendars/calendarItems?since=${encodeURIComponent(since)}&until=${encodeURIComponent(until)}&limit=100`,
    )
    for (const cal of calRes?.results ?? []) {
      const dueAt = Date.parse(cal.endDate ?? cal.startDate ?? cal.end ?? cal.start ?? '')
      if (!cal.title || Number.isNaN(dueAt)) continue
      const desc = cal.description ? stripHtml(cal.description) : undefined
      const calLabel = cal.calendarNameLocalizable?.rawValue ?? ''
      const moduleCode =
        (cal.calendarId ? courseIdToCode.get(cal.calendarId) : undefined) ??
        inferModuleCode(calLabel) ??
        inferModuleCode(cal.title) ??
        (desc ? inferModuleCode(desc) : undefined)

      if (
        courseIdToCode.size > 0 &&
        moduleCode &&
        !Array.from(courseIdToCode.values()).includes(moduleCode)
      ) {
        continue
      }
      if (
        opts.moduleFilter &&
        moduleCode &&
        !moduleCode.includes(opts.moduleFilter.toUpperCase())
      ) {
        continue
      }

      result.deadlines.push({
        moduleCode,
        title: cal.title.trim(),
        kind: classifyDeadlineKind(cal.title, desc),
        dueAt,
        description: desc,
        externalId: `minerva_cal_${cal.itemSourceId ?? cal.id ?? `${cal.calendarId}_${dueAt}`}`,
      })
    }
    opts.log(`Fetched ${result.deadlines.length} Minerva calendar deadlines`)
  } finally {
    await page.close()
  }

  return result
}
