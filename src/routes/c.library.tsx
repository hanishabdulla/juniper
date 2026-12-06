import { convexQuery } from '@convex-dev/react-query'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useAction } from 'convex/react'
import {
  Check,
  Clock,
  Database,
  Download,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  Search,
} from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { api } from '@convex/_generated/api'
import type { Id } from '@convex/_generated/dataModel'
import { AskJuniperPanel } from '~/components/AskJuniperPanel'
import { useSessionToken } from '~/components/AuthGate'
import {
  formatBytes,
  formatDateShort,
  formatDuration,
  formatTimestamp,
} from '~/lib/format'

export const Route = createFileRoute('/c/library')({
  component: LibraryPage,
})

function LibraryPage() {
  const sessionToken = useSessionToken()
  const [query, setQuery] = useState('')
  const [moduleFilter, setModuleFilter] = useState<string>('')
  const [browseTab, setBrowseTab] = useState<'transcripts' | 'materials'>(
    'transcripts',
  )
  const [indexing, setIndexing] = useState(false)
  const [indexMsg, setIndexMsg] = useState<string | null>(null)

  const syncVectorStore = useAction(api.openai.syncVectorStore)
  const { data: aiStatus } = useQuery(
    convexQuery(api.openai.getAiStatus, { sessionToken }),
  )

  const typedModuleId = moduleFilter ? (moduleFilter as Id<'modules'>) : undefined
  const isSearching = query.trim().length >= 2

  const { data: modules } = useQuery(
    convexQuery(api.modules.list, { sessionToken }),
  )

  const { data: lectureHits } = useQuery({
    ...convexQuery(api.lectures.search, {
      sessionToken,
      query: query.trim(),
      moduleId: typedModuleId,
    }),
    enabled: isSearching,
  })

  const { data: materialHits } = useQuery({
    ...convexQuery(api.materials.search, {
      sessionToken,
      query: query.trim(),
      moduleId: typedModuleId,
    }),
    enabled: isSearching,
  })

  const { data: allLectures } = useQuery({
    ...convexQuery(api.lectures.list, { sessionToken, moduleId: typedModuleId }),
    enabled: !isSearching,
  })

  const { data: allMaterials } = useQuery({
    ...convexQuery(api.materials.list, { sessionToken, moduleId: typedModuleId }),
    enabled: !isSearching,
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center px-3 py-1 rounded-full bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)] text-xs font-medium mb-2.5">
            Knowledge Archive · OpenAI File Search
          </div>
          <h1 className="font-display text-4xl font-semibold">
            Transcripts &amp; Slides
          </h1>
          <p className="text-sm text-[var(--md-on-surface-variant)] mt-1">
            Ask Juniper with OpenAI Responses API + File Search, or run instant keyword search across every transcript and slide deck.
          </p>
        </div>

        <button
          type="button"
          disabled={indexing}
          onClick={async () => {
            setIndexing(true)
            setIndexMsg(null)
            try {
              const res = await syncVectorStore({ sessionToken })
              setIndexMsg(
                `Indexed ${res.totalIndexedLectures} transcripts & ${res.totalIndexedMaterials} files in OpenAI Vector Store (${res.vectorStoreId.slice(0, 12)}…).`,
              )
            } catch (err) {
              setIndexMsg(err instanceof Error ? err.message : String(err))
            } finally {
              setIndexing(false)
            }
          }}
          className="md-btn-tonal px-4 py-2.5 text-xs inline-flex items-center gap-2 shrink-0 disabled:opacity-50"
        >
          {indexing ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Database className="w-4 h-4" />
          )}
          <span>
            {indexing
              ? 'Indexing Vector Store…'
              : aiStatus?.vectorStore?.vectorStoreId
                ? `Sync Vector Store (${aiStatus.stats.indexedLectures}/${aiStatus.stats.totalLecturesWithTranscript})`
                : 'Index for File Search'}
          </span>
        </button>
      </div>

      {indexMsg && (
        <div className="px-4 py-3 rounded-2xl bg-[var(--md-surface-container-high)] text-xs font-mono">
          {indexMsg}
        </div>
      )}

      {/* Ask Juniper (Responses API + Vector Store File Search) */}
      <AskJuniperPanel moduleId={typedModuleId} />

      {/* M3 Full-Pill Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="md-searchbar flex-1 h-14 px-5 flex items-center gap-3">
          <Search className="w-5 h-5 text-[var(--md-on-surface-variant)] shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search spoken transcripts or slide titles (e.g. Turing, cryptography, Kotlin)…"
            className="w-full bg-transparent text-sm text-[var(--md-on-surface)] focus:outline-none placeholder:text-[var(--md-on-surface-variant)]"
          />
        </div>
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          className="md-input h-14 px-5 text-sm font-medium rounded-full sm:w-60"
        >
          <option value="">All modules</option>
          {(modules ?? []).map((m) => (
            <option key={m._id} value={m._id}>
              {m.code} — {m.name}
            </option>
          ))}
        </select>
      </div>

      {isSearching ? (
        <div className="space-y-6">
          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold text-[var(--md-on-surface-variant)] px-1">
              Transcript matches · {lectureHits?.length ?? 0}
            </h2>
            <div className="md-card p-2.5 space-y-1.5">
              {(lectureHits ?? []).length === 0 ? (
                <div className="p-6 text-sm text-[var(--md-on-surface-variant)]">
                  No lecture transcripts matched &ldquo;{query}&rdquo;.
                </div>
              ) : (
                (lectureHits ?? []).map((hit) => (
                  <Link
                    key={hit._id}
                    to="/c/lectures/$lectureId"
                    params={{ lectureId: hit._id }}
                    className="block p-4 sm:p-5 rounded-[18px] bg-[var(--md-surface-container-lowest)]/85 hover:bg-[var(--md-surface-container-lowest)] transition-colors group"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] font-semibold">
                        <span
                          className="j-mod-dot w-1.5 h-1.5 rounded-full"
                          style={{ '--mod': hit.moduleColor } as CSSProperties}
                        />
                        {hit.moduleCode}
                      </span>
                      <span className="text-[var(--md-on-surface-variant)]">
                        {formatDateShort(hit.lectureDate)}
                      </span>
                      {hit.matchedTimestamp !== null && (
                        <span className="px-2.5 py-0.5 rounded-full bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)] font-medium">
                          @{formatTimestamp(hit.matchedTimestamp)}
                        </span>
                      )}
                    </div>
                    <h3 className="font-semibold text-[15px] text-[var(--md-on-surface)] group-hover:text-[var(--md-primary)] mt-1.5">
                      {hit.title}
                    </h3>
                    {hit.snippet && (
                      <p className="text-xs text-[var(--md-on-surface-variant)] mt-1.5 leading-relaxed">
                        {hit.snippet}
                      </p>
                    )}
                  </Link>
                ))
              )}
            </div>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold text-[var(--md-on-surface-variant)] px-1">
              Slides &amp; files matches · {materialHits?.length ?? 0}
            </h2>
            <div className="md-card p-2.5 space-y-1.5">
              {(materialHits ?? []).length === 0 ? (
                <div className="p-6 text-sm text-[var(--md-on-surface-variant)]">
                  No slides or documents matched &ldquo;{query}&rdquo;.
                </div>
              ) : (
                (materialHits ?? []).map((m) => (
                  <div
                    key={m._id}
                    className="p-4 rounded-[18px] bg-[var(--md-surface-container-lowest)]/85 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs font-mono">
                        <span className="px-2.5 py-0.5 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] font-semibold">
                          {m.moduleCode}
                        </span>
                        <span className="uppercase text-[10.5px] text-[var(--md-on-surface-variant)]">
                          {m.kind}
                        </span>
                      </div>
                      <div className="font-semibold text-sm mt-1 truncate">
                        {m.title}
                      </div>
                      <div className="text-xs font-mono text-[var(--md-on-surface-variant)]">
                        {m.fileName} · {formatBytes(m.fileSizeBytes)}
                      </div>
                    </div>
                    {m.fileUrl ? (
                      <a
                        href={m.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="md-btn-tonal px-4 py-2 text-xs inline-flex items-center gap-1.5 shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Open</span>
                      </a>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="md-segmented">
            <button
              type="button"
              data-active={browseTab === 'transcripts'}
              onClick={() => setBrowseTab('transcripts')}
            >
              {browseTab === 'transcripts' ? (
                <Check className="w-4 h-4" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
              <span>Transcripts ({allLectures?.length ?? 0})</span>
            </button>
            <button
              type="button"
              data-active={browseTab === 'materials'}
              onClick={() => setBrowseTab('materials')}
            >
              {browseTab === 'materials' ? (
                <Check className="w-4 h-4" />
              ) : (
                <Layers className="w-4 h-4" />
              )}
              <span>Slides &amp; files ({allMaterials?.length ?? 0})</span>
            </button>
          </div>

          {browseTab === 'transcripts' ? (
            <div className="md-card p-2.5 space-y-1.5">
              {(allLectures ?? []).length === 0 ? (
                <div className="p-10 text-center text-sm text-[var(--md-on-surface-variant)]">
                  No lecture transcripts yet.
                </div>
              ) : (
                (allLectures ?? []).map((lec) => (
                  <Link
                    key={lec._id}
                    to="/c/lectures/$lectureId"
                    params={{ lectureId: lec._id }}
                    className="block p-4 sm:p-5 rounded-[18px] bg-[var(--md-surface-container-lowest)]/80 hover:bg-[var(--md-surface-container-lowest)] transition-colors group"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] font-semibold">
                            <span
                              className="j-mod-dot w-1.5 h-1.5 rounded-full"
                              style={{ '--mod': lec.moduleColor } as CSSProperties}
                            />
                            {lec.moduleCode}
                          </span>
                          <span className="text-[var(--md-on-surface-variant)]">
                            {formatDateShort(lec.lectureDate)}
                          </span>
                          {lec.durationSeconds && (
                            <span className="inline-flex items-center gap-1 text-[var(--md-on-surface-variant)]">
                              <Clock className="w-3.5 h-3.5" />
                              {formatDuration(lec.durationSeconds)}
                            </span>
                          )}
                        </div>
                        <h3 className="font-semibold text-[15px] text-[var(--md-on-surface)] group-hover:text-[var(--md-primary)] mt-1.5">
                          {lec.title}
                        </h3>
                      </div>
                      <span className="text-[11px] font-mono font-medium px-3 py-1 rounded-full bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)] shrink-0">
                        {lec.wordCount.toLocaleString()} words
                      </span>
                    </div>
                  </Link>
                ))
              )}
            </div>
          ) : (
            <div className="md-card p-2.5 space-y-1.5">
              {(allMaterials ?? []).length === 0 ? (
                <div className="p-10 text-center text-sm text-[var(--md-on-surface-variant)]">
                  No slides or course files yet.
                </div>
              ) : (
                (allMaterials ?? []).map((m) => (
                  <div
                    key={m._id}
                    className="p-4 rounded-[18px] bg-[var(--md-surface-container-lowest)]/85 hover:bg-[var(--md-surface-container-lowest)] flex items-center justify-between gap-4 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] font-semibold">
                          <span
                            className="j-mod-dot w-1.5 h-1.5 rounded-full"
                            style={{ '--mod': m.moduleColor } as CSSProperties}
                          />
                          {m.moduleCode}
                        </span>
                        <span className="uppercase text-[10.5px] text-[var(--md-on-surface-variant)]">
                          {m.kind}
                        </span>
                        <span className="text-[var(--md-on-surface-variant)]">
                          {formatBytes(m.fileSizeBytes)}
                        </span>
                      </div>
                      <div className="font-semibold text-sm mt-1 truncate">
                        {m.title}
                      </div>
                      <div className="text-xs font-mono text-[var(--md-on-surface-variant)] truncate">
                        {m.fileName}
                      </div>
                    </div>

                    {m.fileUrl ? (
                      <a
                        href={m.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="md-btn-tonal px-4 py-2 text-xs inline-flex items-center gap-1.5 shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </a>
                    ) : m.sourceUrl ? (
                      <a
                        href={m.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="md-btn-outlined px-4 py-2 text-xs inline-flex items-center gap-1.5 shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Minerva</span>
                      </a>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
