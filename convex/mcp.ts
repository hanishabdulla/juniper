import { v } from 'convex/values'
import { internal } from './_generated/api'
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from './_generated/server'
import { requireAuth } from './auth'
import { buildGradeLookup, resolveDeadlineMeta } from './deadlineStatus'
import { classifyUkBand } from './grades'
import { hmacSha256Hex } from './openaiClient'
import { deadlineKindValidator, priorityValidator } from './schema'

function generateId(prefix: string): string {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  return `${prefix}_${hex}`
}

function formatTs(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
}

// ---------- UI Queries & Mutations (Sync & Dots Hub) ----------

export const getStatus = query({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const [subs, events] = await Promise.all([
      ctx.db.query('mcpEventSubscriptions').collect(),
      ctx.db.query('mcpEvents').withIndex('by_created').order('desc').take(20),
    ])
    return {
      mcpTokenProtected: Boolean(process.env.JUNIPER_MCP_TOKEN || process.env.JUNIPER_SYNC_TOKEN),
      oauthIssuerConfigured: Boolean(process.env.JUNIPER_OAUTH_ISSUER),
      subscriptions: subs.filter((s) => s.active).sort((a, b) => b.createdAt - a.createdAt),
      recentEvents: events,
    }
  },
})

export const registerManualSubscription = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    eventName: v.string(),
    deliveryMode: v.union(v.literal('webhook'), v.literal('poll')),
    callbackUrl: v.optional(v.string()),
    signingSecret: v.optional(v.string()),
    filterModuleCode: v.optional(v.string()),
    label: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const subscriptionId = generateId('sub')
    await ctx.db.insert('mcpEventSubscriptions', {
      subscriptionId,
      eventName: args.eventName,
      deliveryMode: args.deliveryMode,
      callbackUrl: args.callbackUrl?.trim() || undefined,
      signingSecret: args.signingSecret?.trim() || undefined,
      filterModuleCode: args.filterModuleCode?.trim().toUpperCase() || undefined,
      label: args.label?.trim() || undefined,
      active: true,
      createdAt: Date.now(),
    })
    return { subscriptionId }
  },
})

export const removeSubscription = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    subscriptionId: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const hit = await ctx.db
      .query('mcpEventSubscriptions')
      .withIndex('by_subscription_id', (q) => q.eq('subscriptionId', args.subscriptionId))
      .first()
    if (hit) {
      await ctx.db.patch(hit._id, { active: false })
    }
    return { ok: true }
  },
})

export const triggerDemoEvent = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    eventName: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const [modules, lectures, deadlines, announcements] = await Promise.all([
      ctx.db.query('modules').collect(),
      ctx.db.query('lectures').withIndex('by_date').order('desc').take(1),
      ctx.db.query('deadlines').withIndex('by_due').order('asc').take(5),
      ctx.db.query('announcements').withIndex('by_posted').order('desc').take(1),
    ])
    const modById = new Map(modules.map((m) => [m._id, m]))
    const lec = lectures[0]
    const openDue = deadlines.find((d) => d.status !== 'done') ?? deadlines[0]
    const ann = announcements[0]

    let moduleCode: string | undefined
    let summary = ''
    let payload: Record<string, unknown> = {}

    if (args.eventName === 'juniper.lecture.synced' && lec) {
      moduleCode = modById.get(lec.moduleId)?.code ?? 'COMP'
      const wordCount = lec.transcriptText.trim() ? lec.transcriptText.trim().split(/\s+/).length : 0
      summary = `New lecture synced: ${moduleCode} — ${lec.title}`
      payload = {
        lectureId: lec._id,
        moduleCode,
        title: lec.title,
        wordCount,
        panoptoUrl: lec.panoptoUrl ?? null,
      }
    } else if (args.eventName === 'juniper.announcement.posted' && ann) {
      moduleCode = ann.moduleId ? modById.get(ann.moduleId)?.code : 'MINERVA'
      summary = `New Minerva notice: ${moduleCode ?? 'MINERVA'} — ${ann.title}`
      payload = {
        announcementId: ann._id,
        moduleCode: moduleCode ?? 'MINERVA',
        title: ann.title,
        body: ann.body,
      }
    } else if (args.eventName === 'juniper.deadline.due_soon' && openDue) {
      moduleCode = openDue.moduleId ? modById.get(openDue.moduleId)?.code : 'GENERAL'
      const hoursRemaining = Math.round((openDue.dueAt - Date.now()) / 3600000)
      summary = `Deadline due soon: ${moduleCode ?? 'GENERAL'} — ${openDue.title} (${hoursRemaining}h)`
      payload = {
        deadlineId: openDue._id,
        moduleCode: moduleCode ?? 'GENERAL',
        title: openDue.title,
        dueAtIso: new Date(openDue.dueAt).toISOString(),
        hoursRemaining,
        weightPercent: openDue.weightPercent ?? null,
      }
    } else {
      moduleCode = modules[0]?.code ?? 'COMP3611'
      summary = `Test ${args.eventName} event triggered from Juniper`
      payload = {
        moduleCode,
        title: 'Demo Showcase Event',
        triggeredAt: new Date().toISOString(),
      }
    }

    const eventId = generateId('evt')
    const docId = await ctx.db.insert('mcpEvents', {
      eventId,
      eventName: args.eventName,
      moduleCode,
      summary,
      payloadJson: JSON.stringify(payload),
      createdAt: Date.now(),
      deliveries: [],
    })

    await ctx.scheduler.runAfter(0, internal.mcp.dispatchEventWebhooks, {
      eventDocId: docId,
    })

    return { eventId, summary }
  },
})

