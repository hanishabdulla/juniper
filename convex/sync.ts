import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalMutation, internalQuery, query } from './_generated/server'
import type { Id } from './_generated/dataModel'
import { requireAuth } from './auth'
import { buildGradeLookup, resolveDeadlineMeta } from './deadlineStatus'
import {
  deadlineKindValidator,
  materialKindValidator,
  priorityValidator,
  transcriptSegmentValidator,
} from './schema'

const MODULE_COLORS = [
  '#1F4E3D',
  '#2E5A88',
  '#8C4A27',
  '#5B4B8A',
  '#2C6E63',
  '#7D3C5C',
]

export const listRuns = query({
  args: {
    sessionToken: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const runs = await ctx.db
      .query('syncRuns')
      .withIndex('by_started')
      .order('desc')
      .take(args.limit ?? 20)
    return runs
  },
})

export const startRun = internalMutation({
  args: {
    source: v.union(
      v.literal('playwright'),
      v.literal('kernel-cloud'),
      v.literal('local-import'),
      v.literal('ical'),
      v.literal('manual'),
    ),
    message: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert('syncRuns', {
      startedAt: Date.now(),
      status: 'running',
      source: args.source,
      stats: {
        modules: 0,
        lectures: 0,
        transcripts: 0,
        materials: 0,
        deadlines: 0,
        announcements: 0,
        grades: 0,
      },
      message: args.message,
      logs: [`[${new Date().toISOString()}] Sync started (${args.source})`],
    })
  },
})

export const finishRun = internalMutation({
  args: {
    runId: v.id('syncRuns'),
    status: v.union(
      v.literal('success'),
      v.literal('auth_required'),
      v.literal('failed'),
    ),
    stats: v.object({
      modules: v.number(),
      lectures: v.number(),
      transcripts: v.number(),
      materials: v.number(),
      deadlines: v.number(),
      announcements: v.number(),
      grades: v.optional(v.number()),
    }),
    message: v.optional(v.string()),
    logs: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.runId, {
      finishedAt: Date.now(),
      status: args.status,
      stats: args.stats,
      message: args.message,
      logs: args.logs.slice(-100),
    })
  },
})

export const checkHashes = internalQuery({
  args: { hashes: v.array(v.string()) },
  handler: async (ctx, args) => {
    const existing: Record<string, string> = {}
    for (const hash of args.hashes) {
      const hit = await ctx.db
        .query('materials')
        .withIndex('by_hash', (q) => q.eq('contentHash', hash))
        .first()
      if (hit?.storageId) {
        existing[hash] = hit.storageId
      }
    }
    return existing
  },
})

