import { v } from 'convex/values'
import { internal } from './_generated/api'
import type { Id } from './_generated/dataModel'
import {
  type ActionCtx,
  action,
  internalAction,
  internalMutation,
  internalQuery,
  query,
} from './_generated/server'
import { requireAuth, requireAuthAction } from './auth'
import {
  extractFileCitations,
  extractResponseText,
  getOpenAiModels,
  isOpenAiConfigured,
  openaiJson,
  uploadOpenAiFile,
  type ResponsesApiResult,
} from './openaiClient'
import { examHintValidator } from './schema'

function formatTs(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
}

export const getAiStatus = query({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const [state, lectures, materials] = await Promise.all([
      ctx.db
        .query('openaiState')
        .withIndex('by_key', (q) => q.eq('key', 'default'))
        .first(),
      ctx.db.query('lectures').collect(),
      ctx.db.query('materials').collect(),
    ])
    const withTranscript = lectures.filter((l) => l.transcriptText.trim().length > 40)
    const enrichedCount = withTranscript.filter((l) => Boolean(l.aiEnrichedAt)).length
    const indexedLectures = withTranscript.filter((l) => Boolean(l.openaiFileId)).length
    const indexableMaterials = materials.filter((m) => Boolean(m.storageId))
    const indexedMaterials = indexableMaterials.filter((m) => Boolean(m.openaiFileId)).length

    return {
      configured: isOpenAiConfigured(),
      models: getOpenAiModels(),
      vectorStore: state ?? null,
      stats: {
        totalLecturesWithTranscript: withTranscript.length,
        enrichedLectures: enrichedCount,
        indexedLectures,
        indexableMaterials: indexableMaterials.length,
        indexedMaterials,
      },
    }
  },
})

export const getLectureForEnrichment = internalQuery({
  args: { lectureId: v.id('lectures') },
  handler: async (ctx, args) => {
    const lec = await ctx.db.get(args.lectureId)
    if (!lec) return null
    const mod = await ctx.db.get(lec.moduleId)
    return {
      lectureId: lec._id,
      moduleCode: mod?.code ?? 'MODULE',
      moduleName: mod?.name ?? '',
      title: lec.title,
      transcriptText: lec.transcriptText,
      transcriptSegments: lec.transcriptSegments,
      aiEnrichedAt: lec.aiEnrichedAt,
    }
  },
})

export const saveLectureEnrichment = internalMutation({
  args: {
    lectureId: v.id('lectures'),
    summary: v.string(),
    topics: v.array(v.string()),
    examHints: v.array(examHintValidator),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.lectureId, {
      summary: args.summary,
      topics: args.topics,
      examHints: args.examHints,
      aiEnrichedAt: Date.now(),
      updatedAt: Date.now(),
    })
  },
})

interface LectureEnrichmentPayload {
  summary: string
  topics: string[]
  examHints: Array<{
    timestampSeconds: number | null
    hint: string
    category: 'exam' | 'coursework' | 'formula' | 'pitfall' | 'reading'
  }>
}

const LECTURE_ENRICHMENT_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'Concise 2-3 sentence academic summary of the lecture.',
    },
    topics: {
      type: 'array',
      items: { type: 'string' },
      description: '4 to 7 concise technical topic keywords or phrases.',
    },
    examHints: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          timestampSeconds: {
            type: ['number', 'null'],
            description: 'Approximate start time in seconds from the transcript, or null.',
          },
          hint: {
            type: 'string',
            description: 'Actionable exam hint, coursework tip, common pitfall, or core formula.',
          },
          category: {
            type: 'string',
            enum: ['exam', 'coursework', 'formula', 'pitfall', 'reading'],
          },
        },
        required: ['timestampSeconds', 'hint', 'category'],
        additionalProperties: false,
      },
      description: 'Up to 6 concrete exam hints, coursework tips, formulas, or pitfalls mentioned.',
    },
  },
  required: ['summary', 'topics', 'examHints'],
  additionalProperties: false,
}