// ---------- Internal MCP Tool Executors (Called by /mcp HTTP Action) ----------

export const toolListModules = internalQuery({
  args: {},
  handler: async (ctx) => {
    const [modules, lectures, materials, deadlines, grades] = await Promise.all([
      ctx.db.query('modules').collect(),
      ctx.db.query('lectures').collect(),
      ctx.db.query('materials').collect(),
      ctx.db.query('deadlines').collect(),
      ctx.db.query('grades').collect(),
    ])
    const now = Date.now()
    const gradeLookup = buildGradeLookup(grades)

    return modules
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((mod) => {
        const modLectures = lectures.filter((l) => l.moduleId === mod._id)
        const modMaterials = materials.filter((m) => m.moduleId === mod._id)
        const openDeadlines = deadlines.filter(
          (d) => d.moduleId === mod._id && resolveDeadlineMeta(d, gradeLookup, now).status !== 'done',
        )
        const modGrades = grades.filter(
          (g) => g.moduleId === mod._id && !g.isCalculated && g.status === 'graded',
        )
        const earned = modGrades.reduce((a, g) => a + (g.score ?? 0), 0)
        const possible = modGrades.reduce((a, g) => a + (g.possible ?? 0), 0)
        const averagePercent =
          possible > 0
            ? Math.round((earned / possible) * 1000) / 10
            : modGrades.length > 0
              ? Math.round(
                  (modGrades.reduce((a, g) => a + (g.percentage ?? 0), 0) / modGrades.length) * 10,
                ) / 10
              : null
        return {
          id: mod._id,
          code: mod.code,
          name: mod.name,
          term: mod.term,
          instructor: mod.instructor ?? null,
          credits: mod.credits ?? null,
          lectureCount: modLectures.length,
          transcriptCount: modLectures.filter((l) => l.transcriptText.trim().length > 0).length,
          materialCount: modMaterials.length,
          openDeadlineCount: openDeadlines.length,
          averagePercent,
        }
      })
  },
})

export const toolGetUpcomingDeadlines = internalQuery({
  args: {
    moduleCode: v.optional(v.string()),
    daysAhead: v.optional(v.number()),
    includeCompleted: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const [modules, rows, grades] = await Promise.all([
      ctx.db.query('modules').collect(),
      ctx.db.query('deadlines').withIndex('by_due').order('asc').collect(),
      ctx.db.query('grades').collect(),
    ])
    const now = Date.now()
    const horizonMs = (args.daysAhead ?? 30) * 24 * 60 * 60 * 1000
    const modById = new Map(modules.map((m) => [m._id, m]))
    const gradeLookup = buildGradeLookup(grades)
    const targetCode = args.moduleCode?.trim().toUpperCase()

    return rows
      .map((d) => {
        const mod = d.moduleId ? modById.get(d.moduleId) : null
        const resolved = resolveDeadlineMeta(d, gradeLookup, now)
        return {
          id: d._id,
          moduleCode: mod?.code ?? 'GENERAL',
          moduleName: mod?.name ?? null,
          title: d.title,
          kind: d.kind,
          priority: d.priority,
          status: resolved.status,
          autoState: resolved.autoState,
          gradeDisplay: resolved.gradeDisplay ?? null,
          weightPercent: d.weightPercent ?? null,
          dueAtIso: new Date(d.dueAt).toISOString(),
          hoursRemaining: Math.round(((d.dueAt - now) / 3600000) * 10) / 10,
          description: d.description ?? null,
        }
      })
      .filter((d) => {
        if (!args.includeCompleted && d.status === 'done') return false
        if (targetCode && d.moduleCode.toUpperCase() !== targetCode) return false
        if (Date.parse(d.dueAtIso) > now + horizonMs) return false
        return true
      })
  },
})

