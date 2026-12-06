import { convexQuery } from '@convex-dev/react-query'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useAction, useMutation } from 'convex/react'
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Lightbulb,
  Loader2,
  Mic,
  Save,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react'
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { api } from '@convex/_generated/api'
import type { Id } from '@convex/_generated/dataModel'
import { AskJuniperPanel } from '~/components/AskJuniperPanel'
import { useSessionToken } from '~/components/AuthGate'
import { UploadMaterialModal } from '~/components/Modals'
import { VivaCoachModal } from '~/components/VivaCoachModal'
import {
  formatBytes,
  formatDateShort,
  formatDuration,
  formatTimestamp,
} from '~/lib/format'
import { parseTranscript } from '~/lib/parsers'

export const Route = createFileRoute('/c/lectures/$lectureId')({
  component: LectureReaderPage,
})

function highlightMatch(text: string, query: string): ReactNode {
  const trimmed = query.trim()
  if (!trimmed) return text
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'))
  return parts.map((part, idx) =>
    part.toLowerCase() === trimmed.toLowerCase() ? (
      <mark key={idx} className="transcript-hit">
        {part}
      </mark>
    ) : (
      part
    ),
  )
}

function LectureReaderPage() {
  const { lectureId } = Route.useParams()
  const typedId = lectureId as Id<'lectures'>
  const sessionToken = useSessionToken()

  const { data: lecture, isPending } = useQuery(
    convexQuery(api.lectures.get, { sessionToken, id: typedId }),
  )

  const updateNotes = useMutation(api.lectures.updateNotes)
  const updateTranscript = useMutation(api.lectures.updateTranscript)
  const enrichLecture = useAction(api.openai.enrichLecture)

  const [findQuery, setFindQuery] = useState('')
  const [viewMode, setViewMode] = useState<'timestamped' | 'prose'>('timestamped')
  const [notesDraft, setNotesDraft] = useState('')
  const [notesSynced, setNotesSynced] = useState(true)
  const [savingNotes, setSavingNotes] = useState(false)
  const [copiedMd, setCopiedMd] = useState(false)
  const [showUpload, setShowUpload] = useState(false)
  const [showViva, setShowViva] = useState(false)
  const [enriching, setEnriching] = useState(false)
  const [enrichError, setEnrichError] = useState<string | null>(null)

  useEffect(() => {
    if (lecture) {
      setNotesDraft(lecture.notes ?? '')
      setNotesSynced(true)
    }
  }, [lecture?._id, lecture?.notes])

  const filteredSegments = useMemo(() => {
    if (!lecture) return []
    const q = findQuery.trim().toLowerCase()
    if (!q) return lecture.transcriptSegments
    return lecture.transcriptSegments.filter(
      (seg) =>
        seg.text.toLowerCase().includes(q) ||
        seg.speaker?.toLowerCase().includes(q),
    )
  }, [lecture, findQuery])

  async function handleSaveNotes() {
    setSavingNotes(true)
    try {
      await updateNotes({ sessionToken, id: typedId, notes: notesDraft })
      setNotesSynced(true)
    } finally {
      setSavingNotes(false)
    }
  }

  async function handleReplaceTranscriptFile(file: File | null) {
    if (!file) return
    const raw = await file.text()
    const parsed = parseTranscript(raw, file.name)
    await updateTranscript({
      sessionToken,
      id: typedId,
      transcriptText: parsed.plainText,
      transcriptSegments: parsed.segments,
      transcriptFormat: parsed.format,
    })
  }

  async function handleCopyMarkdown() {
    if (!lecture) return
    const lines = [
      `# ${lecture.module?.code ?? 'MODULE'} — ${lecture.title}`,
      `Date: ${formatDateShort(lecture.lectureDate)}`,
      lecture.panoptoUrl ? `Panopto: ${lecture.panoptoUrl}` : '',
      '',
      lecture.summary ? `## Summary\n${lecture.summary}\n` : '',
      notesDraft.trim() ? `## Study Notes\n${notesDraft.trim()}\n` : '',
      '## Transcript',
      ...(lecture.transcriptSegments.length > 0
        ? lecture.transcriptSegments.map(
            (s) =>
              `[${formatTimestamp(s.startSeconds)}]${s.speaker ? ` ${s.speaker}:` : ''} ${s.text}`,
          )
        : [lecture.transcriptText]),
    ].filter(Boolean)
    await navigator.clipboard.writeText(lines.join('\n'))
    setCopiedMd(true)
    setTimeout(() => setCopiedMd(false), 2000)
  }

  if (isPending) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 bg-[var(--md-surface-container)] rounded-full animate-pulse" />
        <div className="h-96 rounded-[28px] animate-pulse bg-[var(--md-surface-container)]" />
      </div>
    )
  }

  if (!lecture) {
    return (
      <div className="md-card p-10 text-center space-y-3">
        <h1 className="font-display text-2xl font-semibold">Lecture not found</h1>
        <Link to="/c" className="md-btn-text px-4 py-2 text-sm inline-flex">
          ← Back to Home
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Breadcrumb + Action Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {lecture.module ? (
          <Link
            to="/c/modules/$moduleId"
            params={{ moduleId: lecture.module._id }}
            className="md-btn-text px-3 py-1.5 -ml-3 text-xs inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>
              {lecture.module.code} — {lecture.module.name}
            </span>
          </Link>
        ) : (
          <Link
            to="/c"
            className="md-btn-text px-3 py-1.5 -ml-3 text-xs inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Home</span>
          </Link>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={enriching || !lecture.transcriptText.trim()}
            onClick={async () => {
              setEnriching(true)
              setEnrichError(null)
              try {
                await enrichLecture({ sessionToken, lectureId: typedId })
              } catch (err) {
                setEnrichError(err instanceof Error ? err.message : String(err))
              } finally {
                setEnriching(false)
              }
            }}
            className="md-btn-tonal px-3.5 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-40"
            title="Generate summary, topics, and timestamped exam hints via OpenAI Responses API"
          >
            {enriching ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{enriching ? 'Analyzing…' : lecture.aiEnrichedAt ? 'Re-analyze AI' : 'AI Enrich'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowViva(true)}
            className="md-btn-filled px-4 py-2 text-xs inline-flex items-center gap-1.5"
            title="Practice a spoken viva grounded in this lecture via OpenAI Realtime API"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Practice Viva</span>
          </button>
          <label className="md-btn-tonal px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">
            <FileText className="w-3.5 h-3.5" />
            <span>Import .vtt / .srt</span>
            <input
              type="file"
              accept=".vtt,.srt,.txt"
              className="hidden"
              onChange={(e) =>
                handleReplaceTranscriptFile(e.target.files?.[0] ?? null)
              }
            />
          </label>
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="md-btn-tonal px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
          >
            {copiedMd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedMd ? 'Copied Markdown' : 'Copy for AI agent'}</span>
          </button>
          {lecture.panoptoUrl && (
            <a
              href={lecture.panoptoUrl}
              target="_blank"
              rel="noreferrer"
              className="md-btn-outlined px-4 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <span>Panopto</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Lecture Header */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[var(--md-on-surface-variant)]">
          {lecture.module && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] font-semibold">
              <span
                className="j-mod-dot w-2 h-2 rounded-full"
                style={{ '--mod': lecture.module.color } as CSSProperties}
              />
              {lecture.module.code}
            </span>
          )}
          {lecture.weekNumber && (
            <span className="px-2.5 py-1 rounded-full bg-[var(--md-surface-container-high)]">
              Week {lecture.weekNumber}
            </span>
          )}
          <span>{formatDateShort(lecture.lectureDate)}</span>
          {lecture.durationSeconds && (
            <span className="inline-flex items-center gap-1">
              · <Clock className="w-3.5 h-3.5" /> {formatDuration(lecture.durationSeconds)}
            </span>
          )}
        </div>

        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--md-on-surface)] leading-tight">
          {lecture.title}
        </h1>

        {lecture.summary && (
          <p className="text-sm text-[var(--md-on-surface-variant)] leading-relaxed max-w-3xl">
            {lecture.summary}
          </p>
        )}

        {lecture.topics.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {lecture.topics.map((t) => (
              <span
                key={t}
                className="text-xs px-3 py-1 rounded-full bg-[var(--md-primary-container)]/70 text-[var(--md-on-primary-container)] font-medium"
              >
                {t}
              </span>
            ))}
          </div>
        )}

        {enrichError && (
          <div className="p-3.5 rounded-2xl bg-[var(--md-error-container)] text-[var(--md-on-error-container)] text-xs font-mono">
            {enrichError}
          </div>
        )}

        {lecture.examHints && lecture.examHints.length > 0 && (
          <div className="md-card p-4 sm:p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--md-on-surface)]">
              <Lightbulb className="w-4 h-4 text-[var(--md-warning)]" />
              <span>AI-Extracted Exam &amp; Coursework Hints</span>
              <span className="font-mono text-[10.5px] px-2 py-0.5 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface-variant)]">
                Responses API
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {lecture.examHints.map((h, i) => (
                <div
                  key={i}
                  className="p-3 rounded-2xl bg-[var(--md-surface-container-lowest)] flex items-start gap-2.5 text-xs"
                >
                  {typeof h.timestampSeconds === 'number' && (
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)] shrink-0">
                      {formatTimestamp(h.timestampSeconds)}
                    </span>
                  )}
                  <div className="space-y-0.5">
                    <span className="uppercase font-mono text-[10px] text-[var(--md-primary)] font-semibold">
                      {h.category}
                    </span>
                    <p className="text-[var(--md-on-surface)] leading-relaxed">{h.hint}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Transcript Surface */}
        <div className="lg:col-span-8 md-card-elevated overflow-hidden">
          <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--md-surface-container-low)]">
            <div className="md-searchbar relative flex-1 flex items-center h-11 px-4 gap-2.5">
              <Search className="w-4 h-4 text-[var(--md-on-surface-variant)] shrink-0" />
              <input
                value={findQuery}
                onChange={(e) => setFindQuery(e.target.value)}
                placeholder="Search inside this transcript…"
                className="w-full bg-transparent text-sm text-[var(--md-on-surface)] focus:outline-none placeholder:text-[var(--md-on-surface-variant)]"
              />
            </div>

            <div className="md-segmented shrink-0">
              <button
                type="button"
                data-active={viewMode === 'timestamped'}
                onClick={() => setViewMode('timestamped')}
              >
                {viewMode === 'timestamped' && <Check className="w-3.5 h-3.5" />}
                <span>Timestamped</span>
              </button>
              <button
                type="button"
                data-active={viewMode === 'prose'}
                onClick={() => setViewMode('prose')}
              >
                {viewMode === 'prose' && <Check className="w-3.5 h-3.5" />}
                <span>Prose</span>
              </button>
            </div>
          </div>

          <div className="p-5 sm:p-7">
            {lecture.transcriptSegments.length === 0 &&
            !lecture.transcriptText.trim() ? (
              <div className="py-12 text-center space-y-2">
                <p className="text-sm text-[var(--md-on-surface-variant)]">
                  No transcript uploaded for this lecture yet.
                </p>
              </div>
            ) : viewMode === 'timestamped' &&
              lecture.transcriptSegments.length > 0 ? (
              <div className="space-y-4">
                {filteredSegments.length === 0 ? (
                  <p className="text-sm text-[var(--md-on-surface-variant)] py-6 text-center">
                    No transcript cues matched &ldquo;{findQuery}&rdquo;.
                  </p>
                ) : (
                  filteredSegments.map((seg, i) => (
                    <div
                      key={`${seg.startSeconds}-${i}`}
                      className="grid grid-cols-[72px_1fr] gap-3.5 items-baseline"
                    >
                      <span className="font-mono text-xs font-medium bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)] px-2.5 py-1 rounded-full text-center select-none">
                        {formatTimestamp(seg.startSeconds)}
                      </span>
                      <div className="text-[14.5px] leading-relaxed text-[var(--md-on-surface)]">
                        {seg.speaker && (
                          <span className="text-xs font-semibold text-[var(--md-primary)] mr-2">
                            {seg.speaker}:
                          </span>
                        )}
                        <span>{highlightMatch(seg.text, findQuery)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="text-[15px] leading-[1.85] text-[var(--md-on-surface)] whitespace-pre-line">
                {highlightMatch(lecture.transcriptText, findQuery)}
              </div>
            )}
          </div>
        </div>

        {/* Right Side Sheet: Ask Juniper + Notes + Linked Slides */}
        <div className="lg:col-span-4 space-y-5">
          <AskJuniperPanel
            lectureId={lecture._id}
            moduleId={lecture.moduleId}
            compact
            suggestedPrompts={[
              'Summarise the core formulas from this lecture',
              'What coursework traps did the lecturer warn about?',
            ]}
          />
          <div className="md-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold">Study notes</h2>
              <button
                type="button"
                onClick={handleSaveNotes}
                disabled={notesSynced || savingNotes}
                className="md-btn-filled px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingNotes ? 'Saving…' : notesSynced ? 'Saved' : 'Save'}</span>
              </button>
            </div>
            <textarea
              rows={9}
              value={notesDraft}
              onChange={(e) => {
                setNotesDraft(e.target.value)
                setNotesSynced(false)
              }}
              placeholder="Exam hints, formulas, timestamps, or coursework ideas…"
              className="md-input w-full p-3.5 text-sm leading-relaxed"
            />
          </div>

          <div className="md-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold">Slides &amp; files</h2>
              <button
                type="button"
                onClick={() => setShowUpload(true)}
                className="md-btn-text px-3 py-1 text-xs inline-flex items-center gap-1"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Attach</span>
              </button>
            </div>

            {lecture.materials.length === 0 ? (
              <p className="text-xs text-[var(--md-on-surface-variant)]">
                No slides linked directly to this lecture yet.
              </p>
            ) : (
              <div className="space-y-2">
                {lecture.materials.map((m) => (
                  <div
                    key={m._id}
                    className="p-3.5 rounded-[16px] bg-[var(--md-surface-container-lowest)] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--md-on-surface)] truncate">
                        {m.title}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--md-on-surface-variant)] truncate">
                        {m.fileName} · {formatBytes(m.fileSizeBytes)}
                      </div>
                    </div>
                    {m.fileUrl ? (
                      <a
                        href={m.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="w-9 h-9 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] flex items-center justify-center shrink-0"
                        title="Download"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                    ) : m.sourceUrl ? (
                      <a
                        href={m.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="w-9 h-9 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] flex items-center justify-center shrink-0"
                        title="Open in Minerva"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {showUpload && (
        <UploadMaterialModal
          moduleId={lecture.moduleId}
          lectureId={lecture._id}
          onClose={() => setShowUpload(false)}
        />
      )}
      {showViva && (
        <VivaCoachModal
          lectureId={lecture._id}
          moduleId={lecture.moduleId}
          heading={`${lecture.module?.code ?? 'MODULE'} — ${lecture.title}`}
          onClose={() => setShowViva(false)}
        />
      )}
    </div>
  )
}
