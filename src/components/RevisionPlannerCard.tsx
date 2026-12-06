import { convexQuery } from '@convex-dev/react-query'
import { useQuery } from '@tanstack/react-query'
import { useAction, useMutation } from 'convex/react'
import {
  Bot,
  CalendarPlus,
  Check,
  Clock,
  Layers,
  Loader2,
  Sparkles,
} from 'lucide-react'
import { useState } from 'react'
import { api } from '@convex/_generated/api'
import { useSessionToken } from '~/components/AuthGate'

export function RevisionPlannerCard({
  modules,
}: {
  modules: Array<{ _id: string; code: string; name: string }>
}) {
  const sessionToken = useSessionToken()
  const { data: plans } = useQuery(
    convexQuery(api.revisionPlans.list, { sessionToken, limit: 3 }),
  )
  const generatePlan = useAction(api.agents.generateRevisionPlan)
  const commitPlan = useMutation(api.revisionPlans.commitPlanToPlanner)

  const [focusModuleCode, setFocusModuleCode] = useState('')
  const [daysAhead, setDaysAhead] = useState(7)
  const [goal, setGoal] = useState('')
  const [generating, setGenerating] = useState(false)
  const [committingId, setCommittingId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const latest = plans?.[0]

  async function handleGenerate() {
    setGenerating(true)
    setError(null)
    setNotice(null)
    try {
      const res = await generatePlan({
        sessionToken,
        focusModuleCode: focusModuleCode || undefined,
        daysAhead,
        goal: goal.trim() || undefined,
      })
      setNotice(`Generated "${res.title}" (${res.sessionCount} focused sessions).`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setGenerating(false)
    }
  }

  async function handleCommit() {
    if (!latest) return
    setCommittingId(latest._id)
    setError(null)
    try {
      const res = await commitPlan({ sessionToken, planId: latest._id })
      setNotice(`Added ${res.created} study blocks to your Juniper Planner.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setCommittingId(null)
    }
  }

  return (
    <section className="md-card p-5 sm:p-6 space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xl font-semibold">
                Multi-Agent Revision Architect
              </h2>
              <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)]">
                @openai/agents
              </span>
            </div>
            <p className="text-xs text-[var(--md-on-surface-variant)] mt-0.5">
              Three OpenAI Agents (Deadline Triage → Lecture Gap Analyst → Schedule Architect) build a grounded study plan from your Minerva deadlines, grades, and Panopto transcripts.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <select
          value={focusModuleCode}
          onChange={(e) => setFocusModuleCode(e.target.value)}
          className="md-input h-11 px-4 text-xs font-medium rounded-full sm:col-span-3"
        >
          <option value="">All modules</option>
          {modules.map((m) => (
            <option key={m._id} value={m.code}>
              {m.code} — {m.name}
            </option>
          ))}
        </select>

        <select
          value={daysAhead}
          onChange={(e) => setDaysAhead(Number(e.target.value))}
          className="md-input h-11 px-4 text-xs font-medium rounded-full sm:col-span-2"
        >
          <option value={3}>3 days</option>
          <option value={7}>7 days</option>
          <option value={14}>14 days</option>
        </select>

        <input
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          placeholder="Optional goal (e.g. Ace COMP3811 Coursework 2 & prep for SVM exam)…"
          className="md-input h-11 px-4 text-xs rounded-full sm:col-span-4"
        />

        <button
          type="button"
          disabled={generating}
          onClick={() => void handleGenerate()}
          className="md-btn-filled h-11 px-5 text-xs inline-flex items-center justify-center gap-2 sm:col-span-3 disabled:opacity-50"
        >
          {generating ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          <span>{generating ? 'Running 3 agents…' : 'Generate plan'}</span>
        </button>
      </div>

      {notice && (
        <div className="px-4 py-3 rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] text-xs font-medium flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="px-4 py-3 rounded-2xl bg-[var(--md-error-container)] text-[var(--md-on-error-container)] text-xs font-mono">
          {error}
        </div>
      )}

      {latest && (
        <div className="space-y-4 pt-1">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[var(--md-surface-container-lowest)]">
            <div className="space-y-1">
              <div className="font-display text-lg font-semibold text-[var(--md-on-surface)]">
                {latest.title}
              </div>
              <p className="text-xs text-[var(--md-on-surface-variant)] leading-relaxed">
                {latest.summary}
              </p>
            </div>
            <button
              type="button"
              disabled={committingId === latest._id}
              onClick={() => void handleCommit()}
              className="md-btn-tonal px-4 py-2 text-xs inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
            >
              <CalendarPlus className="w-4 h-4" />
              <span>
                {committingId === latest._id ? 'Adding…' : 'Add sessions to Planner'}
              </span>
            </button>
          </div>

          {/* Agent Pipeline Trace */}
          <details className="rounded-2xl bg-[var(--md-surface-container-lowest)]/75">
            <summary className="px-4 py-3 text-xs font-semibold text-[var(--md-on-surface-variant)] cursor-pointer flex items-center gap-2">
              <Layers className="w-3.5 h-3.5 text-[var(--md-primary)]" />
              <span>View 3-agent orchestration trace ({latest.agentTrace.length} stages)</span>
            </summary>
            <div className="px-4 pb-4 grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {latest.agentTrace.map((step, i) => (
                <div
                  key={i}
                  className="p-3 rounded-xl bg-[var(--md-surface-container-low)] space-y-1"
                >
                  <div className="text-xs font-mono font-semibold text-[var(--md-primary)]">
                    {i + 1}. {step.agent}
                  </div>
                  <div className="text-[11px] font-medium text-[var(--md-on-surface)]">
                    {step.role}
                  </div>
                  <p className="text-[11px] text-[var(--md-on-surface-variant)] leading-relaxed line-clamp-4">
                    {step.outputSummary}
                  </p>
                </div>
              ))}
            </div>
          </details>

          {/* Study Sessions */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {latest.sessions.map((s, idx) => (
              <div
                key={idx}
                className="p-4 rounded-[18px] bg-[var(--md-surface-container-lowest)] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] font-semibold">
                      {s.moduleCode}
                    </span>
                    <span className="text-[var(--md-on-surface-variant)]">{s.dayLabel}</span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[var(--md-on-surface-variant)]">
                    <Clock className="w-3 h-3" />
                    {s.durationMinutes}m
                  </span>
                </div>
                <div className="text-sm font-semibold text-[var(--md-on-surface)]">{s.title}</div>
                <p className="text-xs text-[var(--md-on-surface-variant)] leading-relaxed">
                  {s.focus}
                </p>
                {s.linkedLectureTitle && (
                  <div className="text-[11px] font-mono text-[var(--md-primary)] truncate">
                    ↳ {s.linkedLectureTitle}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
