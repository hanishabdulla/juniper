import { v } from 'convex/values'
import { internalMutation, internalQuery, mutation, query } from './_generated/server'
import { requireAuth } from './auth'
import { buildGradeLookup, resolveDeadlineMeta } from './deadlineStatus'
import { priorityValidator } from './schema'

export const list = query({
  args: {
    sessionToken: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    return await ctx.db
      .query('revisionPlans')
      .withIndex('by_created')
      .order('desc')
      .take(args.limit ?? 6)
  },
})

export const getPlanningSnapshot = internalQuery({
  args: {
    focusModuleCode: v.optional(v.string()),
    daysAhead: v.number(),
  },
  handler: async (ctx, args) => {
    const [modules, lectures, deadlines, grades, announcements] = await Promise.all([
      ctx.db.query('modules').collect(),
      ctx.db.query('lectures').withIndex('by_date').order('desc').take(25),
      ctx.db.query('deadlines').withIndex('by_due').order('asc').collect(),
      ctx.db.query('grades').collect(),
      ctx.db.query('announcements').withIndex('by_posted').order('desc').take(12),
    ])

    const now = Date.now()
    const modById = new Map(modules.map((m) => [m._id, m]))
    const gradeLookup = buildGradeLookup(grades)
    const focusCode = args.focusModuleCode?.trim().toUpperCase()

    const activeDeadlines = deadlines
      .map((d) => {
        const mod = d.moduleId ? modById.get(d.moduleId) : null
        const resolved = resolveDeadlineMeta(d, gradeLookup, now)
        return {
          moduleCode: mod?.code ?? 'GENERAL',
          title: d.title,
          kind: d.kind,
          priority: d.priority,
          status: resolved.status,
          weightPercent: d.weightPercent ?? null,
          dueAtIso: new Date(d.dueAt).toISOString().slice(0, 16),
          daysRemaining: Math.round(((d.dueAt - now) / 86400000) * 10) / 10,
          description: d.description ?? '',
        }
      })
      .filter((d) => d.status !== 'done')
      .filter((d) => !focusCode || d.moduleCode === focusCode)
      .slice(0, 16)

    const moduleMetrics = modules
      .filter((m) => !focusCode || m.code.toUpperCase() === focusCode)
      .map((mod) => {
        const modGrades = grades.filter(
          (g) => g.moduleId === mod._id && !g.isCalculated && g.status === 'graded',
        )
        const avg =
          modGrades.length > 0
            ? Math.round(
                (modGrades.reduce((a, g) => a + (g.percentage ?? 0), 0) / modGrades.length) * 10,
              ) / 10
            : null
        const modLectures = lectures.filter((l) => l.moduleId === mod._id)
        return {
          code: mod.code,
          name: mod.name,
          averagePercent: avg,
          lectureCount: modLectures.length,
          recentLectures: modLectures.slice(0, 4).map((l) => ({
            title: l.title,
            summary: l.summary ?? l.transcriptText.slice(0, 260),
            topics: l.topics,
            examHints: (l.examHints ?? []).map((h) => h.hint),
            hasNotes: Boolean(l.notes?.trim()),
          })),
        }
      })

    return {
      todayIso: new Date(now).toISOString().slice(0, 10),
      daysAhead: args.daysAhead,
      focusModuleCode: focusCode ?? null,
      modules: moduleMetrics,
      activeDeadlines,
      recentAnnouncements: announcements
        .filter((a) => {
          if (!focusCode) return true
          const code = a.moduleId ? modById.get(a.moduleId)?.code : undefined
          return code === focusCode
        })
        .slice(0, 6)
        .map((a) => ({
          moduleCode: a.moduleId ? (modById.get(a.moduleId)?.code ?? 'MINERVA') : 'MINERVA',
          title: a.title,
          body: a.body.slice(0, 220),
        })),
    }
  },
})

export const savePlanInternal = internalMutation({
  args: {
    title: v.string(),
    focusModuleCode: v.optional(v.string()),
    daysAhead: v.number(),
    summary: v.string(),
    agentTrace: v.array(
      v.object({
        agent: v.string(),
        role: v.string(),
        outputSummary: v.string(),
      }),
    ),
    sessions: v.array(
      v.object({
        dayLabel: v.string(),
        moduleCode: v.string(),
        title: v.string(),
        durationMinutes: v.number(),
        focus: v.string(),
        linkedLectureTitle: v.optional(v.string()),
        priority: priorityValidator,
      }),
    ),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert('revisionPlans', {
      title: args.title,
      focusModuleCode: args.focusModuleCode,
      daysAhead: args.daysAhead,
      summary: args.summary,
      agentTrace: args.agentTrace,
      sessions: args.sessions,
      createdAt: Date.now(),
    })
  },
})

export const commitPlanToPlanner = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    planId: v.id('revisionPlans'),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const plan = await ctx.db.get(args.planId)
    if (!plan) throw new Error('Revision plan not found')

    const modules = await ctx.db.query('modules').collect()
    const modByCode = new Map(modules.map((m) => [m.code.toUpperCase(), m._id]))
    const now = Date.now()
    let created = 0

    for (let i = 0; i < plan.sessions.length; i++) {
      const s = plan.sessions[i]
      const dayMatch = s.dayLabel.match(/day\s*(\d+)/i)
      const dayOffset = dayMatch ? Math.max(0, Number(dayMatch[1]) - 1) : Math.floor(i / 2)
      const dueDate = new Date(now + (dayOffset + 1) * 86400000)
      dueDate.setHours(18, 0, 0, 0)

      await ctx.db.insert('deadlines', {
        moduleId: modByCode.get(s.moduleCode.toUpperCase()),
        title: `[Study] ${s.title} (${s.durationMinutes}m)`,
        kind: 'reading',
        dueAt: dueDate.getTime(),
        status: 'todo',
        priority: s.priority,
        description: `${s.focus}${s.linkedLectureTitle ? ` — Source: ${s.linkedLectureTitle}` : ''}`,
        updatedAt: now,
      })
      created++
    }

    return { created }
  },
})
