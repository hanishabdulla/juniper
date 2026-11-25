import type { BrowserContext, Page } from 'playwright'
import { inferModuleCode, parseTranscript } from '../../src/lib/parsers'
import { navigateWithSilentSso } from './auth'
import { type SyncLectureInput } from './types'

interface PanoptoSessionRow {
  DeliveryID?: string
  SessionID?: string
  SessionName?: string
  FolderName?: string
  StartTime?: string
  Duration?: number
  ViewerUrl?: string
}

export interface PanoptoScrapeOptions {
  baseUrl: string
  discoveredIds: Array<{ sessionId: string; moduleCode: string; title?: string }>
  allowedModules?: Set<string>
  moduleFilter?: string
  maxSessions?: number
  log: (msg: string) => void
}

function parsePanoptoDate(raw?: string): number {
  if (!raw) return Date.now()
  const wcf = raw.match(/\/Date\((\d+)(?:[+-]\d+)?\)\//)
  if (wcf?.[1]) return Number(wcf[1])
  const parsed = Date.parse(raw)
  return Number.isNaN(parsed) ? Date.now() : parsed
}

/**
 * Downloads Panopto captions for a session.
 * University of Leeds uses `language=1` (English - United Kingdom) by default,
 * with fallback to `language=0` (en-US), `language=2`, and `DeliveryInfo.aspx`.
 */
async function downloadPanoptoTranscript(
  context: BrowserContext,
  baseUrl: string,
  sessionId: string,
): Promise<{ raw: string; hint: string } | null> {
  const cleanBase = baseUrl.replace(/\/$/, '')
  const encodedId = encodeURIComponent(sessionId)

  // 1. Primary: Panopto GenerateSRT.ashx (UK language=1 first, then US language=0, then 2)
  const languages = [1, 0, 2]
  for (const lang of languages) {
    const url = `${cleanBase}/Panopto/Pages/Transcription/GenerateSRT.ashx?id=${encodedId}&language=${lang}`
    try {
      const resp = await context.request.get(url, { timeout: 25_000 })
      if (!resp.ok()) continue
      const text = await resp.text()
      if (
        text &&
        text.trim().length > 20 &&
        !/<html|<!doctype/i.test(text.slice(0, 250))
      ) {
        return { raw: text, hint: 'transcript.srt' }
      }
    } catch {
      // try next language
    }
  }

  // 2. Fallback: DeliveryInfo.aspx JSON captions (also try language=1 first, then 0)
  for (const lang of ['1', '0']) {
    try {
      const infoResp = await context.request.post(
        `${cleanBase}/Panopto/Pages/Viewer/DeliveryInfo.aspx`,
        {
          form: {
            deliveryId: sessionId,
            getCaptions: 'true',
            language: lang,
            responseType: 'json',
          },
          timeout: 25_000,
        },
      )
      if (!infoResp.ok()) continue
      const json = (await infoResp.json().catch(() => null)) as Array<{
        Caption?: string
        Time?: number
      }> | null
      if (Array.isArray(json) && json.length > 0) {
        const lines = json
          .filter((c) => c.Caption?.trim())
          .map((c) => {
            const total = Math.max(0, Math.floor(c.Time ?? 0))
            const h = Math.floor(total / 3600)
            const m = Math.floor((total % 3600) / 60)
            const s = total % 60
            const ts = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
            return `[${ts}] ${c.Caption!.trim()}`
          })
        if (lines.length > 0) {
          return { raw: lines.join('\n'), hint: 'delivery-info.txt' }
        }
      }
    } catch {
      // try next
    }
  }

  return null
}

async function listPanoptoSessions(
  page: Page,
  maxSessions: number,
): Promise<PanoptoSessionRow[]> {
  const apiRows = await page.evaluate(async (maxResults) => {
    try {
      const res = await fetch('/Panopto/Services/Data.svc/GetSessions', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({
          queryParameters: {
            query: null,
            bookmarked: false,
            getFolderData: true,
            isSharedWithMe: false,
            maxResults,
            page: 0,
            sortColumn: 1,
            sortAscending: false,
          },
        }),
      })
      if (!res.ok) return null
      const data = await res.json()
      return data?.d?.Results ?? null
    } catch {
      return null
    }
  }, maxSessions)

  if (Array.isArray(apiRows) && apiRows.length > 0) {
    return apiRows as PanoptoSessionRow[]
  }

  return await page.evaluate(() => {
    const links = Array.from(
      document.querySelectorAll<HTMLAnchorElement>('a[href*="Viewer.aspx?id="]'),
    )
    const rows: PanoptoSessionRow[] = []
    const seen = new Set<string>()
    for (const a of links) {
      const match = a.href.match(/[?&]id=([0-9a-f-]{36})/i)
      if (!match?.[1] || seen.has(match[1])) continue
      seen.add(match[1])
      rows.push({
        DeliveryID: match[1],
        SessionName: a.textContent?.trim() || 'Recorded Lecture',
        ViewerUrl: a.href,
      })
    }
    return rows
  })
}

