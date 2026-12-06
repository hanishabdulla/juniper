import { convexQuery } from '@convex-dev/react-query'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useMutation } from 'convex/react'
import {
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  Layers,
  Mic,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { api } from '@convex/_generated/api'
import type { Id } from '@convex/_generated/dataModel'
import { useSessionToken } from '~/components/AuthGate'
import {
  AddDeadlineModal,
  AddLectureModal,
  UploadMaterialModal,
} from '~/components/Modals'
import { VivaCoachModal } from '~/components/VivaCoachModal'
import {
  formatBytes,
  formatDateShort,
  formatDuration,
  formatRelativeDue,
} from '~/lib/format'

export const Route = createFileRoute('/c/modules/$moduleId')({
  component: ModuleDetailPage,
})

function ModuleDetailPage() {
  const { moduleId } = Route.useParams()
  const typedId = moduleId as Id<'modules'>
  const sessionToken = useSessionToken()

  const { data: mod, isPending } = useQuery(
    convexQuery(api.modules.get, { sessionToken, id: typedId }),
  )
  const { data: allModules } = useQuery(
    convexQuery(api.modules.list, { sessionToken }),
  )
  const { data: contextMarkdown } = useQuery(
    convexQuery(api.modules.exportContext, { sessionToken, id: typedId }),
  )

  const removeMaterial = useMutation(api.materials.remove)
  const markAnnRead = useMutation(api.announcements.markRead)

  const [tab, setTab] = useState<
    'lectures' | 'materials' | 'grades' | 'deadlines' | 'notices'
  >('lectures')
  const [showAddLecture, setShowAddLecture] = useState(false)
  const [showUpload, setShowUpload] = useState(false)
  const [showAddDeadline, setShowAddDeadline] = useState(false)
  const [showViva, setShowViva] = useState(false)
  const [copied, setCopied] = useState(false)

  async function handleCopyContext() {
    if (!contextMarkdown) return
    await navigator.clipboard.writeText(contextMarkdown)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (isPending) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-48 bg-[var(--md-surface-container)] rounded-full animate-pulse" />
        <div className="h-48 rounded-[28px] animate-pulse bg-[var(--md-surface-container)]" />
      </div>
    )
  }

  if (!mod) {
    return (
      <div className="md-card p-10 text-center space-y-3">
        <h1 className="font-display text-2xl font-semibold">Module not found</h1>
        <Link to="/c" className="md-btn-text px-4 py-2 text-sm inline-flex">
          ← Back to Home
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/c"
          className="md-btn-text px-3 py-1.5 -ml-3 text-xs inline-flex items-center gap-1.5 mb-3"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Home</span>
        </Link>

        {/* M3 Expressive Module Header Banner */}
        <div className="j-surface-edge rounded-[28px] p-6 sm:p-7 bg-[var(--md-surface-container-low)] space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
            <div className="space-y-2.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--md-surface-container-lowest)] font-semibold text-[var(--md-on-surface)]">
                  <span
                    className="j-mod-dot w-2.5 h-2.5 rounded-full"
                    style={{ '--mod': mod.color } as CSSProperties}
                  />
                  {mod.code}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] font-sans font-medium">
                  {mod.term}
                </span>
                {mod.credits && (
                  <span className="text-[var(--md-on-surface-variant)]">
                    {mod.credits} credits
                  </span>
                )}
              </div>

              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--md-on-surface)] leading-tight">
                {mod.name}
              </h1>

              {mod.instructor && (
                <div className="text-sm text-[var(--md-on-surface-variant)]">
                  Module leader: {mod.instructor}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {mod.minervaUrl && (
                  <a
                    href={mod.minervaUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="md-btn-outlined px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5"
                  >
                    <span>Open in Minerva</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {mod.panoptoFolderUrl && (
                  <a
                    href={mod.panoptoFolderUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="md-btn-outlined px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5"
                  >
                    <span>Panopto folder</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowViva(true)}
                className="md-btn-filled px-4 py-2.5 text-xs inline-flex items-center gap-1.5"
                title="Practice a spoken viva across this module via OpenAI Realtime API"
              >
                <Mic className="w-4 h-4" />
                <span>Practice Viva</span>
              </button>
              <button
                type="button"
                onClick={handleCopyContext}
                className="md-btn-tonal px-4 py-2.5 text-xs inline-flex items-center gap-1.5"
                title="Copy all lectures, transcripts, slides & deadlines as Markdown for AI agents"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied context' : 'Copy agent context'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowUpload(true)}
                className="md-btn-tonal px-4 py-2.5 text-xs inline-flex items-center gap-1.5"
              >
                <Upload className="w-4 h-4" />
                <span>Upload</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAddLecture(true)}
                className="md-btn-tonal px-4 py-2.5 text-xs inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Add lecture</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* M3 Filter-Chip Tab Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'lectures', label: `Lectures (${mod.lectures.length})`, icon: FileText },
          { id: 'materials', label: `Slides & files (${mod.materials.length})`, icon: Layers },
          {
            id: 'grades',
            label: `Grades (${mod.grades.filter((g) => !g.isCalculated && g.status === 'graded').length})`,
            icon: GraduationCap,
          },
          { id: 'deadlines', label: `Deadlines (${mod.deadlines.length})`, icon: CalendarClock },
          { id: 'notices', label: `Announcements (${mod.announcements.length})`, icon: CheckCircle2 },
        ].map((t) => {
          const Icon = t.icon
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`h-10 px-4 rounded-full text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] font-semibold'
                  : 'bg-[var(--md-surface-container-low)] text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container)]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          )
        })}
      </div>

      {/* Tab Content */}
      {tab === 'lectures' && (
        <div className="md-card p-2.5 space-y-1.5">
          {mod.lectures.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-[var(--md-on-surface-variant)]">
                No lectures in {mod.code} yet.
              </p>
              <button
                type="button"
                onClick={() => setShowAddLecture(true)}
                className="md-btn-filled px-5 py-2.5 text-xs"
              >
                Add lecture &amp; transcript
              </button>
            </div>
          ) : (
            mod.lectures.map((lec) => {
              const wordCount = lec.transcriptText.trim()
                ? lec.transcriptText.trim().split(/\s+/).length
                : 0
              return (
                <Link
                  key={lec._id}
                  to="/c/lectures/$lectureId"
                  params={{ lectureId: lec._id }}
                  className="block p-4 sm:p-5 rounded-[18px] bg-[var(--md-surface-container-lowest)]/75 hover:bg-[var(--md-surface-container-lowest)] transition-colors group"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[var(--md-on-surface-variant)]">
                        {lec.weekNumber && (
                          <span className="px-2.5 py-0.5 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] font-medium">
                            Week {lec.weekNumber}
                          </span>
                        )}
                        <span>{formatDateShort(lec.lectureDate)}</span>
                        {lec.durationSeconds && (
                          <span>· {formatDuration(lec.durationSeconds)}</span>
                        )}
                      </div>
                      <h3 className="text-[15px] font-semibold text-[var(--md-on-surface)] group-hover:text-[var(--md-primary)]">
                        {lec.title}
                      </h3>
                      {lec.summary && (
                        <p className="text-xs text-[var(--md-on-surface-variant)] leading-relaxed max-w-3xl">
                          {lec.summary}
                        </p>
                      )}
                    </div>

                    <div className="shrink-0">
                      <span
                        className={`text-[11px] font-mono font-medium px-3 py-1 rounded-full ${
                          wordCount > 0
                            ? 'bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)]'
                            : 'bg-[var(--md-surface-container-high)] text-[var(--md-on-surface-variant)]'
                        }`}
                      >
                        {wordCount > 0
                          ? `${wordCount.toLocaleString()} words · ${lec.transcriptSegments.length} cues`
                          : 'No captions'}
                      </span>
                    </div>
                  </div>
                </Link>
              )
            })
          )}
        </div>
      )}

      {tab === 'materials' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowUpload(true)}
              className="md-btn-tonal px-4 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload slides / PDF</span>
            </button>
          </div>
          <div className="md-card p-2.5 space-y-1.5">
            {mod.materials.length === 0 ? (
              <div className="p-10 text-center text-sm text-[var(--md-on-surface-variant)]">
                No slides or course materials uploaded yet.
              </div>
            ) : (
              mod.materials.map((m) => (
                <div
                  key={m._id}
                  className="p-4 rounded-[18px] bg-[var(--md-surface-container-lowest)]/80 hover:bg-[var(--md-surface-container-lowest)] flex items-center justify-between gap-4 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="uppercase font-mono text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)]">
                        {m.kind}
                      </span>
                      {m.weekNumber && (
                        <span className="font-mono text-[var(--md-on-surface-variant)]">
                          Week {m.weekNumber}
                        </span>
                      )}
                      <span className="font-mono text-[var(--md-on-surface-variant)]">
                        {formatBytes(m.fileSizeBytes)}
                      </span>
                    </div>
                    <div className="font-semibold text-sm text-[var(--md-on-surface)] mt-1 truncate">
                      {m.title}
                    </div>
                    <div className="text-xs font-mono text-[var(--md-on-surface-variant)] truncate">
                      {m.fileName}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {m.fileUrl ? (
                      <a
                        href={m.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="md-btn-tonal px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Open</span>
                      </a>
                    ) : m.sourceUrl ? (
                      <a
                        href={m.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="md-btn-outlined px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Minerva</span>
                      </a>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => removeMaterial({ sessionToken, id: m._id })}
                      className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] hover:bg-[var(--md-error-container)] hover:text-[var(--md-on-error-container)] transition-colors"
                      title="Delete material"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'grades' && (
        <div className="md-card p-2.5 space-y-1.5">
          {mod.grades.filter((g) => !g.isCalculated).length === 0 ? (
            <div className="p-10 text-center text-sm text-[var(--md-on-surface-variant)]">
              No gradebook items synced for {mod.code} yet.
            </div>
          ) : (
            mod.grades
              .filter((g) => !g.isCalculated)
              .map((g) => (
                <div
                  key={g._id}
                  className="p-4 rounded-[18px] bg-[var(--md-surface-container-lowest)]/90 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      {g.category && (
                        <span className="px-2.5 py-0.5 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface-variant)] text-[11px]">
                          {g.category}
                        </span>
                      )}
                      <span className="uppercase font-mono text-[10.5px] text-[var(--md-on-surface-variant)]">
                        {g.status}
                      </span>
                    </div>
                    <div className="font-semibold text-sm text-[var(--md-on-surface)] mt-1">
                      {g.title}
                    </div>
                    {g.feedback && (
                      <p className="text-xs text-[var(--md-on-surface-variant)] mt-1">
                        {g.feedback}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {g.displayGrade && (
                      <span className="font-mono text-sm font-semibold text-[var(--md-on-surface)]">
                        {g.displayGrade}
                      </span>
                    )}
                    {g.percentage !== undefined && (
                      <span
                        className={`font-mono text-xs px-3 py-1 rounded-full font-semibold ${
                          g.percentage >= 70
                            ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                            : g.percentage >= 60
                              ? 'bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)]'
                              : g.percentage >= 50
                                ? 'bg-[var(--md-warning-container)] text-[var(--md-on-warning-container)]'
                                : 'bg-[var(--md-error-container)] text-[var(--md-on-error-container)]'
                        }`}
                      >
                        {g.percentage.toFixed(1)}%
                      </span>
                    )}
                  </div>
                </div>
              ))
          )}
        </div>
      )}

      {tab === 'deadlines' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowAddDeadline(true)}
              className="md-btn-tonal px-4 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add deadline</span>
            </button>
          </div>
          <div className="md-card p-2.5 space-y-1.5">
            {mod.deadlines.length === 0 ? (
              <div className="p-10 text-center text-sm text-[var(--md-on-surface-variant)]">
                No deadlines recorded for {mod.code}.
              </div>
            ) : (
              mod.deadlines.map((d) => {
                const due = formatRelativeDue(d.dueAt)
                return (
                  <div
                    key={d._id}
                    className="p-4 rounded-[18px] bg-[var(--md-surface-container-lowest)]/80 flex items-start justify-between gap-4"
                  >
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 text-[var(--md-on-surface-variant)] shrink-0">
                        {d.status === 'done' ? (
                          <CheckCircle2 className="w-5 h-5 text-[var(--md-primary)]" />
                        ) : d.autoState === 'past_due' ? (
                          <Clock className="w-5 h-5 text-[var(--md-warning)]" />
                        ) : (
                          <CalendarClock className="w-5 h-5" />
                        )}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <div
                            className={`text-sm font-semibold ${
                              d.status === 'done'
                                ? 'line-through text-[var(--md-on-surface-variant)]'
                                : 'text-[var(--md-on-surface)]'
                            }`}
                          >
                            {d.title}
                          </div>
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
                          {d.isManual && (
                            <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface-variant)]">
                              Custom
                            </span>
                          )}
                        </div>
                        {d.description && (
                          <p className="text-xs text-[var(--md-on-surface-variant)] mt-1">
                            {d.description}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className={`text-[11px] font-mono px-2.5 py-1 rounded-full ${
                          due.tone === 'overdue'
                            ? 'bg-[var(--md-error-container)] text-[var(--md-on-error-container)] font-semibold'
                            : due.tone === 'urgent'
                              ? 'bg-[var(--md-warning-container)] text-[var(--md-on-warning-container)] font-semibold'
                              : 'bg-[var(--md-surface-container)] text-[var(--md-on-surface-variant)]'
                        }`}
                      >
                        {due.label}
                      </span>
                      {d.weightPercent && (
                        <div className="text-[11px] font-mono text-[var(--md-on-surface-variant)] mt-1">
                          {d.weightPercent}%
                        </div>
                      )}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}

      {tab === 'notices' && (
        <div className="md-card p-2.5 space-y-2">
          {mod.announcements.length === 0 ? (
            <div className="p-10 text-center text-sm text-[var(--md-on-surface-variant)]">
              No Minerva announcements synced for {mod.code}.
            </div>
          ) : (
            mod.announcements.map((a) => (
              <div
                key={a._id}
                className="p-5 rounded-[18px] bg-[var(--md-surface-container-lowest)] space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono text-[var(--md-on-surface-variant)]">
                    {formatDateShort(a.postedAt)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      markAnnRead({
                        sessionToken,
                        id: a._id,
                        isRead: !a.isRead,
                      })
                    }
                    className="md-btn-text px-3 py-1 text-xs"
                  >
                    {a.isRead ? 'Mark unread' : 'Mark read'}
                  </button>
                </div>
                <h3 className="font-semibold text-[15px] text-[var(--md-on-surface)]">
                  {a.title}
                </h3>
                <p className="text-xs text-[var(--md-on-surface-variant)] leading-relaxed whitespace-pre-line">
                  {a.body}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {showAddLecture && (
        <AddLectureModal
          moduleId={typedId}
          onClose={() => setShowAddLecture(false)}
        />
      )}
      {showUpload && (
        <UploadMaterialModal
          moduleId={typedId}
          onClose={() => setShowUpload(false)}
        />
      )}
      {showAddDeadline && (
        <AddDeadlineModal
          modules={allModules ?? []}
          defaultModuleId={typedId}
          onClose={() => setShowAddDeadline(false)}
        />
      )}
      {showViva && (
        <VivaCoachModal
          moduleId={typedId}
          heading={`${mod.code} — ${mod.name}`}
          onClose={() => setShowViva(false)}
        />
      )}
    </div>
  )
}