export const toolGetGradesSummary = internalQuery({
  args: { moduleCode: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const [modules, rows] = await Promise.all([
      ctx.db.query('modules').collect(),
      ctx.db.query('grades').collect(),
    ])
    const targetCode = args.moduleCode?.trim().toUpperCase()
    const filteredMods = targetCode
      ? modules.filter((m) => m.code.toUpperCase() === targetCode)
      : modules.sort((a, b) => a.code.localeCompare(b.code))
    const modIds = new Set(filteredMods.map((m) => m._id))
    const modById = new Map(modules.map((m) => [m._id, m]))

    const moduleSummaries = filteredMods.map((mod) => {
      const modGrades = rows.filter((g) => g.moduleId === mod._id && !g.isCalculated)
      const graded = modGrades.filter(
        (g) => g.status === 'graded' && typeof g.percentage === 'number',
      )
      const earned = graded.reduce((acc, g) => acc + (g.score ?? 0), 0)
      const possible = graded.reduce((acc, g) => acc + (g.possible ?? 0), 0)
      const averagePercent =
        possible > 0
          ? Math.round((earned / possible) * 1000) / 10
          : graded.length > 0
            ? Math.round(
                (graded.reduce((a, g) => a + (g.percentage ?? 0), 0) / graded.length) * 10,
              ) / 10
            : null
      return {
        code: mod.code,
        name: mod.name,
        gradedCount: graded.length,
        totalCount: modGrades.length,
        averagePercent,
        band: classifyUkBand(averagePercent),
      }
    })

    const withAvg = moduleSummaries.filter(
      (m): m is typeof m & { averagePercent: number } => m.averagePercent !== null,
    )
    const overallAverage =
      withAvg.length > 0
        ? Math.round(
            (withAvg.reduce((acc, m) => acc + m.averagePercent, 0) / withAvg.length) * 10,
          ) / 10
        : null

    const recentGraded = rows
      .filter((g) => !g.isCalculated && g.status === 'graded' && modIds.has(g.moduleId))
      .sort((a, b) => (b.gradedAt ?? b.updatedAt) - (a.gradedAt ?? a.updatedAt))
      .slice(0, 15)
      .map((g) => ({
        moduleCode: modById.get(g.moduleId)?.code ?? 'MODULE',
        title: g.title,
        displayGrade: g.displayGrade ?? null,
        percentage: g.percentage ?? null,
        feedback: g.feedback ?? null,
      }))

    return {
      overallAverage,
      overallBand: classifyUkBand(overallAverage),
      moduleSummaries,
      recentGraded,
    }
  },
})

