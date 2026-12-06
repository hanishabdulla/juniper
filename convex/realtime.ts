import { v } from 'convex/values'
import { internal } from './_generated/api'
import { action, internalQuery, mutation, query } from './_generated/server'
import { requireAuth, requireAuthAction } from './auth'
import { getOpenAiModels, openaiJson } from './openaiClient'

function formatTs(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
}

export const getVivaContext = internalQuery({
  args: {
    lectureId: v.optional(v.id('lectures')),
    moduleId: v.optional(v.id('modules')),
  },
  handler: async (ctx, args) => {
    if (args.lectureId) {
      const lec = await ctx.db.get(args.lectureId)
      if (!lec) return null
      const mod = await ctx.db.get(lec.moduleId)
      const transcript =
        lec.transcriptSegments.length > 0
          ? lec.transcriptSegments
              .slice(0, 180)
              .map((s) => `[${formatTs(s.startSeconds)}] ${s.text}`)
              .join('\n')
          : lec.transcriptText.slice(0, 16000)
      return {
        title: `${mod?.code ?? 'MODULE'} — ${lec.title}`,
        moduleCode: mod?.code ?? 'MODULE',
        moduleName: mod?.name ?? '',
        lectureTitle: lec.title,
        summary: lec.summary ?? '',
        notes: lec.notes ?? '',
        examHints: (lec.examHints ?? []).map((h) => h.hint),
        transcript: transcript.slice(0, 16000),
      }
    }

    if (args.moduleId) {
      const mod = await ctx.db.get(args.moduleId)
      if (!mod) return null
      const lectures = await ctx.db
        .query('lectures')
        .withIndex('by_module', (q) => q.eq('moduleId', args.moduleId!))
        .order('desc')
        .take(5)
      const combined = lectures
        .map(
          (l) =>
            `### ${l.title}\n${l.summary ? `Summary: ${l.summary}\n` : ''}${l.transcriptText.slice(0, 2600)}`,
        )
        .join('\n\n')
      return {
        title: `${mod.code} — ${mod.name} Viva`,
        moduleCode: mod.code,
        moduleName: mod.name,
        lectureTitle: `Recent ${mod.code} Lectures`,
        summary: mod.description ?? '',
        notes: '',
        examHints: lectures.flatMap((l) => (l.examHints ?? []).map((h) => h.hint)).slice(0, 10),
        transcript: combined.slice(0, 16000),
      }
    }

    return null
  },
})

export interface RealtimeClientSecretResponse {
  value?: string
  client_secret?: { value: string; expires_at?: number }
  expires_at?: number
  session?: Record<string, unknown>
}