async function runLectureEnrichment(
  ctx: ActionCtx,
  lectureId: Id<'lectures'>,
): Promise<LectureEnrichmentPayload> {
  const lec = await ctx.runQuery(internal.openai.getLectureForEnrichment, { lectureId })
  if (!lec) throw new Error('Lecture not found')
  if (!lec.transcriptText.trim()) {
    throw new Error('Lecture has no transcript text to analyze')
  }

  const timestampedBody =
    lec.transcriptSegments.length > 0
      ? lec.transcriptSegments
          .slice(0, 450)
          .map((s) => `[${s.startSeconds}s | ${formatTs(s.startSeconds)}] ${s.text}`)
          .join('\n')
      : lec.transcriptText.slice(0, 32000)

  const models = getOpenAiModels()
  const resp = await openaiJson<ResponsesApiResult>('/responses', {
    body: {
      model: models.fast,
      instructions:
        'You are Juniper, an academic study intelligence engine for university students. Analyze the lecture transcript and extract a sharp technical summary, concise topic tags, and timestamped exam/coursework hints strictly grounded in the transcript. Never invent timestamps or facts not present in the transcript.',
      input: `Module: ${lec.moduleCode} — ${lec.moduleName}\nLecture: ${lec.title}\n\nTranscript:\n${timestampedBody.slice(0, 48000)}`,
      text: {
        format: {
          type: 'json_schema',
          name: 'juniper_lecture_enrichment',
          strict: true,
          schema: LECTURE_ENRICHMENT_SCHEMA,
        },
      },
    },
  })

  const raw = extractResponseText(resp)
  const parsed = JSON.parse(raw) as LectureEnrichmentPayload

  await ctx.runMutation(internal.openai.saveLectureEnrichment, {
    lectureId,
    summary: parsed.summary.trim(),
    topics: parsed.topics.slice(0, 8),
    examHints: parsed.examHints.slice(0, 8).map((h) => ({
      timestampSeconds: typeof h.timestampSeconds === 'number' ? h.timestampSeconds : undefined,
      hint: h.hint.trim(),
      category: h.category,
    })),
  })

  return parsed
}

export const autoEnrichLecture = internalAction({
  args: { lectureId: v.id('lectures') },
  handler: async (ctx, args) => {
    if (!isOpenAiConfigured()) return { skipped: true }
    try {
      await runLectureEnrichment(ctx, args.lectureId)
      return { skipped: false, ok: true }
    } catch {
      return { skipped: false, ok: false }
    }
  },
})

export const enrichLecture = action({
  args: {
    sessionToken: v.optional(v.string()),
    lectureId: v.id('lectures'),
  },
  handler: async (ctx, args) => {
    await requireAuthAction(ctx, args.sessionToken)
    return await runLectureEnrichment(ctx, args.lectureId)
  },
})

export const listUnenrichedLectureIds = internalQuery({
  args: { limit: v.number() },
  handler: async (ctx, args) => {
    const all = await ctx.db.query('lectures').withIndex('by_date').order('desc').collect()
    return all
      .filter((l) => l.transcriptText.trim().length > 40 && !l.aiEnrichedAt)
      .slice(0, args.limit)
      .map((l) => l._id)
  },
})

export const enrichPendingLectures = action({
  args: {
    sessionToken: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<{ enriched: number; failed: number }> => {
    await requireAuthAction(ctx, args.sessionToken)
    const ids = await ctx.runQuery(internal.openai.listUnenrichedLectureIds, {
      limit: args.limit ?? 5,
    })
    let enriched = 0
    let failed = 0
    for (const lectureId of ids) {
      try {
        await runLectureEnrichment(ctx, lectureId)
        enriched++
      } catch {
        failed++
      }
    }
    return { enriched, failed }
  },
})

// ---------- Vector Stores & File Search Indexing ----------

export const getIndexingSnapshot = internalQuery({
  args: {},
  handler: async (ctx) => {
    const [state, modules, lectures, materials] = await Promise.all([
      ctx.db
        .query('openaiState')
        .withIndex('by_key', (q) => q.eq('key', 'default'))
        .first(),
      ctx.db.query('modules').collect(),
      ctx.db.query('lectures').withIndex('by_date').order('desc').collect(),
      ctx.db.query('materials').order('desc').collect(),
    ])
    const modById = new Map(modules.map((m) => [m._id, m]))
    return {
      state,
      lectures: lectures
        .filter((l) => l.transcriptText.trim().length > 30)
        .map((l) => ({
          id: l._id,
          moduleCode: modById.get(l.moduleId)?.code ?? 'MODULE',
          moduleName: modById.get(l.moduleId)?.name ?? '',
          title: l.title,
          lectureDate: l.lectureDate,
          summary: l.summary,
          notes: l.notes,
          transcriptSegments: l.transcriptSegments,
          transcriptText: l.transcriptText,
          openaiFileId: l.openaiFileId,
        })),
      materials: materials
        .filter((m) => Boolean(m.storageId))
        .map((m) => ({
          id: m._id,
          moduleCode: modById.get(m.moduleId)?.code ?? 'MODULE',
          title: m.title,
          fileName: m.fileName,
          mimeType: m.mimeType,
          storageId: m.storageId!,
          openaiFileId: m.openaiFileId,
        })),
    }
  },
})

export const markLectureIndexed = internalMutation({
  args: { lectureId: v.id('lectures'), openaiFileId: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.lectureId, { openaiFileId: args.openaiFileId })
  },
})

