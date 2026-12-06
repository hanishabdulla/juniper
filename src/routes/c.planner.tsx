import { convexQuery } from '@convex-dev/react-query'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { useMutation } from 'convex/react'
import {
  CalendarClock,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { api } from '@convex/_generated/api'
import { useSessionToken } from '~/components/AuthGate'
import { AddDeadlineModal } from '~/components/Modals'
import { RevisionPlannerCard } from '~/components/RevisionPlannerCard'
import { formatDateTimeShort, formatRelativeDue } from '~/lib/format'
import { parseIcalDeadlines } from '~/lib/parsers'

export const Route = createFileRoute('/c/planner')({
  component: PlannerPage,
})

function PlannerPage() {
  const sessionToken = useSessionToken()
  const { data: deadlines, isPending } = useQuery(
    convexQuery(api.deadlines.list, { sessionToken }),
  )
  const { data: modules } = useQuery(
    convexQuery(api.modules.list, { sessionToken }),
  )

  const removeDeadline = useMutation(api.deadlines.remove)
  const importBulk = useMutation(api.deadlines.importBulk)

  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | 'done'>(
    'active',
  )
  const [moduleFilter, setModuleFilter] = useState<string>('all')
  const [showAdd, setShowAdd] = useState(false)
  const [icalNotice, setIcalNotice] = useState<string | null>(null)

  const filtered = useMemo(() => {
    return (deadlines ?? []).filter((d) => {
      if (statusFilter === 'active' && d.status === 'done') return false
      if (statusFilter === 'done' && d.status !== 'done') return false
      if (moduleFilter !== 'all' && d.moduleId !== moduleFilter) return false
      return true
    })
  }, [deadlines, statusFilter, moduleFilter])

  const now = Date.now()
  const weekAhead = now + 7 * 24 * 60 * 60 * 1000

  const groups = useMemo(() => {
    const overdue = filtered.filter((d) => d.status !== 'done' && d.dueAt < now)
    const thisWeek = filtered.filter(
      (d) => d.status !== 'done' && d.dueAt >= now && d.dueAt <= weekAhead,
    )
    const later = filtered.filter((d) => d.status !== 'done' && d.dueAt > weekAhead)
    const done = filtered.filter((d) => d.status === 'done')
    return [
      { key: 'overdue', title: 'Overdue', items: overdue },
      { key: 'week', title: 'Due this week', items: thisWeek },
      { key: 'later', title: 'Upcoming later', items: later },
      { key: 'done', title: 'Completed', items: done },
    ].filter((g) => g.items.length > 0)
  }, [filtered, now, weekAhead])

  async function handleIcsUpload(file: File | null) {
    if (!file) return
    const text = await file.text()
    const parsed = parseIcalDeadlines(text)
    if (parsed.length === 0) {
      setIcalNotice('No calendar events found in that .ics file.')
      return
    }
    const res = await importBulk({ sessionToken, items: parsed })
    setIcalNotice(`Imported ${res.imported} deadlines from ${file.name}.`)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center px-3 py-1 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] text-xs font-medium mb-2.5">
            Academic Planner
          </div>
          <h1 className="font-display text-4xl font-semibold">
            Deadlines &amp; Assessments
          </h1>
          <p className="text-sm text-[var(--md-on-surface-variant)] mt-1">
            Completion and grades update automatically from Minerva sync. Add custom deadlines for anything outside Minerva.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="md-btn-tonal px-4 py-2.5 text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>Import .ics</span>
            <input
              type="file"
              accept=".ics,text/calendar"
              className="hidden"
              onChange={(e) => handleIcsUpload(e.target.files?.[0] ?? null)}
            />
          </label>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="md-btn-filled px-5 py-2.5 text-xs sm:text-sm inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>New deadline</span>
          </button>
        </div>
      </div>

      {icalNotice && (
        <div className="px-5 py-3.5 rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] text-xs font-medium flex items-center justify-between">
          <span>{icalNotice}</span>
          <button
            type="button"
            onClick={() => setIcalNotice(null)}
            className="font-semibold underline ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Layer 4: Multi-Agent Revision Architect (@openai/agents) */}
      <RevisionPlannerCard modules={modules ?? []} />

      {/* M3 Segmented Filter + Module Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="md-segmented">
          {(
            [
              ['active', 'Active'],
              ['all', 'All'],
              ['done', 'Completed'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-active={statusFilter === id}
              onClick={() => setStatusFilter(id)}
            >
              {statusFilter === id && <Check className="w-3.5 h-3.5" />}
              <span>{label}</span>
            </button>
          ))}
        </div>

        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          className="md-input h-10 px-4 text-xs font-medium rounded-full"
        >
          <option value="all">All modules</option>
          {(modules ?? []).map((m) => (
            <option key={m._id} value={m._id}>
              {m.code} — {m.name}
            </option>
          ))}
        </select>
      </div>

      {/* Grouped Deadlines */}
      {isPending ? (
        <div className="h-64 rounded-[24px] animate-pulse bg-[var(--md-surface-container)]" />
      ) : groups.length === 0 ? (
        <div className="md-card p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] flex items-center justify-center mx-auto">
            <CalendarPlus className="w-6 h-6" />
          </div>
          <div className="font-display text-2xl font-semibold">Nothing scheduled here</div>
          <p className="text-xs text-[var(--md-on-surface-variant)]">
            Add a deadline manually, import a calendar .ics file, or run <code className="font-mono">npm run sync</code>.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.key} className="space-y-2.5">
              <div className="flex items-center gap-2 px-1">
                <h2 className="text-sm font-semibold text-[var(--md-on-surface-variant)]">
                  {group.title}
                </h2>
                <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface-variant)]">
                  {group.items.length}
                </span>
              </div>
              <div className="md-card p-2.5 space-y-1.5">
                {group.items.map((d) => {
                  const due = formatRelativeDue(d.dueAt)
                  return (
                    <div
                      key={d._id}
                      className="p-4 rounded-[18px] bg-[var(--md-surface-container-lowest)]/85 hover:bg-[var(--md-surface-container-lowest)] flex items-start justify-between gap-4 transition-colors"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <span
                          className="mt-0.5 shrink-0 text-[var(--md-on-surface-variant)]"
                          title={
                            d.autoState === 'graded'
                              ? 'Graded in Minerva'
                              : d.autoState === 'submitted'
                                ? 'Submitted in Minerva'
                                : d.autoState === 'exempt'
                                  ? 'Exempt in Minerva'
                                  : d.autoState === 'past_due'
                                    ? 'Past due'
                                    : 'Upcoming'
                          }
                        >
                          {d.status === 'done' ? (
                            <CheckCircle2 className="w-5 h-5 text-[var(--md-primary)]" />
                          ) : d.autoState === 'past_due' ? (
                            <Clock className="w-5 h-5 text-[var(--md-warning)]" />
                          ) : (
                            <CalendarClock className="w-5 h-5" />
                          )}
                        </span>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            {d.moduleCode && (
                              <span className="inline-flex items-center gap-1.5 font-mono font-semibold px-2.5 py-0.5 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)]">
                                <span
                                  className="j-mod-dot w-1.5 h-1.5 rounded-full"
                                  style={{ '--mod': d.moduleColor } as CSSProperties}
                                />
                                {d.moduleCode}
                              </span>
                            )}
                            <span className="uppercase font-mono text-[10.5px] text-[var(--md-on-surface-variant)]">
                              {d.kind}
                            </span>
                            {d.weightPercent && (
                              <span className="font-mono text-[11px] text-[var(--md-on-surface-variant)]">
                                · {d.weightPercent}%
                              </span>
                            )}
                            {d.isManual && (
                              <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface-variant)]">
                                Custom
                              </span>
                            )}
                            {d.autoState === 'graded' && (
                              <span className="text-[10.5px] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
                                {d.gradeDisplay ? `Graded · ${d.gradeDisplay}` : 'Graded'}
                              </span>
                            )}
                            {d.autoState === 'submitted' && (
                              <span className="text-[10.5px] font-medium px-2.5 py-0.5 rounded-full bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)]">
                                Submitted
                              </span>
                            )}
                            {d.autoState === 'exempt' && (
                              <span className="text-[10.5px] font-medium px-2.5 py-0.5 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface-variant)]">
                                Exempt
                              </span>
                            )}
                          </div>

                          <div
                            className={`font-semibold text-[15px] mt-1.5 ${
                              d.status === 'done'
                                ? 'line-through text-[var(--md-on-surface-variant)]'
                                : 'text-[var(--md-on-surface)]'
                            }`}
                          >
                            {d.title}
                          </div>
                          {d.description && (
                            <p className="text-xs text-[var(--md-on-surface-variant)] mt-1 leading-relaxed max-w-2xl">
                              {d.description}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <span
                            className={`inline-block text-[11px] font-mono px-2.5 py-0.5 rounded-full ${
                              d.status === 'done'
                                ? 'bg-[var(--md-surface-container)] text-[var(--md-on-surface-variant)]'
                                : due.tone === 'overdue'
                                  ? 'bg-[var(--md-error-container)] text-[var(--md-on-error-container)] font-semibold'
                                  : due.tone === 'urgent'
                                    ? 'bg-[var(--md-warning-container)] text-[var(--md-on-warning-container)] font-semibold'
                                    : 'bg-[var(--md-surface-container)] text-[var(--md-on-surface)]'
                            }`}
                          >
                            {due.label}
                          </span>
                          <div className="text-[11px] font-mono text-[var(--md-on-surface-variant)] mt-1">
                            {formatDateTimeShort(d.dueAt)}
                          </div>
                        </div>

                        {d.isManual && (
                          <button
                            type="button"
                            onClick={() => removeDeadline({ sessionToken, id: d._id })}
                            className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] hover:bg-[var(--md-error-container)] hover:text-[var(--md-on-error-container)] transition-colors"
                            title="Delete custom deadline"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {showAdd && (
        <AddDeadlineModal
          modules={modules ?? []}
          onClose={() => setShowAdd(false)}
        />
      )}
    </div>
  )
}