export const upsertBatch = internalMutation({
  args: {
    modules: v.optional(
      v.array(
        v.object({
          code: v.string(),
          name: v.string(),
          term: v.string(),
          instructor: v.optional(v.string()),
          credits: v.optional(v.number()),
          description: v.optional(v.string()),
          externalId: v.optional(v.string()),
          minervaUrl: v.optional(v.string()),
          panoptoFolderUrl: v.optional(v.string()),
        }),
      ),
    ),
    lectures: v.optional(
      v.array(
        v.object({
          moduleCode: v.string(),
          title: v.string(),
          lectureDate: v.number(),
          durationSeconds: v.optional(v.number()),
          weekNumber: v.optional(v.number()),
          externalId: v.optional(v.string()),
          panoptoUrl: v.optional(v.string()),
          transcriptText: v.string(),
          transcriptSegments: v.array(transcriptSegmentValidator),
          transcriptFormat: v.optional(v.string()),
          summary: v.optional(v.string()),
          topics: v.optional(v.array(v.string())),
        }),
      ),
    ),
    materials: v.optional(
      v.array(
        v.object({
          moduleCode: v.string(),
          lectureExternalId: v.optional(v.string()),
          title: v.string(),
          kind: materialKindValidator,
          fileName: v.string(),
          mimeType: v.optional(v.string()),
          fileSizeBytes: v.optional(v.number()),
          storageId: v.optional(v.id('_storage')),
          sourceUrl: v.optional(v.string()),
          externalId: v.optional(v.string()),
          contentHash: v.optional(v.string()),
          extractedText: v.optional(v.string()),
          weekNumber: v.optional(v.number()),
        }),
      ),
    ),
    deadlines: v.optional(
      v.array(
        v.object({
          moduleCode: v.optional(v.string()),
          title: v.string(),
          kind: deadlineKindValidator,
          dueAt: v.number(),
          priority: v.optional(priorityValidator),
          weightPercent: v.optional(v.number()),
          description: v.optional(v.string()),
          sourceUrl: v.optional(v.string()),
          externalId: v.optional(v.string()),
        }),
      ),
    ),
    announcements: v.optional(
      v.array(
        v.object({
          moduleCode: v.optional(v.string()),
          title: v.string(),
          body: v.string(),
          postedAt: v.number(),
          externalId: v.optional(v.string()),
          sourceUrl: v.optional(v.string()),
        }),
      ),
    ),
    grades: v.optional(
      v.array(
        v.object({
          moduleCode: v.string(),
          title: v.string(),
          category: v.optional(v.string()),
          score: v.optional(v.number()),
          possible: v.optional(v.number()),
          percentage: v.optional(v.number()),
          displayGrade: v.optional(v.string()),
          status: v.string(),
          isCalculated: v.boolean(),
          dueAt: v.optional(v.number()),
          gradedAt: v.optional(v.number()),
          feedback: v.optional(v.string()),
          externalId: v.optional(v.string()),
        }),
      ),
    ),
  },
  handler: async (ctx, args) => {
    const now = Date.now()
    const stats = {
      modules: 0,
      lectures: 0,
      transcripts: 0,
      materials: 0,
      deadlines: 0,
      announcements: 0,
      grades: 0,
    }

    const existingModules = await ctx.db.query('modules').collect()
    const moduleByCode = new Map<string, Id<'modules'>>(
      existingModules.map((m) => [m.code.toUpperCase(), m._id]),
    )
    let colorCounter = existingModules.length

    const ensureModule = async (codeRaw: string): Promise<Id<'modules'>> => {
      const code = codeRaw.trim().toUpperCase()
      const hit = moduleByCode.get(code)
      if (hit) return hit
      const id = await ctx.db.insert('modules', {
        code,
        name: code,
        term: '2026/27',
        color: MODULE_COLORS[colorCounter++ % MODULE_COLORS.length],
        updatedAt: now,
      })
      moduleByCode.set(code, id)
      return id
    }

    for (const m of args.modules ?? []) {
      const code = m.code.trim().toUpperCase()
      let existing = m.externalId
        ? await ctx.db
            .query('modules')
            .withIndex('by_external_id', (q) => q.eq('externalId', m.externalId))
            .first()
        : null
      if (!existing) {
        existing = await ctx.db
          .query('modules')
          .withIndex('by_code', (q) => q.eq('code', code))
          .first()
      }

      if (existing) {
        await ctx.db.patch(existing._id, {
          name: m.name.trim() || existing.name,
          term: m.term.trim() || existing.term,
          instructor: m.instructor ?? existing.instructor,
          credits: m.credits ?? existing.credits,
          description: m.description ?? existing.description,
          externalId: m.externalId ?? existing.externalId,
          minervaUrl: m.minervaUrl ?? existing.minervaUrl,
          panoptoFolderUrl: m.panoptoFolderUrl ?? existing.panoptoFolderUrl,
          updatedAt: now,
        })
        moduleByCode.set(code, existing._id)
      } else {
        const id = await ctx.db.insert('modules', {
          code,
          name: m.name.trim(),
          term: m.term.trim(),
          instructor: m.instructor,
          credits: m.credits,
          description: m.description,
          color: MODULE_COLORS[colorCounter++ % MODULE_COLORS.length],
          externalId: m.externalId,
          minervaUrl: m.minervaUrl,
          panoptoFolderUrl: m.panoptoFolderUrl,
          updatedAt: now,
        })
        moduleByCode.set(code, id)
      }
      stats.modules++
    }

    const lectureByExternalId = new Map<string, Id<'lectures'>>()

    for (const l of args.lectures ?? []) {
      const moduleId = await ensureModule(l.moduleCode)
      let existing = l.externalId
        ? await ctx.db
            .query('lectures')
            .withIndex('by_external_id', (q) => q.eq('externalId', l.externalId))
            .first()
        : null

      if (!existing) {
        const modLectures = await ctx.db
          .query('lectures')
          .withIndex('by_module', (q) => q.eq('moduleId', moduleId))
          .collect()
        existing =
          modLectures.find(
            (x) => x.title.toLowerCase() === l.title.trim().toLowerCase(),
          ) ?? null
      }

      let lectureId: Id<'lectures'>
      let isNewLecture = false
      if (existing) {
        const hasNewTranscript = l.transcriptText.trim().length > 0
        await ctx.db.patch(existing._id, {
          title: l.title.trim(),
          lectureDate: l.lectureDate,
          durationSeconds: l.durationSeconds ?? existing.durationSeconds,
          weekNumber: l.weekNumber ?? existing.weekNumber,
          externalId: l.externalId ?? existing.externalId,
          panoptoUrl: l.panoptoUrl ?? existing.panoptoUrl,
          transcriptText: hasNewTranscript ? l.transcriptText : existing.transcriptText,
          transcriptSegments:
            l.transcriptSegments.length > 0
              ? l.transcriptSegments
              : existing.transcriptSegments,
          transcriptFormat: l.transcriptFormat ?? existing.transcriptFormat,
          summary: l.summary ?? existing.summary,
          topics: l.topics && l.topics.length > 0 ? l.topics : existing.topics,
          updatedAt: now,
        })
        lectureId = existing._id
      } else {
        isNewLecture = true
        lectureId = await ctx.db.insert('lectures', {
          moduleId,
          title: l.title.trim(),
          lectureDate: l.lectureDate,
          durationSeconds: l.durationSeconds,
          weekNumber: l.weekNumber,
          externalId: l.externalId,
          panoptoUrl: l.panoptoUrl,
          transcriptText: l.transcriptText,
          transcriptSegments: l.transcriptSegments,
          transcriptFormat: l.transcriptFormat ?? 'vtt',
          summary: l.summary,
          topics: l.topics ?? [],
          updatedAt: now,
        })
      }

      if (isNewLecture && l.transcriptText.trim().length > 40) {
        const code = l.moduleCode.trim().toUpperCase()
        const wordCount = l.transcriptText.trim().split(/\s+/).length
        await ctx.scheduler.runAfter(0, internal.mcp.recordEventInternal, {
          eventName: 'juniper.lecture.synced',
          moduleCode: code,
          summary: `New lecture synced: ${code} — ${l.title.trim()} (${wordCount} words)`,
          payloadJson: JSON.stringify({
            lectureId,
            moduleCode: code,
            title: l.title.trim(),
            wordCount,
            panoptoUrl: l.panoptoUrl ?? null,
          }),
        })
        await ctx.scheduler.runAfter(0, internal.openai.autoEnrichLecture, {
          lectureId,
        })
      }

      if (l.externalId) lectureByExternalId.set(l.externalId, lectureId)
      stats.lectures++
      if (l.transcriptText.trim().length > 0) stats.transcripts++
    }

    for (const mat of args.materials ?? []) {
      const moduleId = await ensureModule(mat.moduleCode)
      let lectureId: Id<'lectures'> | undefined
      if (mat.lectureExternalId) {
        lectureId = lectureByExternalId.get(mat.lectureExternalId)
        if (!lectureId) {
          const lec = await ctx.db
            .query('lectures')
            .withIndex('by_external_id', (q) =>
              q.eq('externalId', mat.lectureExternalId),
            )
            .first()
          lectureId = lec?._id
        }
      }

      let existing = mat.externalId
        ? await ctx.db
            .query('materials')
            .withIndex('by_external_id', (q) => q.eq('externalId', mat.externalId))
            .first()
        : null
      if (!existing && mat.contentHash) {
        existing = await ctx.db
          .query('materials')
          .withIndex('by_hash', (q) => q.eq('contentHash', mat.contentHash))
          .first()
      }

      if (existing) {
        await ctx.db.patch(existing._id, {
          moduleId,
          lectureId: lectureId ?? existing.lectureId,
          title: mat.title.trim(),
          kind: mat.kind,
          fileName: mat.fileName,
          mimeType: mat.mimeType ?? existing.mimeType,
          fileSizeBytes: mat.fileSizeBytes ?? existing.fileSizeBytes,
          storageId: mat.storageId ?? existing.storageId,
          sourceUrl: mat.sourceUrl ?? existing.sourceUrl,
          contentHash: mat.contentHash ?? existing.contentHash,
          extractedText: mat.extractedText ?? existing.extractedText,
          weekNumber: mat.weekNumber ?? existing.weekNumber,
        })
      } else {
        await ctx.db.insert('materials', {
          moduleId,
          lectureId,
          title: mat.title.trim(),
          kind: mat.kind,
          fileName: mat.fileName,
          mimeType: mat.mimeType,
          fileSizeBytes: mat.fileSizeBytes,
          storageId: mat.storageId,
          sourceUrl: mat.sourceUrl,
          externalId: mat.externalId,
          contentHash: mat.contentHash,
          extractedText: mat.extractedText,
          weekNumber: mat.weekNumber,
          uploadedAt: now,
        })
      }
      stats.materials++
    }

    for (const d of args.deadlines ?? []) {
      const moduleId = d.moduleCode ? await ensureModule(d.moduleCode) : undefined
      const existing = d.externalId
        ? await ctx.db
            .query('deadlines')
            .withIndex('by_external_id', (q) => q.eq('externalId', d.externalId))
            .first()
        : null

      if (existing) {
        await ctx.db.patch(existing._id, {
          moduleId: moduleId ?? existing.moduleId,
          title: d.title.trim(),
          kind: d.kind,
          dueAt: d.dueAt,
          priority: d.priority ?? existing.priority,
          weightPercent: d.weightPercent ?? existing.weightPercent,
          description: d.description ?? existing.description,
          sourceUrl: d.sourceUrl ?? existing.sourceUrl,
          updatedAt: now,
        })
      } else {
        await ctx.db.insert('deadlines', {
          moduleId,
          title: d.title.trim(),
          kind: d.kind,
          dueAt: d.dueAt,
          status: 'todo',
          priority:
            d.priority ??
            (d.kind === 'exam' || d.kind === 'assignment' ? 'high' : 'medium'),
          weightPercent: d.weightPercent,
          description: d.description,
          sourceUrl: d.sourceUrl,
          externalId: d.externalId,
          updatedAt: now,
        })
      }
      stats.deadlines++
    }

    for (const a of args.announcements ?? []) {
      const moduleId = a.moduleCode ? await ensureModule(a.moduleCode) : undefined
      const existing = a.externalId
        ? await ctx.db
            .query('announcements')
            .withIndex('by_external_id', (q) => q.eq('externalId', a.externalId))
            .first()
        : null

      if (existing) {
        await ctx.db.patch(existing._id, {
          moduleId: moduleId ?? existing.moduleId,
          title: a.title.trim(),
          body: a.body,
          postedAt: a.postedAt,
          sourceUrl: a.sourceUrl ?? existing.sourceUrl,
        })
      } else {
        const annId = await ctx.db.insert('announcements', {
          moduleId,
          title: a.title.trim(),
          body: a.body,
          postedAt: a.postedAt,
          externalId: a.externalId,
          sourceUrl: a.sourceUrl,
          isRead: false,
        })
        const code = a.moduleCode?.trim().toUpperCase() || 'MINERVA'
        await ctx.scheduler.runAfter(0, internal.mcp.recordEventInternal, {
          eventName: 'juniper.announcement.posted',
          moduleCode: code,
          summary: `New announcement: ${code} — ${a.title.trim()}`,
          payloadJson: JSON.stringify({
            announcementId: annId,
            moduleCode: code,
            title: a.title.trim(),
            body: a.body.slice(0, 600),
          }),
        })
      }
      stats.announcements++
    }

    for (const g of args.grades ?? []) {
      const moduleId = await ensureModule(g.moduleCode)
      const existing = g.externalId
        ? await ctx.db
            .query('grades')
            .withIndex('by_external_id', (q) => q.eq('externalId', g.externalId))
            .first()
        : null

      const newlyGraded =
        !g.isCalculated &&
        g.status === 'graded' &&
        (!existing || existing.status !== 'graded')

      if (existing) {
        await ctx.db.patch(existing._id, {
          moduleId,
          title: g.title.trim(),
          category: g.category ?? existing.category,
          score: g.score,
          possible: g.possible,
          percentage: g.percentage,
          displayGrade: g.displayGrade,
          status: g.status,
          isCalculated: g.isCalculated,
          dueAt: g.dueAt ?? existing.dueAt,
          gradedAt: g.gradedAt ?? existing.gradedAt,
          feedback: g.feedback ?? existing.feedback,
          updatedAt: now,
        })
      } else {
        await ctx.db.insert('grades', {
          moduleId,
          title: g.title.trim(),
          category: g.category,
          score: g.score,
          possible: g.possible,
          percentage: g.percentage,
          displayGrade: g.displayGrade,
          status: g.status,
          isCalculated: g.isCalculated,
          dueAt: g.dueAt,
          gradedAt: g.gradedAt,
          feedback: g.feedback,
          externalId: g.externalId,
          updatedAt: now,
        })
      }
      if (newlyGraded) {
        const code = g.moduleCode.trim().toUpperCase()
        await ctx.scheduler.runAfter(0, internal.mcp.recordEventInternal, {
          eventName: 'juniper.grade.released',
          moduleCode: code,
          summary: `Grade released: ${code} — ${g.title.trim()}${g.displayGrade ? ` (${g.displayGrade})` : ''}`,
          payloadJson: JSON.stringify({
            moduleCode: code,
            title: g.title.trim(),
            displayGrade: g.displayGrade ?? null,
            percentage: g.percentage ?? null,
            feedback: g.feedback ?? null,
          }),
        })
      }
      stats.grades++
    }

    if ((args.deadlines?.length ?? 0) > 0 || (args.grades?.length ?? 0) > 0) {
      const [allDeadlines, allGrades] = await Promise.all([
        ctx.db.query('deadlines').collect(),
        ctx.db.query('grades').collect(),
      ])
      const gradeLookup = buildGradeLookup(allGrades)
      for (const d of allDeadlines) {
        if (!d.externalId) continue
        const resolved = resolveDeadlineMeta(d, gradeLookup, now)
        if (d.status !== resolved.status) {
          await ctx.db.patch(d._id, { status: resolved.status, updatedAt: now })
        }
      }
    }

    return stats
  },
})

