import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { requireAuth } from './auth'
import { buildGradeLookup, resolveDeadlineMeta } from './deadlineStatus'

const MODULE_COLORS = [
  '#1F4E3D',
  '#2E5A88',
  '#8C4A27',
  '#5B4B8A',
  '#2C6E63',
  '#7D3C5C',
]

export const list = query({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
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
        const modDeadlines = deadlines
          .filter(
            (d) =>
              d.moduleId === mod._id &&
              resolveDeadlineMeta(d, gradeLookup, now).status !== 'done',
          )
          .sort((a, b) => a.dueAt - b.dueAt)
        const modGrades = grades.filter(
          (g) => g.moduleId === mod._id && !g.isCalculated && g.status === 'graded',
        )
        const totalEarned = modGrades.reduce((acc, g) => acc + (g.score ?? 0), 0)
        const totalPossible = modGrades.reduce((acc, g) => acc + (g.possible ?? 0), 0)
        const averagePercent =
          totalPossible > 0
            ? Math.round((totalEarned / totalPossible) * 1000) / 10
            : modGrades.length > 0
              ? Math.round(
                  (modGrades.reduce((acc, g) => acc + (g.percentage ?? 0), 0) /
                    modGrades.length) *
                    10,
                ) / 10
              : null

        const upcoming = modDeadlines.find((d) => d.dueAt >= now) ?? modDeadlines[0] ?? null

        return {
          ...mod,
          lectureCount: modLectures.length,
          transcriptCount: modLectures.filter((l) => l.transcriptText.trim().length > 0).length,
          materialCount: modMaterials.length,
          openDeadlineCount: modDeadlines.length,
          gradedCount: modGrades.length,
          averagePercent,
          nextDeadline: upcoming
            ? { _id: upcoming._id, title: upcoming.title, dueAt: upcoming.dueAt, kind: upcoming.kind }
            : null,
        }
      })
  },
})

export const get = query({
  args: { sessionToken: v.optional(v.string()), id: v.id('modules') },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const mod = await ctx.db.get(args.id)
    if (!mod) return null

    const [lectures, rawMaterials, deadlines, announcements, grades] = await Promise.all([
      ctx.db
        .query('lectures')
        .withIndex('by_module', (q) => q.eq('moduleId', args.id))
        .order('desc')
        .collect(),
      ctx.db
        .query('materials')
        .withIndex('by_module', (q) => q.eq('moduleId', args.id))
        .order('desc')
        .collect(),
      ctx.db
        .query('deadlines')
        .withIndex('by_module', (q) => q.eq('moduleId', args.id))
        .order('asc')
        .collect(),
      ctx.db
        .query('announcements')
        .withIndex('by_module', (q) => q.eq('moduleId', args.id))
        .order('desc')
        .collect(),
      ctx.db
        .query('grades')
        .withIndex('by_module', (q) => q.eq('moduleId', args.id))
        .collect(),
    ])

    const materials = await Promise.all(
      rawMaterials.map(async (m) => ({
        ...m,
        fileUrl: m.storageId ? await ctx.storage.getUrl(m.storageId) : null,
      })),
    )

    const now = Date.now()
    const gradeLookup = buildGradeLookup(grades)
    const enrichedDeadlines = deadlines.map((d) => {
      const resolved = resolveDeadlineMeta(d, gradeLookup, now)
      return {
        ...d,
        status: resolved.status,
        autoState: resolved.autoState,
        gradeDisplay: resolved.gradeDisplay,
        gradePercentage: resolved.gradePercentage,
        isManual: resolved.isManual,
      }
    })

    const sortedGrades = grades.sort((a, b) => {
      const aG = a.status === 'graded' ? 0 : 1
      const bG = b.status === 'graded' ? 0 : 1
      if (aG !== bG) return aG - bG
      return a.title.localeCompare(b.title)
    })

    return {
      ...mod,
      lectures,
      materials,
      deadlines: enrichedDeadlines,
      announcements,
      grades: sortedGrades,
    }
  },
})

export const create = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    code: v.string(),
    name: v.string(),
    term: v.string(),
    instructor: v.optional(v.string()),
    color: v.optional(v.string()),
    credits: v.optional(v.number()),
    description: v.optional(v.string()),
    minervaUrl: v.optional(v.string()),
    panoptoFolderUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const existingCount = (await ctx.db.query('modules').collect()).length
    return await ctx.db.insert('modules', {
      code: args.code.trim().toUpperCase(),
      name: args.name.trim(),
      term: args.term.trim(),
      instructor: args.instructor?.trim() || undefined,
      color: args.color ?? MODULE_COLORS[existingCount % MODULE_COLORS.length],
      credits: args.credits,
      description: args.description?.trim() || undefined,
      minervaUrl: args.minervaUrl?.trim() || undefined,
      panoptoFolderUrl: args.panoptoFolderUrl?.trim() || undefined,
      updatedAt: Date.now(),
    })
  },
})

