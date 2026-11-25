import { v } from 'convex/values'
import { mutation, query } from './_generated/server'

export const list = query({
  args: {
    moduleId: v.optional(v.id('modules')),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const [modules, rows] = await Promise.all([
      ctx.db.query('modules').collect(),
      args.moduleId
        ? ctx.db
            .query('announcements')
            .withIndex('by_module', (q) => q.eq('moduleId', args.moduleId))
            .order('desc')
            .collect()
        : ctx.db.query('announcements').withIndex('by_posted').order('desc').collect(),
    ])

    const moduleMap = new Map(modules.map((m) => [m._id, m]))
    const sliced = args.limit ? rows.slice(0, args.limit) : rows

    return sliced.map((a) => {
      const mod = a.moduleId ? moduleMap.get(a.moduleId) : null
      return {
        ...a,
        moduleCode: mod?.code ?? null,
        moduleColor: mod?.color ?? '#6B6A65',
      }
    })
  },
})

export const markRead = mutation({
  args: { id: v.id('announcements'), isRead: v.boolean() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, { isRead: args.isRead })
  },
})

export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const unread = (await ctx.db.query('announcements').collect()).filter((a) => !a.isRead)
    for (const a of unread) {
      await ctx.db.patch(a._id, { isRead: true })
    }
  },
})