export const buildContextSnapshot = internalQuery({
  args: {
    moduleCode: v.optional(v.string()),
    includeTranscripts: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const [modules, lectures, materials, rawDeadlines, announcements, grades] =
      await Promise.all([
        ctx.db.query('modules').collect(),
        ctx.db.query('lectures').withIndex('by_date').order('desc').collect(),
        ctx.db.query('materials').order('desc').collect(),
        ctx.db.query('deadlines').withIndex('by_due').order('asc').collect(),
        ctx.db.query('announcements').withIndex('by_posted').order('desc').collect(),
        ctx.db.query('grades').collect(),
      ])

    const now = Date.now()
    const gradeLookup = buildGradeLookup(grades)
    const deadlines = rawDeadlines.map((d) => ({
      ...d,
      status: resolveDeadlineMeta(d, gradeLookup, now).status,
    }))

    const targetModules = args.moduleCode
      ? modules.filter(
          (m) => m.code.toUpperCase() === args.moduleCode!.trim().toUpperCase(),
        )
      : modules.sort((a, b) => a.code.localeCompare(b.code))

    const moduleIds = new Set(targetModules.map((m) => m._id))
    const moduleById = new Map(modules.map((m) => [m._id, m]))
    const includeTranscripts = args.includeTranscripts ?? true

    const filteredDeadlines = deadlines.filter(
      (d) => !args.moduleCode || (d.moduleId && moduleIds.has(d.moduleId)),
    )
    const filteredLectures = lectures.filter((l) => moduleIds.has(l.moduleId))
    const filteredMaterials = materials.filter((m) => moduleIds.has(m.moduleId))
    const filteredAnnouncements = announcements.filter(
      (a) => !args.moduleCode || (a.moduleId && moduleIds.has(a.moduleId)),
    )

    const md: string[] = [
      '# Juniper — University of Leeds Academic Context',
      `Generated: ${new Date().toISOString()}`,
      '',
      '## Active Modules',
      ...targetModules.map(
        (m) =>
          `- **${m.code}** — ${m.name} (${m.term}${m.instructor ? `, ${m.instructor}` : ''})`,
      ),
      '',
      '## Upcoming Deadlines',
      ...filteredDeadlines
        .filter((d) => d.status !== 'done')
        .map((d) => {
          const mod = d.moduleId ? moduleById.get(d.moduleId)?.code : 'GENERAL'
          const due = new Date(d.dueAt).toISOString().slice(0, 16).replace('T', ' ')
          const weight = d.weightPercent ? ` · ${d.weightPercent}%` : ''
          return `- [${d.status}] **${due}** · ${mod} · ${d.title} (${d.kind}${weight})`
        }),
      '',
      '## Recent Announcements',
      ...filteredAnnouncements.slice(0, 15).map((a) => {
        const mod = a.moduleId ? moduleById.get(a.moduleId)?.code : 'MINERVA'
        return `### ${mod}: ${a.title} (${new Date(a.postedAt).toISOString().slice(0, 10)})\n${a.body}\n`
      }),
      '## Lectures & Transcripts',
      ...filteredLectures.map((l) => {
        const mod = moduleById.get(l.moduleId)?.code ?? 'MODULE'
        const date = new Date(l.lectureDate).toISOString().slice(0, 10)
        const parts = [`### ${mod} — ${date} — ${l.title}`]
        if (l.summary) parts.push(`**Summary:** ${l.summary}`)
        if (l.notes) parts.push(`**Notes:**\n${l.notes}`)
        if (includeTranscripts && l.transcriptText.trim()) {
          parts.push(`**Transcript:**\n${l.transcriptText.trim()}`)
        }
        parts.push('')
        return parts.join('\n')
      }),
    ]

    return {
      generatedAt: Date.now(),
      markdown: md.join('\n'),
      data: {
        modules: targetModules,
        deadlines: filteredDeadlines,
        announcements: filteredAnnouncements.slice(0, 25),
        materials: filteredMaterials.map((m) => ({
          id: m._id,
          moduleCode: moduleById.get(m.moduleId)?.code,
          title: m.title,
          kind: m.kind,
          fileName: m.fileName,
          weekNumber: m.weekNumber,
        })),
        lectures: filteredLectures.map((l) => ({
          id: l._id,
          moduleCode: moduleById.get(l.moduleId)?.code,
          title: l.title,
          lectureDate: l.lectureDate,
          durationSeconds: l.durationSeconds,
          summary: l.summary,
          topics: l.topics,
          notes: l.notes,
          transcriptText: includeTranscripts ? l.transcriptText : undefined,
        })),
      },
    }
  },
})