export const update = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    id: v.id('modules'),
    code: v.optional(v.string()),
    name: v.optional(v.string()),
    term: v.optional(v.string()),
    instructor: v.optional(v.string()),
    color: v.optional(v.string()),
    credits: v.optional(v.number()),
    description: v.optional(v.string()),
    minervaUrl: v.optional(v.string()),
    panoptoFolderUrl: v.optional(v.string()),
  },
  handler: async (ctx, { sessionToken, id, ...patch }) => {
    await requireAuth(ctx, sessionToken)
    const cleaned = Object.fromEntries(
      Object.entries(patch).filter(([, val]) => val !== undefined),
    )
    await ctx.db.patch(id, { ...cleaned, updatedAt: Date.now() })
  },
})

export const remove = mutation({
  args: { sessionToken: v.optional(v.string()), id: v.id('modules') },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const [lectures, materials, deadlines, announcements, grades] = await Promise.all([
      ctx.db
        .query('lectures')
        .withIndex('by_module', (q) => q.eq('moduleId', args.id))
        .collect(),
      ctx.db
        .query('materials')
        .withIndex('by_module', (q) => q.eq('moduleId', args.id))
        .collect(),
      ctx.db
        .query('deadlines')
        .withIndex('by_module', (q) => q.eq('moduleId', args.id))
        .collect(),
      ctx.db
        .query('announcements')
        .withIndex('by_module', (q) => q.eq('moduleId', args.id))
        .collect(),
      ctx.db
        .query('grades')
        .withIndex('by_module', (q) => q.eq('moduleId', args.id))
        .collect(),
    ])

    for (const m of materials) {
      if (m.storageId) {
        await ctx.storage.delete(m.storageId)
      }
      await ctx.db.delete(m._id)
    }
    for (const l of lectures) await ctx.db.delete(l._id)
    for (const d of deadlines) await ctx.db.delete(d._id)
    for (const a of announcements) await ctx.db.delete(a._id)
    for (const g of grades) await ctx.db.delete(g._id)
    await ctx.db.delete(args.id)
  },
})

export const exportContext = query({
  args: { sessionToken: v.optional(v.string()), id: v.id('modules') },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const mod = await ctx.db.get(args.id)
    if (!mod) return ''

    const [lectures, materials, deadlines, announcements, grades] = await Promise.all([
      ctx.db
        .query('lectures')
        .withIndex('by_module', (q) => q.eq('moduleId', args.id))
        .order('asc')
        .collect(),
      ctx.db
        .query('materials')
        .withIndex('by_module', (q) => q.eq('moduleId', args.id))
        .order('asc')
        .collect(),
      ctx.db
        .query('deadlines')
        .withIndex('by_module', (q) => q.eq('moduleId', args.id))
        .order('asc')
        .collect(),
      ctx.db
        .query('announcements')
        .withIndex('by_module', (q) => q.eq('moduleId', args.id))
        .order('desc')
        .collect(),
      ctx.db
        .query('grades')
        .withIndex('by_module', (q) => q.eq('moduleId', args.id))
        .collect(),
    ])

    const now = Date.now()
    const gradeLookup = buildGradeLookup(grades)

    const lines: string[] = [
      `# ${mod.code} — ${mod.name}`,
      `Term: ${mod.term}${mod.instructor ? ` | Lecturer: ${mod.instructor}` : ''}${mod.credits ? ` | ${mod.credits} credits` : ''}`,
      '',
    ]

    if (mod.description) {
      lines.push(mod.description, '')
    }

    if (deadlines.length > 0) {
      lines.push('## Deadlines & Assessments')
      for (const d of deadlines) {
        const resolved = resolveDeadlineMeta(d, gradeLookup, now)
        const due = new Date(d.dueAt).toISOString().slice(0, 10)
        const weight = d.weightPercent ? ` (${d.weightPercent}%)` : ''
        const gradeNote = resolved.gradeDisplay ? ` · ${resolved.gradeDisplay}` : ''
        lines.push(`- [${resolved.status === 'done' ? 'x' : ' '}] ${due} — ${d.title}${weight} [${d.kind}${gradeNote}]`)
        if (d.description) lines.push(`  ${d.description}`)
      }
      lines.push('')
    }

    if (announcements.length > 0) {
      lines.push('## Announcements')
      for (const a of announcements.slice(0, 10)) {
        lines.push(`### ${a.title} (${new Date(a.postedAt).toISOString().slice(0, 10)})`)
        lines.push(a.body, '')
      }
    }

    if (materials.length > 0) {
      lines.push('## Slides & Course Materials')
      for (const m of materials) {
        lines.push(`- [${m.kind}] ${m.title} (${m.fileName})`)
      }
      lines.push('')
    }

    if (lectures.length > 0) {
      lines.push('## Lecture Transcripts & Notes')
      for (const l of lectures) {
        const dateStr = new Date(l.lectureDate).toISOString().slice(0, 10)
        lines.push(`### ${dateStr} — ${l.title}`)
        if (l.summary) lines.push(`**Summary:** ${l.summary}`, '')
        if (l.notes) lines.push(`**Personal Notes:**\n${l.notes}`, '')
        if (l.transcriptText.trim()) {
          lines.push(`**Transcript:**\n${l.transcriptText.trim()}`, '')
        }
      }
    }

    return lines.join('\n')
  },
})
