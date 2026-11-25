import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { requireAuth } from './auth'
import {
  deadlineKindValidator,
  deadlineStatusValidator,
  priorityValidator,
} from './schema'

export const list = query({
  args: {
    sessionToken: v.optional(v.string()),
    moduleId: v.optional(v.id('modules')),
    status: v.optional(deadlineStatusValidator),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const [modules, rows] = await Promise.all([
      ctx.db.query('modules').collect(),
      args.moduleId
        ? ctx.db
            .query('deadlines')
            .withIndex('by_module', (q) => q.eq('moduleId', args.moduleId))
            .order('asc')
            .collect()
        : ctx.db.query('deadlines').withIndex('by_due').order('asc').collect(),
    ])

    const moduleMap = new Map(modules.map((m) => [m._id, m]))
    const filtered = args.status ? rows.filter((d) => d.status === args.status) : rows

    return filtered.map((d) => {
      const mod = d.moduleId ? moduleMap.get(d.moduleId) : null
      return {
        ...d,
        moduleCode: mod?.code ?? null,
        moduleName: mod?.name ?? null,
        moduleColor: mod?.color ?? '#6B6A65',
      }
    })
  },
})

export const create = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    moduleId: v.optional(v.id('modules')),
    title: v.string(),
    kind: deadlineKindValidator,
    dueAt: v.number(),
    status: v.optional(deadlineStatusValidator),
    priority: v.optional(priorityValidator),
    weightPercent: v.optional(v.number()),
    description: v.optional(v.string()),
    sourceUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    return await ctx.db.insert('deadlines', {
      moduleId: args.moduleId,
      title: args.title.trim(),
      kind: args.kind,
      dueAt: args.dueAt,
      status: args.status ?? 'todo',
      priority: args.priority ?? 'medium',
      weightPercent: args.weightPercent,
      description: args.description?.trim() || undefined,
      sourceUrl: args.sourceUrl?.trim() || undefined,
      updatedAt: Date.now(),
    })
  },
})

export const update = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    id: v.id('deadlines'),
    moduleId: v.optional(v.id('modules')),
    title: v.optional(v.string()),
    kind: v.optional(deadlineKindValidator),
    dueAt: v.optional(v.number()),
    status: v.optional(deadlineStatusValidator),
    priority: v.optional(priorityValidator),
    weightPercent: v.optional(v.number()),
    description: v.optional(v.string()),
  },
  handler: async (ctx, { sessionToken, id, ...patch }) => {
    await requireAuth(ctx, sessionToken)
    const cleaned = Object.fromEntries(
      Object.entries(patch).filter(([, val]) => val !== undefined),
    )
    await ctx.db.patch(id, { ...cleaned, updatedAt: Date.now() })
  },
})

export const cycleStatus = mutation({
  args: { sessionToken: v.optional(v.string()), id: v.id('deadlines') },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const existing = await ctx.db.get(args.id)
    if (!existing) return
    const next =
      existing.status === 'todo'
        ? 'in_progress'
        : existing.status === 'in_progress'
          ? 'done'
          : 'todo'
    await ctx.db.patch(args.id, { status: next, updatedAt: Date.now() })
  },
})

export const remove = mutation({
  args: { sessionToken: v.optional(v.string()), id: v.id('deadlines') },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    await ctx.db.delete(args.id)
  },
})

export const importBulk = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    items: v.array(
      v.object({
        moduleCode: v.optional(v.string()),
        title: v.string(),
        kind: deadlineKindValidator,
        dueAt: v.number(),
        description: v.optional(v.string()),
        externalId: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const modules = await ctx.db.query('modules').collect()
    const codeMap = new Map(modules.map((m) => [m.code.toUpperCase(), m._id]))
    let imported = 0

    for (const item of args.items) {
      const moduleId = item.moduleCode
        ? codeMap.get(item.moduleCode.toUpperCase())
        : undefined

      if (item.externalId) {
        const existing = await ctx.db
          .query('deadlines')
          .withIndex('by_external_id', (q) => q.eq('externalId', item.externalId))
          .first()
        if (existing) {
          await ctx.db.patch(existing._id, {
            title: item.title,
            dueAt: item.dueAt,
            description: item.description,
            moduleId: moduleId ?? existing.moduleId,
            updatedAt: Date.now(),
          })
          imported++
          continue
        }
      }

      await ctx.db.insert('deadlines', {
        moduleId,
        title: item.title,
        kind: item.kind,
        dueAt: item.dueAt,
        status: 'todo',
        priority: item.kind === 'exam' || item.kind === 'assignment' ? 'high' : 'medium',
        description: item.description,
        externalId: item.externalId,
        updatedAt: Date.now(),
      })
      imported++
    }

    return { imported }
  },
})