export const markMaterialIndexed = internalMutation({
  args: { materialId: v.id('materials'), openaiFileId: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.materialId, { openaiFileId: args.openaiFileId })
  },
})

export const upsertOpenAiState = internalMutation({
  args: {
    vectorStoreId: v.optional(v.string()),
    vectorStoreName: v.optional(v.string()),
    indexedLectureCount: v.number(),
    indexedMaterialCount: v.number(),
    lastIndexedAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
    clearError: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('openaiState')
      .withIndex('by_key', (q) => q.eq('key', 'default'))
      .first()
    const now = Date.now()
    if (existing) {
      await ctx.db.patch(existing._id, {
        vectorStoreId: args.vectorStoreId ?? existing.vectorStoreId,
        vectorStoreName: args.vectorStoreName ?? existing.vectorStoreName,
        indexedLectureCount: args.indexedLectureCount,
        indexedMaterialCount: args.indexedMaterialCount,
        lastIndexedAt: args.lastIndexedAt ?? existing.lastIndexedAt,
        lastError: args.clearError ? undefined : (args.lastError ?? existing.lastError),
        updatedAt: now,
      })
      return existing._id
    }
    return await ctx.db.insert('openaiState', {
      key: 'default',
      vectorStoreId: args.vectorStoreId,
      vectorStoreName: args.vectorStoreName,
      indexedLectureCount: args.indexedLectureCount,
      indexedMaterialCount: args.indexedMaterialCount,
      lastIndexedAt: args.lastIndexedAt,
      lastError: args.lastError,
      updatedAt: now,
    })
  },
})

export const syncVectorStore = action({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (
    ctx,
    args,
  ): Promise<{
    vectorStoreId: string
    uploadedLectures: number
    uploadedMaterials: number
    totalIndexedLectures: number
    totalIndexedMaterials: number
  }> => {
    await requireAuthAction(ctx, args.sessionToken)
    const snap = await ctx.runQuery(internal.openai.getIndexingSnapshot, {})

    let vectorStoreId = snap.state?.vectorStoreId
    const vectorStoreName = snap.state?.vectorStoreName ?? 'Juniper Academic Knowledge Base'

    if (!vectorStoreId) {
      const created = await openaiJson<{ id: string; name: string }>('/vector_stores', {
        body: { name: vectorStoreName },
      })
      vectorStoreId = created.id
    }

    let uploadedLectures = 0
    let uploadedMaterials = 0

    for (const lec of snap.lectures) {
      if (lec.openaiFileId) continue
      const dateStr = new Date(lec.lectureDate).toISOString().slice(0, 10)
      const body = [
        `# [${lec.moduleCode}] ${lec.title}`,
        `Module: ${lec.moduleCode} — ${lec.moduleName}`,
        `Date: ${dateStr}`,
        lec.summary ? `\n## Summary\n${lec.summary}` : '',
        lec.notes ? `\n## Study Notes\n${lec.notes}` : '',
        '\n## Timestamped Transcript',
        lec.transcriptSegments.length > 0
          ? lec.transcriptSegments
              .map(
                (s) =>
                  `[${formatTs(s.startSeconds)}]${s.speaker ? ` ${s.speaker}:` : ''} ${s.text}`,
              )
              .join('\n')
          : lec.transcriptText,
      ]
        .filter(Boolean)
        .join('\n')

      const safeName = `${lec.moduleCode}_${dateStr}_${lec.title.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 48)}.md`
      const uploaded = await uploadOpenAiFile({
        filename: safeName,
        content: body,
        mimeType: 'text/markdown',
      })

      await openaiJson(`/vector_stores/${encodeURIComponent(vectorStoreId)}/files`, {
        body: {
          file_id: uploaded.id,
          attributes: {
            kind: 'lecture',
            moduleCode: lec.moduleCode,
            lectureId: lec.id,
          },
        },
      })

      await ctx.runMutation(internal.openai.markLectureIndexed, {
        lectureId: lec.id,
        openaiFileId: uploaded.id,
      })
      uploadedLectures++
    }

    const supportedExtRe = /\.(pdf|md|txt|docx|pptx|html|json|py|ts|js|c|cpp|java)$/i
    for (const mat of snap.materials) {
      if (mat.openaiFileId) continue
      if (!supportedExtRe.test(mat.fileName)) continue
      const blob = await ctx.storage.get(mat.storageId)
      if (!blob) continue
      const arrayBuf = await blob.arrayBuffer()
      if (arrayBuf.byteLength > 20 * 1024 * 1024) continue

      const uploaded = await uploadOpenAiFile({
        filename: `${mat.moduleCode}_${mat.fileName}`,
        content: arrayBuf,
        mimeType: mat.mimeType ?? 'application/pdf',
      })
      await openaiJson(`/vector_stores/${encodeURIComponent(vectorStoreId)}/files`, {
        body: {
          file_id: uploaded.id,
          attributes: {
            kind: 'material',
            moduleCode: mat.moduleCode,
          },
        },
      })
      await ctx.runMutation(internal.openai.markMaterialIndexed, {
        materialId: mat.id,
        openaiFileId: uploaded.id,
      })
      uploadedMaterials++
    }

    const totalIndexedLectures =
      snap.lectures.filter((l) => Boolean(l.openaiFileId)).length + uploadedLectures
    const totalIndexedMaterials =
      snap.materials.filter((m) => Boolean(m.openaiFileId)).length + uploadedMaterials

    await ctx.runMutation(internal.openai.upsertOpenAiState, {
      vectorStoreId,
      vectorStoreName,
      indexedLectureCount: totalIndexedLectures,
      indexedMaterialCount: totalIndexedMaterials,
      lastIndexedAt: Date.now(),
      clearError: true,
    })

    return {
      vectorStoreId,
      uploadedLectures,
      uploadedMaterials,
      totalIndexedLectures,
      totalIndexedMaterials,
    }
  },
})

