import { convexQuery } from '@convex-dev/react-query'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useMutation } from 'convex/react'
import {
  ArrowUpRight,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  Layers,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { api } from '@convex/_generated/api'
import { useSessionToken } from '~/components/AuthGate'
import { AddDeadlineModal, CreateModuleModal } from '~/components/Modals'
import {
  formatDateShort,
  formatDuration,
  formatRelativeDue,
} from '~/lib/format'

export const Route = createFileRoute('/c/')({
  component: OverviewPage,
})

function OverviewPage() {
  const sessionToken = useSessionToken()
  const { data: modules, isPending: modsLoading } = useQuery(
    convexQuery(api.modules.list, { sessionToken }),
  )
  const { data: lectures } = useQuery(
    convexQuery(api.lectures.list, { sessionToken, limit: 6 }),
  )
  const { data: deadlines } = useQuery(
    convexQuery(api.deadlines.list, { sessionToken }),
  )
  const { data: announcements } = useQuery(
    convexQuery(api.announcements.list, { sessionToken, limit: 5 }),
  )

  const markAnnRead = useMutation(api.announcements.markRead)
  const seedDemo = useMutation(api.seed.seedLeedsDemo)

  const [showAddDeadline, setShowAddDeadline] = useState(false)
  const [showAddModule, setShowAddModule] = useState(false)
  const [seeding, setSeeding] = useState(false)

  const openDeadlines = (deadlines ?? []).filter((d) => d.status !== 'done')
  const totalTranscripts = (modules ?? []).reduce(
    (acc, m) => acc + m.transcriptCount,
    0,
  )
  const totalMaterials = (modules ?? []).reduce(
    (acc, m) => acc + m.materialCount,
    0,
  )

  async function handleSeed() {
    setSeeding(true)
    try {
      await seedDemo({ sessionToken })
    } finally {
      setSeeding(false)
    }
  }

  return (
    <div className="space-y-7">
      {/* M3 Top Hero + Quick Search Pill */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] text-xs font-medium mb-3">
            <span>{(import.meta.env.VITE_UNIVERSITY_NAME as string | undefined) || 'University of Leeds'} · 2026/27</span>
          </div>
          <h1 className="font-display text-4xl sm:text-[44px] leading-[1.1] font-semibold text-[var(--md-on-surface)]">
            Today in Juniper
          </h1>
          <p className="text-sm text-[var(--md-on-surface-variant)] mt-1.5">
            Minerva deadlines, Panopto lecture transcripts, and slides synced in one workspace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/c/library"
            className="md-searchbar h-11 px-4 inline-flex items-center gap-2.5 text-sm text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container-highest)]"
          >
            <Search className="w-4 h-4" />
            <span>Search transcripts…</span>
          </Link>
          <button
            type="button"
            onClick={() => setShowAddModule(true)}
            className="md-btn-tonal h-11 px-4 text-sm inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Module</span>
          </button>
        </div>
      </div>

      {/* Empty State Banner */}
      {!modsLoading && (modules?.length ?? 0) === 0 && (
        <div className="j-surface-edge rounded-[28px] p-6 sm:p-8 bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider opacity-80">
              <Sparkles className="w-4 h-4" />
              <span>Fresh Workspace</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold">
              Sync your Leeds modules
            </h2>
            <p className="text-sm opacity-90 leading-relaxed">
              Run <code className="font-mono text-xs bg-black/10 px-1.5 py-0.5 rounded-md">npm run sync</code> to pull your real Minerva &amp; Panopto data, or seed demo modules to explore.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <Link to="/c/sync" className="md-btn-outlined px-5 py-2.5 text-sm border-[var(--md-on-primary-container)]/30 text-[var(--md-on-primary-container)]">
              Sync setup
            </Link>
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="md-btn-filled px-5 py-2.5 text-sm disabled:opacity-50"
            >
              {seeding ? 'Loading…' : 'Load demo data'}
            </button>
          </div>
        </div>
      )}

      {/* M3 Tonal KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <TonalMetric
          label="Active modules"
          value={modules?.length ?? 0}
          icon={BookOpen}
          bg="var(--md-primary-container)"
          fg="var(--md-on-primary-container)"
          accent="var(--md-primary)"
        />
        <TonalMetric
          label="Transcripts"
          value={totalTranscripts}
          icon={FileText}
          bg="var(--md-tertiary-container)"
          fg="var(--md-on-tertiary-container)"
          accent="var(--md-tertiary)"
        />
        <TonalMetric
          label="Slides & files"
          value={totalMaterials}
          icon={Layers}
          bg="var(--md-secondary-container)"
          fg="var(--md-on-secondary-container)"
          accent="var(--md-secondary)"
        />
        <TonalMetric
          label="Open deadlines"
          value={openDeadlines.length}
          icon={CalendarClock}
          urgent={openDeadlines.some((d) => d.dueAt < Date.now() + 3 * 86400000)}
          bg={
            openDeadlines.some((d) => d.dueAt < Date.now() + 3 * 86400000)
              ? 'var(--md-warning-container)'
              : 'var(--md-surface-container-high)'
          }
          fg={
            openDeadlines.some((d) => d.dueAt < Date.now() + 3 * 86400000)
              ? 'var(--md-on-warning-container)'
              : 'var(--md-on-surface)'
          }
          accent={
            openDeadlines.some((d) => d.dueAt < Date.now() + 3 * 86400000)
              ? 'var(--md-warning)'
              : 'var(--md-on-surface-variant)'
          }
        />
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 columns: Modules + Recent Lectures */}
        <div className="lg:col-span-8 space-y-7">
          {/* Modules */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-display text-2xl font-semibold text-[var(--md-on-surface)]">
                Your modules
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModule(true)}
                className="md-btn-text px-3 py-1.5 text-xs"
              >
                + Add module
              </button>
            </div>

            {modsLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-44 rounded-[24px] animate-pulse bg-[var(--md-surface-container)]"
                  />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(modules ?? []).map((mod) => {
                  const nextDue = mod.nextDeadline
                    ? formatRelativeDue(mod.nextDeadline.dueAt)
                    : null
                  return (
                    <Link
                      key={mod._id}
                      to="/c/modules/$moduleId"
                      params={{ moduleId: mod._id }}
                      className="md-card md-card-interactive p-5 flex flex-col justify-between gap-4 group"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-medium bg-[var(--md-surface-container-lowest)] text-[var(--md-on-surface)]"
                          >
                            <span
                              className="j-mod-dot w-2.5 h-2.5 rounded-full"
                              style={{ '--mod': mod.color } as CSSProperties}
                            />
                            {mod.code}
                          </span>
                          <span className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] group-hover:bg-[var(--md-secondary-container)] group-hover:text-[var(--md-on-secondary-container)] transition-colors">
                            <ArrowUpRight className="w-4 h-4" />
                          </span>
                        </div>

                        <h3 className="font-display text-[20px] leading-snug font-semibold mt-3 text-[var(--md-on-surface)]">
                          {mod.name}
                        </h3>
                        <p className="text-xs text-[var(--md-on-surface-variant)] mt-1">
                          {mod.instructor ? `${mod.instructor} · ` : ''}
                          {mod.term}
                        </p>
                      </div>

                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                          <span className="px-2.5 py-1 rounded-full bg-[var(--md-tertiary-container)]/70 text-[var(--md-on-tertiary-container)] font-mono text-[11px]">
                            {mod.transcriptCount} transcripts
                          </span>
                          <span className="px-2.5 py-1 rounded-full bg-[var(--md-surface-container-highest)] text-[var(--md-on-surface-variant)] font-mono text-[11px]">
                            {mod.materialCount} files
                          </span>
                        </div>

                        {mod.nextDeadline && nextDue && (
                          <div className="flex items-center justify-between gap-2 text-xs px-3.5 py-2.5 rounded-2xl bg-[var(--md-surface-container-lowest)]">
                            <span className="truncate font-medium text-[var(--md-on-surface)]">
                              {mod.nextDeadline.title}
                            </span>
                            <span
                              className={`font-mono text-[11px] px-2 py-0.5 rounded-full shrink-0 ${
                                nextDue.tone === 'overdue'
                                  ? 'bg-[var(--md-error-container)] text-[var(--md-on-error-container)] font-semibold'
                                  : nextDue.tone === 'urgent'
                                    ? 'bg-[var(--md-warning-container)] text-[var(--md-on-warning-container)] font-semibold'
                                    : 'bg-[var(--md-surface-container)] text-[var(--md-on-surface-variant)]'
                              }`}
                            >
                              {nextDue.label}
                            </span>
                          </div>
                        )}
                      </div>
                    </Link>
                  )
                })}
              </div>
            )}
          </section>

          {/* Recent Lectures */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-display text-2xl font-semibold text-[var(--md-on-surface)]">
                Recent lectures
              </h2>
              <Link to="/c/library" className="md-btn-text px-3 py-1.5 text-xs">
                Browse all →
              </Link>
            </div>

            <div className="md-card p-2 space-y-1">
              {(lectures ?? []).length === 0 ? (
                <div className="p-8 text-center text-sm text-[var(--md-on-surface-variant)]">
                  No lecture transcripts captured yet.
                </div>
              ) : (
                (lectures ?? []).map((lec) => (
                  <Link
                    key={lec._id}
                    to="/c/lectures/$lectureId"
                    params={{ lectureId: lec._id }}
                    className="flex items-start justify-between gap-4 p-4 rounded-[18px] hover:bg-[var(--md-surface-container-lowest)] transition-colors group"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-mono font-medium px-2.5 py-0.5 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)]">
                          <span
                            className="j-mod-dot w-1.5 h-1.5 rounded-full"
                            style={{ '--mod': lec.moduleColor } as CSSProperties}
                          />
                          {lec.moduleCode}
                        </span>
                        <span className="font-mono text-[var(--md-on-surface-variant)]">
                          {formatDateShort(lec.lectureDate)}
                        </span>
                        {lec.durationSeconds && (
                          <span className="inline-flex items-center gap-1 font-mono text-[var(--md-on-surface-variant)]">
                            <Clock className="w-3 h-3" />
                            {formatDuration(lec.durationSeconds)}
                          </span>
                        )}
                      </div>
                      <h3 className="font-medium text-[15px] text-[var(--md-on-surface)] group-hover:text-[var(--md-primary)] mt-1.5 leading-snug">
                        {lec.title}
                      </h3>
                    </div>

                    <div className="shrink-0">
                      {lec.hasTranscript ? (
                        <span className="inline-flex items-center text-[11px] font-mono font-medium bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)] px-2.5 py-1 rounded-full">
                          {lec.wordCount.toLocaleString()} words
                        </span>
                      ) : (
                        <span className="text-[11px] font-mono text-[var(--md-on-surface-variant)]">
                          No captions
                        </span>
                      )}
                    </div>
                  </Link>
                ))
              )}
            </div>
          </section>
        </div>

        {/* Right 4 columns: Deadlines + Minerva Notices */}
        <div className="lg:col-span-4 space-y-6">
          {/* Up Next */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-display text-2xl font-semibold text-[var(--md-on-surface)]">
                Up next
              </h2>
              <Link to="/c/planner" className="md-btn-text px-3 py-1.5 text-xs">
                Planner →
              </Link>
            </div>

            <div className="md-card p-2 space-y-1">
              {openDeadlines.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--md-on-surface-variant)]">
                  No open deadlines. All caught up.
                </div>
              ) : (
                openDeadlines.slice(0, 6).map((d) => {
                  const due = formatRelativeDue(d.dueAt)
                  return (
                    <div
                      key={d._id}
                      className="p-3.5 rounded-[18px] bg-[var(--md-surface-container-lowest)]/75 hover:bg-[var(--md-surface-container-lowest)] flex items-start gap-3 transition-colors"
                    >
                      <span
                        className="j-mod-dot mt-1.5 w-2 h-2 rounded-full shrink-0"
                        style={{ '--mod': d.moduleColor } as CSSProperties}
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono font-medium text-[var(--md-on-surface-variant)]">
                            {d.moduleCode ?? 'GENERAL'}
                            {d.isManual ? ' · Manual' : ''}
                          </span>
                          <span
                            className={`text-[10.5px] font-mono px-2 py-0.5 rounded-full ${
                              due.tone === 'overdue'
                                ? 'bg-[var(--md-error-container)] text-[var(--md-on-error-container)] font-semibold'
                                : due.tone === 'urgent'
                                  ? 'bg-[var(--md-warning-container)] text-[var(--md-on-warning-container)] font-semibold'
                                  : 'bg-[var(--md-surface-container)] text-[var(--md-on-surface-variant)]'
                            }`}
                          >
                            {due.label}
                          </span>
                        </div>
                        <div className="text-[13.5px] font-medium text-[var(--md-on-surface)] mt-1 leading-snug">
                          {d.title}
                        </div>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </section>

          {/* Minerva Announcements */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-display text-2xl font-semibold text-[var(--md-on-surface)]">
                Minerva notices
              </h2>
              <Bell className="w-4 h-4 text-[var(--md-on-surface-variant)]" />
            </div>

            <div className="md-card p-2 space-y-1.5">
              {(announcements ?? []).length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--md-on-surface-variant)]">
                  No announcements synced yet.
                </div>
              ) : (
                (announcements ?? []).map((a) => (
                  <div
                    key={a._id}
                    className="p-4 rounded-[18px] bg-[var(--md-surface-container-lowest)]/80 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--md-on-surface-variant)]">
                        {!a.isRead && (
                          <span className="w-2 h-2 rounded-full bg-[var(--md-primary)]" />
                        )}
                        <span className="font-medium">{a.moduleCode ?? 'MINERVA'}</span>
                        <span>·</span>
                        <span>{formatDateShort(a.postedAt)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          markAnnRead({
                            sessionToken,
                            id: a._id,
                            isRead: !a.isRead,
                          })
                        }
                        className="text-[11px] font-medium text-[var(--md-primary)] hover:underline inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{a.isRead ? 'Read' : 'Done'}</span>
                      </button>
                    </div>
                    <div className="text-[13.5px] font-semibold text-[var(--md-on-surface)]">
                      {a.title}
                    </div>
                    <p className="text-xs text-[var(--md-on-surface-variant)] leading-relaxed line-clamp-3">
                      {a.body}
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>

      {showAddModule && (
        <CreateModuleModal onClose={() => setShowAddModule(false)} />
      )}
      {showAddDeadline && (
        <AddDeadlineModal
          modules={modules ?? []}
          onClose={() => setShowAddDeadline(false)}
        />
      )}
    </div>
  )
}

function TonalMetric({
  label,
  value,
  icon: Icon,
  bg,
  fg,
  accent,
  urgent = false,
}: {
  label: string
  value: number
  icon: typeof BookOpen
  bg: string
  fg: string
  accent: string
  urgent?: boolean
}) {
  return (
    <div
      data-urgent={urgent ? 'true' : undefined}
      className="j-kpi rounded-[24px] p-5 flex items-center justify-between transition-transform hover:-translate-y-0.5"
      style={
        {
          '--kpi-bg': bg,
          '--kpi-fg': fg,
          '--kpi': accent,
        } as CSSProperties
      }
    >
      <div>
        <div className="text-xs font-medium opacity-80 dark:text-[var(--md-on-surface-variant)] dark:opacity-100">
          {label}
        </div>
        <div className="j-kpi-value font-display text-3xl sm:text-[34px] font-semibold leading-none mt-2">
          {value}
        </div>
      </div>
      <div
        className="j-kpi-icon w-11 h-11 rounded-2xl flex items-center justify-center"
        style={{ backgroundColor: 'color-mix(in srgb, currentColor 10%, transparent)' }}
      >
        <Icon className="w-5 h-5" />
      </div>
    </div>
  )
}