export const getFullContextMarkdown = query({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const [modules, lectures, rawDeadlines, announcements, grades] = await Promise.all([
      ctx.db.query('modules').collect(),
      ctx.db.query('lectures').withIndex('by_date').order('desc').collect(),
      ctx.db.query('deadlines').withIndex('by_due').order('asc').collect(),
      ctx.db.query('announcements').withIndex('by_posted').order('desc').take(15),
      ctx.db.query('grades').collect(),
    ])

    const now = Date.now()
    const gradeLookup = buildGradeLookup(grades)
    const deadlines = rawDeadlines.map((d) => ({
      ...d,
      status: resolveDeadlineMeta(d, gradeLookup, now).status,
    }))

    const moduleById = new Map(modules.map((m) => [m._id, m]))
    const lines: string[] = [
      '# Juniper — Full Academic Context',
      `Exported: ${new Date().toISOString()}`,
      '',
      '## Modules',
      ...modules
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((m) => `- **${m.code}** — ${m.name} (${m.term})`),
      '',
      '## Open Deadlines',
      ...deadlines
        .filter((d) => d.status !== 'done')
        .map((d) => {
          const code = d.moduleId ? moduleById.get(d.moduleId)?.code : 'GENERAL'
          return `- ${new Date(d.dueAt).toISOString().slice(0, 10)} | ${code} | ${d.title} (${d.kind}${d.weightPercent ? `, ${d.weightPercent}%` : ''})`
        }),
      '',
      '## Recent Announcements',
      ...announcements.map((a) => {
        const code = a.moduleId ? moduleById.get(a.moduleId)?.code : 'MINERVA'
        return `- ${new Date(a.postedAt).toISOString().slice(0, 10)} | ${code} | **${a.title}**: ${a.body}`
      }),
      '',
      '## Lecture Transcripts',
      ...lectures.map((l) => {
        const code = moduleById.get(l.moduleId)?.code ?? 'MODULE'
        const date = new Date(l.lectureDate).toISOString().slice(0, 10)
        return [
          `### ${code} — ${date} — ${l.title}`,
          l.summary ? `> ${l.summary}` : '',
          l.notes ? `**Notes:**\n${l.notes}` : '',
          l.transcriptText.trim() ? `**Transcript:**\n${l.transcriptText.trim()}` : '',
          '',
        ]
          .filter(Boolean)
          .join('\n')
      }),
    ]

    return lines.join('\n')
  },
})