// ---------- Ask Juniper (Responses API + File Search + Structured Citations) ----------

export const getAskContext = internalQuery({
  args: {
    moduleId: v.optional(v.id('modules')),
    lectureId: v.optional(v.id('lectures')),
  },
  handler: async (ctx, args) => {
    const [state, modules, lectures, deadlines, announcements] = await Promise.all([
      ctx.db
        .query('openaiState')
        .withIndex('by_key', (q) => q.eq('key', 'default'))
        .first(),
      ctx.db.query('modules').collect(),
      args.lectureId
        ? ctx.db.get(args.lectureId).then((l) => (l ? [l] : []))
        : args.moduleId
          ? ctx.db
              .query('lectures')
              .withIndex('by_module', (q) => q.eq('moduleId', args.moduleId!))
              .order('desc')
              .take(8)
          : ctx.db.query('lectures').withIndex('by_date').order('desc').take(10),
      ctx.db.query('deadlines').withIndex('by_due').order('asc').take(12),
      ctx.db.query('announcements').withIndex('by_posted').order('desc').take(8),
    ])

    const modById = new Map(modules.map((m) => [m._id, m]))
    const activeMod = args.moduleId ? modById.get(args.moduleId) : null

    const compactContext = [
      activeMod ? `Focused Module: ${activeMod.code} — ${activeMod.name}` : 'Scope: Full Workspace',
      '\nModules:',
      ...modules.map((m) => `- ${m.code}: ${m.name} (${m.term})`),
      '\nUpcoming Deadlines:',
      ...deadlines
        .filter((d) => d.status !== 'done')
        .slice(0, 8)
        .map((d) => {
          const code = d.moduleId ? modById.get(d.moduleId)?.code : 'GENERAL'
          return `- [${code}] ${d.title} due ${new Date(d.dueAt).toISOString().slice(0, 10)}`
        }),
      '\nRecent Announcements:',
      ...announcements.slice(0, 5).map((a) => {
        const code = a.moduleId ? modById.get(a.moduleId)?.code : 'MINERVA'
        return `- [${code}] ${a.title}: ${a.body.slice(0, 180)}`
      }),
      '\nLecture Excerpts (with timestamps):',
      ...lectures.map((l) => {
        const code = modById.get(l.moduleId)?.code ?? 'MODULE'
        const segs =
          l.transcriptSegments.length > 0
            ? l.transcriptSegments
                .slice(0, args.lectureId ? 240 : 40)
                .map((s) => `[${formatTs(s.startSeconds)} | ${s.startSeconds}s] ${s.text}`)
                .join('\n')
            : l.transcriptText.slice(0, args.lectureId ? 16000 : 2400)
        return `### [${code}] ${l.title} (lectureId=${l._id})\n${l.summary ? `Summary: ${l.summary}\n` : ''}${l.notes ? `Notes: ${l.notes}\n` : ''}${segs}`
      }),
    ].join('\n')

    return {
      vectorStoreId: state?.vectorStoreId ?? null,
      activeModuleCode: activeMod?.code ?? null,
      compactContext: compactContext.slice(0, 42000),
      lectureLookup: lectures.map((l) => ({
        id: l._id,
        title: l.title,
        moduleCode: modById.get(l.moduleId)?.code ?? 'MODULE',
        panoptoUrl: l.panoptoUrl ?? null,
      })),
    }
  },
})

