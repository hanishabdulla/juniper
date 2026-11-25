import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { requireAuth } from './auth'
import { materialKindValidator } from './schema'

export const list = query({
  args: {
    sessionToken: v.optional(v.string()),
    moduleId: v.optional(v.id('modules')),
    lectureId: v.optional(v.id('lectures')),
    kind: v.optional(materialKindValidator),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const [modules, rawMaterials] = await Promise.all([
      ctx.db.query('modules').collect(),
      args.lectureId
        ? ctx.db
            .query('materials')
            .withIndex('by_lecture', (q) => q.eq('lectureId', args.lectureId))
            .collect()
        : args.moduleId
          ? ctx.db
              .query('materials')
              .withIndex('by_module', (q) => q.eq('moduleId', args.moduleId!))
              .order('desc')
              .collect()
          : ctx.db.query('materials').order('desc').collect(),
    ])

    const moduleMap = new Map(modules.map((m) => [m._id, m]))
    const filtered = args.kind
      ? rawMaterials.filter((m) => m.kind === args.kind)
      : rawMaterials

    return await Promise.all(
      filtered.map(async (m) => {
        const mod = moduleMap.get(m.moduleId)
        return {
          ...m,
          moduleCode: mod?.code ?? 'MODULE',
          moduleName: mod?.name ?? 'Unknown Module',
          moduleColor: mod?.color ?? '#1F4E3D',
          fileUrl: m.storageId ? await ctx.storage.getUrl(m.storageId) : null,
        }
      }),
    )
  },
})

export const search = query({
  args: {
    sessionToken: v.optional(v.string()),
    query: v.string(),
    moduleId: v.optional(v.id('modules')),
    kind: v.optional(materialKindValidator),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const trimmed = args.query.trim()
    if (!trimmed) return []

    const [matches, modules] = await Promise.all([
      ctx.db
        .query('materials')
        .withSearchIndex('search_materials', (q) => {
          let s = q.search('title', trimmed)
          if (args.moduleId) s = s.eq('moduleId', args.moduleId)
          if (args.kind) s = s.eq('kind', args.kind)
          return s
        })
        .take(25),
      ctx.db.query('modules').collect(),
    ])

    const moduleMap = new Map(modules.map((m) => [m._id, m]))

    return await Promise.all(
      matches.map(async (m) => {
        const mod = moduleMap.get(m.moduleId)
        return {
          ...m,
          moduleCode: mod?.code ?? 'MODULE',
          moduleColor: mod?.color ?? '#1F4E3D',
          fileUrl: m.storageId ? await ctx.storage.getUrl(m.storageId) : null,
        }
      }),
    )
  },
})

export const generateUploadUrl = mutation({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    return await ctx.storage.generateUploadUrl()
  },
})

export const create = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    moduleId: v.id('modules'),
    lectureId: v.optional(v.id('lectures')),
    title: v.string(),
    kind: materialKindValidator,
    fileName: v.string(),
    mimeType: v.optional(v.string()),
    fileSizeBytes: v.optional(v.number()),
    storageId: v.optional(v.id('_storage')),
    sourceUrl: v.optional(v.string()),
    weekNumber: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    return await ctx.db.insert('materials', {
      moduleId: args.moduleId,
      lectureId: args.lectureId,
      title: args.title.trim(),
      kind: args.kind,
      fileName: args.fileName.trim(),
      mimeType: args.mimeType,
      fileSizeBytes: args.fileSizeBytes,
      storageId: args.storageId,
      sourceUrl: args.sourceUrl?.trim() || undefined,
      weekNumber: args.weekNumber,
      uploadedAt: Date.now(),
    })
  },
})

export const remove = mutation({
  args: { sessionToken: v.optional(v.string()), id: v.id('materials') },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const existing = await ctx.db.get(args.id)
    if (!existing) return
    if (existing.storageId) {
      await ctx.storage.delete(existing.storageId)
    }
    await ctx.db.delete(args.id)
  },
})