export const toolSearchLectures = internalQuery({
  args: {
    query: v.string(),
    moduleCode: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const modules = await ctx.db.query('modules').collect()
    const modById = new Map(modules.map((m) => [m._id, m]))
    const targetMod = args.moduleCode
      ? modules.find((m) => m.code.toUpperCase() === args.moduleCode!.trim().toUpperCase())
      : undefined
    const trimmed = args.query.trim()
    if (!trimmed) return []

    const [byTranscript, byTitle] = await Promise.all([
      ctx.db
        .query('lectures')
        .withSearchIndex('search_transcripts', (q) => {
          const s = q.search('transcriptText', trimmed)
          return targetMod ? s.eq('moduleId', targetMod._id) : s
        })
        .take(args.limit ?? 8),
      ctx.db
        .query('lectures')
        .withSearchIndex('search_titles', (q) => {
          const s = q.search('title', trimmed)
          return targetMod ? s.eq('moduleId', targetMod._id) : s
        })
        .take(args.limit ?? 8),
    ])

    const seen = new Set<string>()
    const merged = [...byTitle, ...byTranscript]
      .filter((l) => {
        if (seen.has(l._id)) return false
        seen.add(l._id)
        return true
      })
      .slice(0, args.limit ?? 8)

    const terms = trimmed
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 2)

    return merged.map((l) => {
      const mod = modById.get(l.moduleId)
      const hitSeg = l.transcriptSegments.find((seg) =>
        terms.some((t) => seg.text.toLowerCase().includes(t)),
      )
      return {
        lectureId: l._id,
        moduleCode: mod?.code ?? 'MODULE',
        title: l.title,
        lectureDateIso: new Date(l.lectureDate).toISOString().slice(0, 10),
        summary: l.summary ?? null,
        topics: l.topics,
        examHints: l.examHints ?? [],
        matchedTimestamp: hitSeg ? formatTs(hitSeg.startSeconds) : null,
        matchedExcerpt: hitSeg?.text ?? l.transcriptText.slice(0, 280),
        panoptoUrl: l.panoptoUrl ?? null,
      }
    })
  },
})

export const toolGetLectureTranscript = internalQuery({
  args: {
    lectureId: v.optional(v.string()),
    titleQuery: v.optional(v.string()),
    moduleCode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const modules = await ctx.db.query('modules').collect()
    const modById = new Map(modules.map((m) => [m._id, m]))

    let lecture = null
    if (args.lectureId) {
      try {
        lecture = await ctx.db.get(args.lectureId as never)
      } catch {
        lecture = null
      }
    }

    if (!lecture && args.titleQuery) {
      const targetMod = args.moduleCode
        ? modules.find((m) => m.code.toUpperCase() === args.moduleCode!.trim().toUpperCase())
        : undefined
      const hits = await ctx.db
        .query('lectures')
        .withSearchIndex('search_titles', (q) => {
          const s = q.search('title', args.titleQuery!.trim())
          return targetMod ? s.eq('moduleId', targetMod._id) : s
        })
        .take(1)
      lecture = hits[0] ?? null
    }

    if (!lecture) {
      const all = await ctx.db.query('lectures').withIndex('by_date').order('desc').take(1)
      lecture = args.lectureId || args.titleQuery ? null : (all[0] ?? null)
    }

    if (!lecture || !('transcriptText' in lecture)) return null

    const mod = modById.get(lecture.moduleId)
    const materials = await ctx.db
      .query('materials')
      .withIndex('by_lecture', (q) => q.eq('lectureId', lecture._id))
      .collect()

    return {
      lectureId: lecture._id,
      moduleCode: mod?.code ?? 'MODULE',
      moduleName: mod?.name ?? '',
      title: lecture.title,
      lectureDateIso: new Date(lecture.lectureDate).toISOString().slice(0, 10),
      panoptoUrl: lecture.panoptoUrl ?? null,
      summary: lecture.summary ?? null,
      topics: lecture.topics,
      examHints: lecture.examHints ?? [],
      notes: lecture.notes ?? null,
      materials: materials.map((m) => ({ title: m.title, fileName: m.fileName, kind: m.kind })),
      transcriptTimestamped:
        lecture.transcriptSegments.length > 0
          ? lecture.transcriptSegments
              .map(
                (s) =>
                  `[${formatTs(s.startSeconds)}]${s.speaker ? ` ${s.speaker}:` : ''} ${s.text}`,
              )
              .join('\n')
          : lecture.transcriptText,
    }
  },
})