/**
 * Deterministic University of Leeds Panopto session + caption transcript fetcher.
 */
export async function scrapePanopto(
  context: BrowserContext,
  opts: PanoptoScrapeOptions,
): Promise<SyncLectureInput[]> {
  const page = await context.newPage()
  const lectures: SyncLectureInput[] = []
  const cleanBase = opts.baseUrl.replace(/\/$/, '')

  try {
    const listUrl = `${cleanBase}/Panopto/Pages/Sessions/List.aspx`
    opts.log(`Opening Panopto: ${listUrl}`)
    await navigateWithSilentSso(page, listUrl, 'Panopto', opts.log)

    const sessionRows = await listPanoptoSessions(page, opts.maxSessions ?? 60)
    opts.log(`Found ${sessionRows.length} Panopto sessions in feed`)

    const byId = new Map<
      string,
      {
        sessionId: string
        title: string
        moduleCode: string
        lectureDate: number
        durationSeconds?: number
        viewerUrl: string
      }
    >()

    for (const row of sessionRows) {
      const id = row.DeliveryID ?? row.SessionID
      if (!id) continue
      const title = row.SessionName?.trim() || 'Recorded Lecture'
      const folder = row.FolderName?.trim() || ''
      const moduleCode =
        inferModuleCode(folder) ?? inferModuleCode(title) ?? 'GENERAL'
      byId.set(id, {
        sessionId: id,
        title,
        moduleCode,
        lectureDate: parsePanoptoDate(row.StartTime),
        durationSeconds: row.Duration ? Math.round(row.Duration) : undefined,
        viewerUrl:
          row.ViewerUrl ??
          `${cleanBase}/Panopto/Pages/Viewer.aspx?id=${encodeURIComponent(id)}`,
      })
    }

    for (const disc of opts.discoveredIds) {
      const existing = byId.get(disc.sessionId)
      if (existing) {
        if (existing.moduleCode === 'GENERAL' && disc.moduleCode) {
          existing.moduleCode = disc.moduleCode
        }
      } else {
        byId.set(disc.sessionId, {
          sessionId: disc.sessionId,
          title: disc.title || `Panopto Lecture ${disc.sessionId.slice(0, 8)}`,
          moduleCode: disc.moduleCode,
          lectureDate: Date.now(),
          viewerUrl: `${cleanBase}/Panopto/Pages/Viewer.aspx?id=${encodeURIComponent(disc.sessionId)}`,
        })
      }
    }

    for (const item of byId.values()) {
      const upperCode = item.moduleCode.toUpperCase()
      if (
        opts.allowedModules &&
        opts.allowedModules.size > 0 &&
        !opts.allowedModules.has(upperCode)
      ) {
        continue
      }
      if (
        opts.moduleFilter &&
        !upperCode.includes(opts.moduleFilter.toUpperCase())
      ) {
        continue
      }

      const caption = await downloadPanoptoTranscript(
        context,
        cleanBase,
        item.sessionId,
      )
      const parsed = caption
        ? parseTranscript(caption.raw, caption.hint)
        : { plainText: '', segments: [], format: 'plain' as const }

      const weekMatch = item.title.match(/\b(?:week|w|lecture|lec)\s*0?(\d{1,2})\b/i)

      lectures.push({
        moduleCode: item.moduleCode,
        title: item.title,
        lectureDate: item.lectureDate,
        durationSeconds: item.durationSeconds,
        weekNumber: weekMatch ? Number(weekMatch[1]) : undefined,
        externalId: `panopto_${item.sessionId}`,
        panoptoUrl: item.viewerUrl,
        transcriptText: parsed.plainText,
        transcriptSegments: parsed.segments,
        transcriptFormat: parsed.format,
        topics: [],
      })

      opts.log(
        `  [${item.moduleCode}] ${item.title} — ${
          parsed.segments.length > 0
            ? `${parsed.segments.length} caption cues (${parsed.plainText.split(/\s+/).length} words)`
            : 'no captions available'
        }`,
      )
    }
  } finally {
    await page.close()
  }

  return lectures
}