export const createVivaSession = action({
  args: {
    sessionToken: v.optional(v.string()),
    lectureId: v.optional(v.id('lectures')),
    moduleId: v.optional(v.id('modules')),
    difficulty: v.optional(v.union(v.literal('supportive'), v.literal('standard'), v.literal('rigorous'))),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    clientSecret: string
    expiresAt: number | null
    model: string
    voice: string
    sessionTitle: string
  }> => {
    await requireAuthAction(ctx, args.sessionToken)
    const vivaCtx = await ctx.runQuery(internal.realtime.getVivaContext, {
      lectureId: args.lectureId,
      moduleId: args.moduleId,
    })
    if (!vivaCtx) {
      throw new Error('Select a lecture or module to start a Realtime Viva session.')
    }

    const models = getOpenAiModels()
    const tone =
      args.difficulty === 'rigorous'
        ? 'Be a rigorous UK Russell Group external examiner: probe derivations, edge cases, and precision.'
        : args.difficulty === 'supportive'
          ? 'Be encouraging and Socratic: give gentle hints when the student hesitates.'
          : 'Be a warm, sharp University of Leeds lecturer running a 3-minute oral viva check-in.'

    const instructions = [
      `You are Juniper Viva Coach, an interactive spoken oral examiner for ${vivaCtx.moduleCode} (${vivaCtx.moduleName}).`,
      tone,
      'Rules:',
      '- Keep each spoken turn concise (2–4 sentences) so the student can interrupt naturally.',
      '- Start immediately by greeting the student in one sentence and asking your first focused conceptual question directly from the lecture below.',
      '- Compare the student’s spoken answer against what the lecturer actually taught. Cite exact terms or timestamps when correcting misconceptions.',
      '- Whenever the student struggles with or misses a key concept, call the `log_weak_topic` tool so Juniper saves it to their study notes.',
      '',
      `Topic: ${vivaCtx.lectureTitle}`,
      vivaCtx.summary ? `Summary: ${vivaCtx.summary}` : '',
      vivaCtx.examHints.length > 0 ? `Exam Hints:\n- ${vivaCtx.examHints.join('\n- ')}` : '',
      vivaCtx.notes ? `Student Notes:\n${vivaCtx.notes}` : '',
      `Lecture Source Material:\n${vivaCtx.transcript}`,
    ]
      .filter(Boolean)
      .join('\n')

    const resp = await openaiJson<RealtimeClientSecretResponse>('/realtime/client_secrets', {
      body: {
        session: {
          type: 'realtime',
          model: models.realtime,
          instructions,
          audio: {
            output: {
              voice: models.realtimeVoice,
            },
          },
          tools: [
            {
              type: 'function',
              name: 'log_weak_topic',
              description:
                'Log a concept the student struggled with during the viva so Juniper appends it to their study notes.',
              parameters: {
                type: 'object',
                properties: {
                  topic: {
                    type: 'string',
                    description: 'Short concept name (e.g. "Schlick Fresnel F0 for metals")',
                  },
                  feedback: {
                    type: 'string',
                    description: 'One-sentence reminder of the correct explanation from the lecture',
                  },
                },
                required: ['topic', 'feedback'],
              },
            },
          ],
        },
      },
    })

    const clientSecret = resp.value ?? resp.client_secret?.value
    if (!clientSecret) {
      throw new Error('OpenAI Realtime API did not return an ephemeral client secret')
    }

    return {
      clientSecret,
      expiresAt: resp.expires_at ?? resp.client_secret?.expires_at ?? null,
      model: models.realtime,
      voice: models.realtimeVoice,
      sessionTitle: vivaCtx.title,
    }
  },
})

export const saveVivaResult = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    lectureId: v.optional(v.id('lectures')),
    moduleId: v.optional(v.id('modules')),
    title: v.string(),
    transcript: v.array(
      v.object({
        role: v.union(v.literal('user'), v.literal('assistant')),
        text: v.string(),
        at: v.number(),
      }),
    ),
    weakTopics: v.array(v.string()),
    scoreNote: v.optional(v.string()),
    appendToLectureNotes: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const now = Date.now()
    const id = await ctx.db.insert('vivaSessions', {
      lectureId: args.lectureId,
      moduleId: args.moduleId,
      title: args.title,
      startedAt: args.transcript[0]?.at ?? now,
      endedAt: now,
      transcript: args.transcript,
      weakTopics: args.weakTopics,
      scoreNote: args.scoreNote,
    })

    if (args.appendToLectureNotes && args.lectureId && args.weakTopics.length > 0) {
      const lec = await ctx.db.get(args.lectureId)
      if (lec) {
        const block = [
          `### Viva Coach Review (${new Date(now).toISOString().slice(0, 10)})`,
          ...args.weakTopics.map((t) => `- Revise: ${t}`),
        ].join('\n')
        const nextNotes = lec.notes?.trim() ? `${lec.notes.trim()}\n\n${block}` : block
        await ctx.db.patch(args.lectureId, { notes: nextNotes, updatedAt: now })
      }
    }

    return { id }
  },
})

export const listVivaSessions = query({
  args: {
    sessionToken: v.optional(v.string()),
    lectureId: v.optional(v.id('lectures')),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const rows = args.lectureId
      ? await ctx.db
          .query('vivaSessions')
          .withIndex('by_lecture', (q) => q.eq('lectureId', args.lectureId))
          .order('desc')
          .take(args.limit ?? 8)
      : await ctx.db
          .query('vivaSessions')
          .withIndex('by_started')
          .order('desc')
          .take(args.limit ?? 10)
    return rows
  },
})