export const toolListAnnouncements = internalQuery({
  args: {
    moduleCode: v.optional(v.string()),
    unreadOnly: v.optional(v.boolean()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const [modules, anns] = await Promise.all([
      ctx.db.query('modules').collect(),
      ctx.db.query('announcements').withIndex('by_posted').order('desc').take(50),
    ])
    const modById = new Map(modules.map((m) => [m._id, m]))
    const targetCode = args.moduleCode?.trim().toUpperCase()

    return anns
      .map((a) => ({
        id: a._id,
        moduleCode: a.moduleId ? (modById.get(a.moduleId)?.code ?? 'MINERVA') : 'MINERVA',
        title: a.title,
        body: a.body,
        postedAtIso: new Date(a.postedAt).toISOString(),
        isRead: a.isRead,
      }))
      .filter((a) => {
        if (args.unreadOnly && a.isRead) return false
        if (targetCode && a.moduleCode.toUpperCase() !== targetCode) return false
        return true
      })
      .slice(0, args.limit ?? 10)
  },
})

export const toolSaveStudyNote = internalMutation({
  args: {
    lectureId: v.optional(v.string()),
    titleQuery: v.optional(v.string()),
    note: v.string(),
    mode: v.optional(v.union(v.literal('append'), v.literal('replace'))),
  },
  handler: async (ctx, args) => {
    let target = null
    if (args.lectureId) {
      try {
        target = await ctx.db.get(args.lectureId as never)
      } catch {
        target = null
      }
    }
    if (!target && args.titleQuery) {
      const hits = await ctx.db
        .query('lectures')
        .withSearchIndex('search_titles', (q) => q.search('title', args.titleQuery!.trim()))
        .take(1)
      target = hits[0] ?? null
    }
    if (!target || !('transcriptText' in target)) {
      return { ok: false as const, error: 'Lecture not found' }
    }

    const mode = args.mode ?? 'append'
    const nextNotes =
      mode === 'replace' || !target.notes?.trim()
        ? args.note.trim()
        : `${target.notes.trim()}\n\n${args.note.trim()}`

    await ctx.db.patch(target._id, {
      notes: nextNotes,
      updatedAt: Date.now(),
    })

    return {
      ok: true as const,
      lectureId: target._id,
      title: target.title,
      notesLength: nextNotes.length,
    }
  },
})

export const toolCreateCustomDeadline = internalMutation({
  args: {
    title: v.string(),
    dueAtIso: v.string(),
    moduleCode: v.optional(v.string()),
    kind: v.optional(deadlineKindValidator),
    priority: v.optional(priorityValidator),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const dueAt = Date.parse(args.dueAtIso)
    if (Number.isNaN(dueAt)) {
      return { ok: false as const, error: `Invalid ISO date: ${args.dueAtIso}` }
    }

    let moduleId = undefined
    if (args.moduleCode) {
      const code = args.moduleCode.trim().toUpperCase()
      const mod = await ctx.db
        .query('modules')
        .withIndex('by_code', (q) => q.eq('code', code))
        .first()
      moduleId = mod?._id
    }

    const id = await ctx.db.insert('deadlines', {
      moduleId,
      title: args.title.trim(),
      kind: args.kind ?? 'other',
      dueAt,
      status: 'todo',
      priority: args.priority ?? 'medium',
      description: args.description?.trim() || undefined,
      updatedAt: Date.now(),
    })

    return {
      ok: true as const,
      deadlineId: id,
      title: args.title.trim(),
      dueAtIso: new Date(dueAt).toISOString(),
    }
  },
})

// ---------- MCP Events (SEP-3415) Subscription & Dispatch ----------

export const subscribeEvent = internalMutation({
  args: {
    eventName: v.string(),
    deliveryMode: v.union(v.literal('webhook'), v.literal('poll')),
    callbackUrl: v.optional(v.string()),
    signingSecret: v.optional(v.string()),
    filterModuleCode: v.optional(v.string()),
    label: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const subscriptionId = generateId('sub')
    await ctx.db.insert('mcpEventSubscriptions', {
      subscriptionId,
      eventName: args.eventName,
      deliveryMode: args.deliveryMode,
      callbackUrl: args.callbackUrl?.trim() || undefined,
      signingSecret: args.signingSecret?.trim() || undefined,
      filterModuleCode: args.filterModuleCode?.trim().toUpperCase() || undefined,
      label: args.label?.trim() || 'ChatGPT Dot',
      active: true,
      createdAt: Date.now(),
    })
    return { subscriptionId }
  },
})

export const unsubscribeEvent = internalMutation({
  args: { subscriptionId: v.string() },
  handler: async (ctx, args) => {
    const hit = await ctx.db
      .query('mcpEventSubscriptions')
      .withIndex('by_subscription_id', (q) => q.eq('subscriptionId', args.subscriptionId))
      .first()
    if (!hit) return { unsubscribed: false }
    await ctx.db.patch(hit._id, { active: false })
    return { unsubscribed: true }
  },
})

export const pollEvents = internalQuery({
  args: {
    subscriptionId: v.optional(v.string()),
    cursorMs: v.optional(v.number()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    let eventNameFilter: string | undefined
    let moduleFilter: string | undefined
    if (args.subscriptionId) {
      const sub = await ctx.db
        .query('mcpEventSubscriptions')
        .withIndex('by_subscription_id', (q) => q.eq('subscriptionId', args.subscriptionId!))
        .first()
      if (sub && sub.active) {
        eventNameFilter = sub.eventName
        moduleFilter = sub.filterModuleCode
      }
    }

    const recent = await ctx.db
      .query('mcpEvents')
      .withIndex('by_created')
      .order('desc')
      .take(50)

    const since = args.cursorMs ?? 0
    const matched = recent
      .filter((ev) => {
        if (ev.createdAt <= since) return false
        if (eventNameFilter && eventNameFilter !== '*' && ev.eventName !== eventNameFilter) {
          return false
        }
        if (moduleFilter && ev.moduleCode?.toUpperCase() !== moduleFilter.toUpperCase()) {
          return false
        }
        return true
      })
      .reverse()
      .slice(0, args.limit ?? 20)

    const nextCursor =
      matched.length > 0 ? matched[matched.length - 1].createdAt : since

    return {
      events: matched.map((ev) => ({
        id: ev.eventId,
        event: ev.eventName,
        timestamp: new Date(ev.createdAt).toISOString(),
        summary: ev.summary,
        payload: JSON.parse(ev.payloadJson) as Record<string, unknown>,
      })),
      nextCursor: String(nextCursor),
    }
  },
})

export const recordEventInternal = internalMutation({
  args: {
    eventName: v.string(),
    moduleCode: v.optional(v.string()),
    summary: v.string(),
    payloadJson: v.string(),
  },
  handler: async (ctx, args) => {
    const eventId = generateId('evt')
    const docId = await ctx.db.insert('mcpEvents', {
      eventId,
      eventName: args.eventName,
      moduleCode: args.moduleCode,
      summary: args.summary,
      payloadJson: args.payloadJson,
      createdAt: Date.now(),
      deliveries: [],
    })
    await ctx.scheduler.runAfter(0, internal.mcp.dispatchEventWebhooks, {
      eventDocId: docId,
    })
    return { eventId, docId }
  },
})

export const getEventAndMatchingSubs = internalQuery({
  args: { eventDocId: v.id('mcpEvents') },
  handler: async (ctx, args) => {
    const event = await ctx.db.get(args.eventDocId)
    if (!event) return null
    const subs = await ctx.db.query('mcpEventSubscriptions').collect()
    const matching = subs.filter((s) => {
      if (!s.active) return false
      if (s.eventName !== '*' && s.eventName !== event.eventName) return false
      if (
        s.filterModuleCode &&
        event.moduleCode &&
        s.filterModuleCode.toUpperCase() !== event.moduleCode.toUpperCase()
      ) {
        return false
      }
      return true
    })
    return { event, matching }
  },
})

export const recordEventDeliveries = internalMutation({
  args: {
    eventDocId: v.id('mcpEvents'),
    deliveries: v.array(
      v.object({
        subscriptionId: v.string(),
        status: v.string(),
        statusCode: v.optional(v.number()),
        deliveredAt: v.number(),
        error: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.eventDocId, { deliveries: args.deliveries })
    for (const d of args.deliveries) {
      if (d.status === 'delivered') {
        const sub = await ctx.db
          .query('mcpEventSubscriptions')
          .withIndex('by_subscription_id', (q) => q.eq('subscriptionId', d.subscriptionId))
          .first()
        if (sub) {
          await ctx.db.patch(sub._id, { lastDeliveredAt: d.deliveredAt })
        }
      }
    }
  },
})

export const dispatchEventWebhooks = internalAction({
  args: { eventDocId: v.id('mcpEvents') },
  handler: async (ctx, args) => {
    const data = await ctx.runQuery(internal.mcp.getEventAndMatchingSubs, {
      eventDocId: args.eventDocId,
    })
    if (!data) return

    const { event, matching } = data
    const bodyObj = {
      jsonrpc: '2.0',
      method: 'notifications/event',
      params: {
        id: event.eventId,
        event: event.eventName,
        timestamp: new Date(event.createdAt).toISOString(),
        summary: event.summary,
        payload: JSON.parse(event.payloadJson) as Record<string, unknown>,
      },
    }
    const rawBody = JSON.stringify(bodyObj)

    const deliveries: Array<{
      subscriptionId: string
      status: string
      statusCode?: number
      deliveredAt: number
      error?: string
    }> = []

    for (const sub of matching) {
      const now = Date.now()
      if (sub.deliveryMode === 'poll' || !sub.callbackUrl) {
        deliveries.push({
          subscriptionId: sub.subscriptionId,
          status: 'queued_poll',
          deliveredAt: now,
        })
        continue
      }

      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'X-Juniper-Event': event.eventName,
          'X-Juniper-Event-Id': event.eventId,
          'X-Juniper-Subscription-Id': sub.subscriptionId,
        }
        const secret = sub.signingSecret || process.env.JUNIPER_MCP_WEBHOOK_SECRET
        if (secret) {
          const sig = await hmacSha256Hex(secret, rawBody)
          headers['X-MCP-Signature'] = `sha256=${sig}`
        }
        const res = await fetch(sub.callbackUrl, {
          method: 'POST',
          headers,
          body: rawBody,
        })
        deliveries.push({
          subscriptionId: sub.subscriptionId,
          status: res.ok ? 'delivered' : 'failed',
          statusCode: res.status,
          deliveredAt: Date.now(),
          error: res.ok ? undefined : `HTTP ${res.status}`,
        })
      } catch (err) {
        deliveries.push({
          subscriptionId: sub.subscriptionId,
          status: 'failed',
          deliveredAt: Date.now(),
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }

    await ctx.runMutation(internal.mcp.recordEventDeliveries, {
      eventDocId: args.eventDocId,
      deliveries,
    })
  },
})

// Daily cron check: emit juniper.deadline.due_soon for open deadlines within 48h
export const checkDueSoonDeadlines = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now()
    const in48h = now + 48 * 60 * 60 * 1000
    const [modules, deadlines, grades, recentEvents] = await Promise.all([
      ctx.db.query('modules').collect(),
      ctx.db.query('deadlines').withIndex('by_due').order('asc').collect(),
      ctx.db.query('grades').collect(),
      ctx.db.query('mcpEvents').withIndex('by_created').order('desc').take(50),
    ])

    const modById = new Map(modules.map((m) => [m._id, m]))
    const gradeLookup = buildGradeLookup(grades)
    const alreadyAlertedIds = new Set(
      recentEvents
        .filter(
          (e) =>
            e.eventName === 'juniper.deadline.due_soon' &&
            now - e.createdAt < 24 * 60 * 60 * 1000,
        )
        .map((e) => {
          try {
            return (JSON.parse(e.payloadJson) as { deadlineId?: string }).deadlineId ?? ''
          } catch {
            return ''
          }
        }),
    )

    for (const d of deadlines) {
      if (d.dueAt < now || d.dueAt > in48h) continue
      const resolved = resolveDeadlineMeta(d, gradeLookup, now)
      if (resolved.status === 'done') continue
      if (alreadyAlertedIds.has(d._id)) continue

      const moduleCode = d.moduleId ? modById.get(d.moduleId)?.code : 'GENERAL'
      const hoursRemaining = Math.max(1, Math.round((d.dueAt - now) / 3600000))
      const eventId = generateId('evt')
      const docId = await ctx.db.insert('mcpEvents', {
        eventId,
        eventName: 'juniper.deadline.due_soon',
        moduleCode,
        summary: `Due in ${hoursRemaining}h: ${moduleCode ?? 'GENERAL'} — ${d.title}`,
        payloadJson: JSON.stringify({
          deadlineId: d._id,
          moduleCode: moduleCode ?? 'GENERAL',
          title: d.title,
          dueAtIso: new Date(d.dueAt).toISOString(),
          hoursRemaining,
          weightPercent: d.weightPercent ?? null,
        }),
        createdAt: now,
        deliveries: [],
      })
      await ctx.scheduler.runAfter(0, internal.mcp.dispatchEventWebhooks, {
        eventDocId: docId,
      })
    }
  },
})