export interface AskJuniperResult {
  answer: string
  citations: Array<{
    moduleCode: string
    lectureTitle: string
    lectureId: string | null
    timestampLabel: string | null
    timestampSeconds: number | null
    quote: string
  }>
  fileCitations: Array<{ fileId: string; filename: string }>
  followUps: string[]
  usedFileSearch: boolean
  model: string
}

const ASK_JUNIPER_SCHEMA = {
  type: 'object',
  properties: {
    answer: {
      type: 'string',
      description: 'Clear, grounded academic answer with concrete details and module/timestamp citations.',
    },
    citations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          moduleCode: { type: 'string' },
          lectureTitle: { type: 'string' },
          lectureId: { type: ['string', 'null'] },
          timestampLabel: { type: ['string', 'null'] },
          timestampSeconds: { type: ['number', 'null'] },
          quote: { type: 'string' },
        },
        required: [
          'moduleCode',
          'lectureTitle',
          'lectureId',
          'timestampLabel',
          'timestampSeconds',
          'quote',
        ],
        additionalProperties: false,
      },
    },
    followUps: {
      type: 'array',
      items: { type: 'string' },
      description: '2 to 3 concise follow-up study questions.',
    },
  },
  required: ['answer', 'citations', 'followUps'],
  additionalProperties: false,
}

export const askJuniper = action({
  args: {
    sessionToken: v.optional(v.string()),
    question: v.string(),
    moduleId: v.optional(v.id('modules')),
    lectureId: v.optional(v.id('lectures')),
  },
  handler: async (ctx, args): Promise<AskJuniperResult> => {
    await requireAuthAction(ctx, args.sessionToken)
    const question = args.question.trim()
    if (!question) throw new Error('Question cannot be empty')

    const ctxData = await ctx.runQuery(internal.openai.getAskContext, {
      moduleId: args.moduleId,
      lectureId: args.lectureId,
    })
    const models = getOpenAiModels()
    const useFileSearch = Boolean(ctxData.vectorStoreId && !args.lectureId)

    const body: Record<string, unknown> = {
      model: models.workhorse,
      instructions:
        'You are Juniper, a University of Leeds AI study assistant grounded strictly in the student’s synced lectures, slides, announcements, and deadlines. Cite exact module codes, lecture titles, and [MM:SS] timestamps whenever referencing spoken lecture content. If something is not in the materials, say so clearly.',
      input: `Student question: ${question}\n\nWorkspace context:\n${ctxData.compactContext}`,
      text: {
        format: {
          type: 'json_schema',
          name: 'juniper_grounded_answer',
          strict: true,
          schema: ASK_JUNIPER_SCHEMA,
        },
      },
    }

    if (useFileSearch && ctxData.vectorStoreId) {
      body.tools = [
        {
          type: 'file_search',
          vector_store_ids: [ctxData.vectorStoreId],
          max_num_results: 6,
        },
      ]
    }

    const resp = await openaiJson<ResponsesApiResult>('/responses', { body })
    const raw = extractResponseText(resp)
    const parsed = JSON.parse(raw) as Omit<AskJuniperResult, 'fileCitations' | 'usedFileSearch' | 'model'>
    const fileCitations = extractFileCitations(resp)

    return {
      ...parsed,
      fileCitations,
      usedFileSearch: useFileSearch,
      model: resp.model || models.workhorse,
    }
  },
})
