import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { requireAuth } from './auth'

export function classifyUkBand(percent: number | null): string | null {
  if (percent === null) return null
  if (percent >= 70) return 'First (1st)'
  if (percent >= 60) return 'Upper Second (2:1)'
  if (percent >= 50) return 'Lower Second (2:2)'
  if (percent >= 40) return 'Third (3rd)'
  return 'Below Pass'
}

export const list = query({
  args: {
    sessionToken: v.optional(v.string()),
    moduleId: v.optional(v.id('modules')),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const [modules, rows] = await Promise.all([
      ctx.db.query('modules').collect(),
      args.moduleId
        ? ctx.db
            .query('grades')
            .withIndex('by_module', (q) => q.eq('moduleId', args.moduleId!))
            .collect()
        : ctx.db.query('grades').collect(),
    ])

    const moduleMap = new Map(modules.map((m) => [m._id, m]))

    const items = rows
      .map((g) => {
        const mod = moduleMap.get(g.moduleId)
        return {
          ...g,
          moduleCode: mod?.code ?? 'MODULE',
          moduleName: mod?.name ?? 'Unknown Module',
          moduleColor: mod?.color ?? '#1F6A4F',
        }
      })
      .sort((a, b) => {
        // Graded items first, then by title
        const aGraded = a.status === 'graded' ? 0 : 1
        const bGraded = b.status === 'graded' ? 0 : 1
        if (aGraded !== bGraded) return aGraded - bGraded
        return a.title.localeCompare(b.title)
      })

    // Compute per-module averages (using non-calculated graded rows with pointsPossible > 0)
    const moduleSummaries = modules
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((mod) => {
        const modGrades = items.filter((g) => g.moduleId === mod._id && !g.isCalculated)
        const graded = modGrades.filter(
          (g) => g.status === 'graded' && typeof g.percentage === 'number',
        )
        const totalEarned = graded.reduce((acc, g) => acc + (g.score ?? 0), 0)
        const totalPossible = graded.reduce((acc, g) => acc + (g.possible ?? 0), 0)
        const weightedAvg =
          totalPossible > 0
            ? Math.round((totalEarned / totalPossible) * 1000) / 10
            : graded.length > 0
              ? Math.round(
                  (graded.reduce((a, g) => a + (g.percentage ?? 0), 0) / graded.length) *
                    10,
                ) / 10
              : null

        return {
          moduleId: mod._id,
          code: mod.code,
          name: mod.name,
          color: mod.color,
          gradedCount: graded.length,
          totalCount: modGrades.length,
          averagePercent: weightedAvg,
          band: classifyUkBand(weightedAvg),
        }
      })

    const modulesWithAvg = moduleSummaries.filter(
      (m): m is typeof m & { averagePercent: number } => m.averagePercent !== null,
    )
    const overallAverage =
      modulesWithAvg.length > 0
        ? Math.round(
            (modulesWithAvg.reduce((acc, m) => acc + m.averagePercent, 0) /
              modulesWithAvg.length) *
              10,
          ) / 10
        : null

    return {
      items,
      moduleSummaries,
      overallAverage,
      overallBand: classifyUkBand(overallAverage),
      gradedTotal: items.filter((g) => !g.isCalculated && g.status === 'graded').length,
      pendingTotal: items.filter((g) => !g.isCalculated && g.status !== 'graded').length,
    }
  },
})

export const create = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    moduleId: v.id('modules'),
    title: v.string(),
    category: v.optional(v.string()),
    score: v.optional(v.number()),
    possible: v.optional(v.number()),
    displayGrade: v.optional(v.string()),
    status: v.optional(v.string()),
    feedback: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const percentage =
      typeof args.score === 'number' && typeof args.possible === 'number' && args.possible > 0
        ? Math.round((args.score / args.possible) * 1000) / 10
        : undefined
    return await ctx.db.insert('grades', {
      moduleId: args.moduleId,
      title: args.title.trim(),
      category: args.category?.trim() || undefined,
      score: args.score,
      possible: args.possible,
      percentage,
      displayGrade:
        args.displayGrade?.trim() ||
        (typeof args.score === 'number' && typeof args.possible === 'number'
          ? `${args.score} / ${args.possible}`
          : undefined),
      status: args.status ?? (typeof args.score === 'number' ? 'graded' : 'ungraded'),
      isCalculated: false,
      gradedAt: typeof args.score === 'number' ? Date.now() : undefined,
      feedback: args.feedback?.trim() || undefined,
      updatedAt: Date.now(),
    })
  },
})

export const remove = mutation({
  args: { sessionToken: v.optional(v.string()), id: v.id('grades') },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    await ctx.db.delete(args.id)
  },
})
