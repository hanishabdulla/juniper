import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { requireAuth } from './auth'
import { transcriptSegmentValidator } from './schema'

export const list = query({
  args: {
    sessionToken: v.optional(v.string()),
    moduleId: v.optional(v.id('modules')),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const allModules = await ctx.db.query('modules').collect()
    const moduleMap = new Map(allModules.map((m) => [m._id, m]))

    const lectures = args.moduleId
      ? await ctx.db
          .query('lectures')
          .withIndex('by_module', (q) => q.eq('moduleId', args.moduleId!))
          .order('desc')
          .collect()
      : await ctx.db.query('lectures').withIndex('by_date').order('desc').collect()

    const sliced = args.limit ? lectures.slice(0, args.limit) : lectures

    return sliced.map((l) => {
      const mod = moduleMap.get(l.moduleId)
      const wordCount = l.transcriptText.trim()
        ? l.transcriptText.trim().split(/\s+/).length
        : 0
      return {
        _id: l._id,
        moduleId: l.moduleId,
        moduleCode: mod?.code ?? 'MODULE',
        moduleName: mod?.name ?? 'Unknown Module',
        moduleColor: mod?.color ?? '#1F4E3D',
        title: l.title,
        lectureDate: l.lectureDate,
        durationSeconds: l.durationSeconds,
        weekNumber: l.weekNumber,
        panoptoUrl: l.panoptoUrl,
        summary: l.summary,
        topics: l.topics,
        wordCount,
        segmentCount: l.transcriptSegments.length,
        hasTranscript: wordCount > 0,
        hasNotes: Boolean(l.notes?.trim()),
      }
    })
  },
})

export const get = query({
  args: { sessionToken: v.optional(v.string()), id: v.id('lectures') },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const lecture = await ctx.db.get(args.id)
    if (!lecture) return null

    const [mod, rawMaterials] = await Promise.all([
      ctx.db.get(lecture.moduleId),
      ctx.db
        .query('materials')
        .withIndex('by_lecture', (q) => q.eq('lectureId', args.id))
        .collect(),
    ])

    const materials = await Promise.all(
      rawMaterials.map(async (m) => ({
        ...m,
        fileUrl: m.storageId ? await ctx.storage.getUrl(m.storageId) : null,
      })),
    )

    return {
      ...lecture,
      module: mod,
      materials,
    }
  },
})

export const create = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    moduleId: v.id('modules'),
    title: v.string(),
    lectureDate: v.number(),
    durationSeconds: v.optional(v.number()),
    weekNumber: v.optional(v.number()),
    panoptoUrl: v.optional(v.string()),
    transcriptText: v.optional(v.string()),
    transcriptSegments: v.optional(v.array(transcriptSegmentValidator)),
    transcriptFormat: v.optional(v.string()),
    summary: v.optional(v.string()),
    topics: v.optional(v.array(v.string())),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    return await ctx.db.insert('lectures', {
      moduleId: args.moduleId,
      title: args.title.trim(),
      lectureDate: args.lectureDate,
      durationSeconds: args.durationSeconds,
      weekNumber: args.weekNumber,
      panoptoUrl: args.panoptoUrl?.trim() || undefined,
      transcriptText: args.transcriptText ?? '',
      transcriptSegments: args.transcriptSegments ?? [],
      transcriptFormat: args.transcriptFormat ?? 'manual',
      summary: args.summary?.trim() || undefined,
      topics: args.topics ?? [],
      notes: args.notes,
      updatedAt: Date.now(),
    })
  },
})

export const updateNotes = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    id: v.id('lectures'),
    notes: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    await ctx.db.patch(args.id, {
      notes: args.notes,
      updatedAt: Date.now(),
    })
  },
})

export const updateTranscript = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    id: v.id('lectures'),
    transcriptText: v.string(),
    transcriptSegments: v.array(transcriptSegmentValidator),
    transcriptFormat: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    await ctx.db.patch(args.id, {
      transcriptText: args.transcriptText,
      transcriptSegments: args.transcriptSegments,
      transcriptFormat: args.transcriptFormat ?? 'manual',
      updatedAt: Date.now(),
    })
  },
})

export const remove = mutation({
  args: { sessionToken: v.optional(v.string()), id: v.id('lectures') },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const linked = await ctx.db
      .query('materials')
      .withIndex('by_lecture', (q) => q.eq('lectureId', args.id))
      .collect()
    for (const m of linked) {
      await ctx.db.patch(m._id, { lectureId: undefined })
    }
    await ctx.db.delete(args.id)
  },
})

function extractSnippet(text: string, term: string, radius = 130): string {
  if (!text) return ''
  const lower = text.toLowerCase()
  const words = term
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2)

  let idx = -1
  for (const w of words) {
    const pos = lower.indexOf(w)
    if (pos !== -1) {
      idx = pos
      break
    }
  }
  if (idx === -1) return text.slice(0, radius * 2).trim()

  const start = Math.max(0, idx - radius)
  const end = Math.min(text.length, idx + radius)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < text.length ? '…' : ''
  return `${prefix}${text.slice(start, end).trim()}${suffix}`
}

export const search = query({
  args: {
    sessionToken: v.optional(v.string()),
    query: v.string(),
    moduleId: v.optional(v.id('modules')),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const trimmed = args.query.trim()
    if (!trimmed) return []

    const [byTranscript, byTitle, modules] = await Promise.all([
      ctx.db
        .query('lectures')
        .withSearchIndex('search_transcripts', (q) => {
          const s = q.search('transcriptText', trimmed)
          return args.moduleId ? s.eq('moduleId', args.moduleId) : s
        })
        .take(25),
      ctx.db
        .query('lectures')
        .withSearchIndex('search_titles', (q) => {
          const s = q.search('title', trimmed)
          return args.moduleId ? s.eq('moduleId', args.moduleId) : s
        })
        .take(15),
      ctx.db.query('modules').collect(),
    ])

    const moduleMap = new Map(modules.map((m) => [m._id, m]))
    const seen = new Set<string>()
    const merged = [...byTitle, ...byTranscript].filter((l) => {
      if (seen.has(l._id)) return false
      seen.add(l._id)
      return true
    })

    return merged.map((l) => {
      const mod = moduleMap.get(l.moduleId)
      const matchingSegment = l.transcriptSegments.find((seg) =>
        seg.text.toLowerCase().includes(trimmed.toLowerCase().split(/\s+/)[0] ?? ''),
      )
      return {
        _id: l._id,
        moduleId: l.moduleId,
        moduleCode: mod?.code ?? 'MODULE',
        moduleColor: mod?.color ?? '#1F4E3D',
        title: l.title,
        lectureDate: l.lectureDate,
        durationSeconds: l.durationSeconds,
        snippet: extractSnippet(l.transcriptText, trimmed),
        matchedTimestamp: matchingSegment?.startSeconds ?? null,
      }
    })
  },
})
