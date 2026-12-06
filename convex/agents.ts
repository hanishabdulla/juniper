'use node'

import { Agent, run, tool } from '@openai/agents'
import { v } from 'convex/values'
import { z } from 'zod'
import { internal } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { action } from './_generated/server'
import { requireAuthAction } from './auth'
import { getOpenAiApiKey, getOpenAiModels } from './openaiClient'

const RevisionScheduleSchema = z.object({
  title: z.string(),
  summary: z.string(),
  sessions: z
    .array(
      z.object({
        dayLabel: z.string(),
        moduleCode: z.string(),
        title: z.string(),
        durationMinutes: z.number().int().min(20).max(180),
        focus: z.string(),
        linkedLectureTitle: z.string().nullable(),
        priority: z.enum(['low', 'medium', 'high']),
      }),
    )
    .min(3)
    .max(10),
})

export const generateRevisionPlan = action({
  args: {
    sessionToken: v.optional(v.string()),
    focusModuleCode: v.optional(v.string()),
    daysAhead: v.optional(v.number()),
    goal: v.optional(v.string()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    planId: Id<'revisionPlans'>
    title: string
    summary: string
    sessionCount: number
  }> => {
    await requireAuthAction(ctx, args.sessionToken)
    // Ensure OPENAI_API_KEY is configured before running @openai/agents
    getOpenAiApiKey()

    const daysAhead = Math.min(14, Math.max(3, args.daysAhead ?? 7))
    const snapshot = await ctx.runQuery(internal.revisionPlans.getPlanningSnapshot, {
      focusModuleCode: args.focusModuleCode,
      daysAhead,
    })

    const models = getOpenAiModels()

    // Shared Zod-validated tools backed by live Juniper Convex data
    const getDeadlinesTool = tool({
      name: 'get_juniper_deadlines',
      description: 'Return open university deadlines, weights, and remaining days from Juniper.',
      parameters: z.object({}),
      execute: async () => JSON.stringify(snapshot.activeDeadlines),
    })

    const getModulesAndLecturesTool = tool({
      name: 'get_juniper_modules_and_lectures',
      description:
        'Return module grade averages, recent Panopto lecture summaries, topics, and AI exam hints.',
      parameters: z.object({}),
      execute: async () =>
        JSON.stringify({
          modules: snapshot.modules,
          recentAnnouncements: snapshot.recentAnnouncements,
        }),
    })

    // Agent 1: Deadline & Risk Triage Specialist
    const triageAgent = new Agent({
      name: 'DeadlineTriageAgent',
      model: models.fast,
      instructions:
        'You are the Deadline & Grade Risk Triage Agent inside Juniper. Call get_juniper_deadlines and get_juniper_modules_and_lectures, then output a crisp 4-6 bullet risk ranking identifying which assessments and modules need immediate attention based on due dates, weight%, and current grade averages.',
      tools: [getDeadlinesTool, getModulesAndLecturesTool],
    })

    // Agent 2: Lecture & Exam-Hint Gap Analyst
    const gapAgent = new Agent({
      name: 'LectureGapAgent',
      model: models.fast,
      instructions:
        'You are the Lecture & Exam-Hint Gap Analyst inside Juniper. Using the triage brief and get_juniper_modules_and_lectures, identify the 4-6 highest-yield lecture concepts, formulas, coursework traps, and exam hints the student must review next. Always reference exact lecture titles.',
      tools: [getModulesAndLecturesTool],
    })

    // Agent 3: Revision Schedule Architect (Structured Output via Zod)
    const architectAgent = new Agent({
      name: 'RevisionArchitectAgent',
      model: models.workhorse,
      instructions: `You are the Revision Schedule Architect inside Juniper. Synthesize the Triage Report and Lecture Gap Report into an actionable ${daysAhead}-day revision plan starting from ${snapshot.todayIso}. Produce 5 to 8 focused study sessions (30–90 min each), ordered chronologically (Day 1, Day 2, ...), with concrete focus steps and linkedLectureTitle whenever applicable.`,
      outputType: RevisionScheduleSchema,
    })

    const userGoal = args.goal?.trim()
      ? `Student goal: ${args.goal.trim()}`
      : `Build a balanced ${daysAhead}-day revision plan maximizing upcoming coursework & exam readiness.`

    const triageRun = await run(
      triageAgent,
      `Today is ${snapshot.todayIso}. Focus module: ${snapshot.focusModuleCode ?? 'All active modules'}. ${userGoal}`,
    )
    const triageText =
      typeof triageRun.finalOutput === 'string'
        ? triageRun.finalOutput
        : JSON.stringify(triageRun.finalOutput)

    const gapRun = await run(
      gapAgent,
      `Triage Report:\n${triageText}\n\nIdentify the top lecture topics, exam hints, and un-noted lectures to target.`,
    )
    const gapText =
      typeof gapRun.finalOutput === 'string'
        ? gapRun.finalOutput
        : JSON.stringify(gapRun.finalOutput)

    const scheduleRun = await run(
      architectAgent,
      `${userGoal}\n\n--- Triage Report ---\n${triageText}\n\n--- Lecture Gap Report ---\n${gapText}`,
    )

    const finalPlan = RevisionScheduleSchema.parse(scheduleRun.finalOutput)

    const planId = await ctx.runMutation(internal.revisionPlans.savePlanInternal, {
      title: finalPlan.title,
      focusModuleCode: args.focusModuleCode?.trim().toUpperCase() || undefined,
      daysAhead,
      summary: finalPlan.summary,
      agentTrace: [
        {
          agent: 'DeadlineTriageAgent',
          role: 'Assessed deadline urgency, weights & module averages',
          outputSummary: triageText.slice(0, 420),
        },
        {
          agent: 'LectureGapAgent',
          role: 'Mapped high-yield transcripts, exam hints & study gaps',
          outputSummary: gapText.slice(0, 420),
        },
        {
          agent: 'RevisionArchitectAgent',
          role: `Synthesized ${finalPlan.sessions.length} chronological study blocks`,
          outputSummary: finalPlan.summary.slice(0, 420),
        },
      ],
      sessions: finalPlan.sessions.map((s) => ({
        dayLabel: s.dayLabel,
        moduleCode: s.moduleCode.toUpperCase(),
        title: s.title,
        durationMinutes: s.durationMinutes,
        focus: s.focus,
        linkedLectureTitle: s.linkedLectureTitle ?? undefined,
        priority: s.priority,
      })),
    })

    return {
      planId,
      title: finalPlan.title,
      summary: finalPlan.summary,
      sessionCount: finalPlan.sessions.length,
    }
  },
})
