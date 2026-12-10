import { Link } from '@tanstack/react-router'
import { useAction } from 'convex/react'
import { ArrowUpRight, Database, FileText, Loader2, Send, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { api } from '@convex/_generated/api'
import type { Id } from '@convex/_generated/dataModel'
import type { AskJuniperResult } from '@convex/openai'
import { useSessionToken } from '~/components/AuthGate'
import { MarkdownContent } from '~/components/MarkdownContent'

const DEFAULT_PROMPTS = [
  'What exam hints did lecturers mention recently?',
  'Summarise the key formulas or proofs I should know for this week.',
  'Which lecture explains my next upcoming coursework deadline?',
]

export function AskJuniperPanel({
  moduleId,
  lectureId,
  compact = false,
  placeholder,
  suggestedPrompts = DEFAULT_PROMPTS,
}: {
  moduleId?: Id<'modules'>
  lectureId?: Id<'lectures'>
  compact?: boolean
  placeholder?: string
  suggestedPrompts?: string[]
}) {
  const sessionToken = useSessionToken()
  const askJuniper = useAction(api.openai.askJuniper)

  const [question, setQuestion] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<AskJuniperResult | null>(null)

  async function submitQuestion(qText: string) {
    const trimmed = qText.trim()
    if (!trimmed || loading) return
    setQuestion(trimmed)
    setLoading(true)
    setError(null)
    try {
      const res = await askJuniper({
        sessionToken,
        question: trimmed,
        moduleId,
        lectureId,
      })
      setResult(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={compact ? 'md-card p-5 space-y-3.5' : 'j-feature-card rounded-[28px] p-5 sm:p-6 bg-[var(--md-surface-container-low)] space-y-4'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className={compact ? 'font-display text-lg font-semibold' : 'font-display text-xl font-semibold'}>
              Ask Juniper
            </h2>
            {!compact && (
              <p className="text-xs text-[var(--md-on-surface-variant)]">
                Grounded Q&amp;A via OpenAI Responses API + File Search with timestamp citations
              </p>
            )}
          </div>
        </div>
        {result && (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface-variant)]">
            <Database className="w-3 h-3" />
            <span>
              {result.usedFileSearch ? 'File Search + ' : ''}
              {result.model}
            </span>
          </span>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submitQuestion(question)
        }}
        className="flex items-center gap-2"
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={
            placeholder ??
            (lectureId
              ? 'Ask about a derivation, formula, or exam tip in this lecture…'
              : 'Ask across all synced Panopto transcripts, slides, and deadlines…')
          }
          className="md-input flex-1 h-11 px-4 text-sm rounded-full"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="md-btn-filled h-11 px-4 text-xs inline-flex items-center gap-1.5 disabled:opacity-40 shrink-0"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span>{loading ? 'Thinking…' : 'Ask'}</span>
        </button>
      </form>

      {!result && !loading && (
        <div className="flex flex-wrap gap-1.5">
          {suggestedPrompts.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => void submitQuestion(p)}
              className="text-xs px-3 py-1.5 rounded-full bg-[var(--md-surface-container-lowest)] hover:bg-[var(--md-secondary-container)] text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-secondary-container)] transition-colors text-left"
            >
              {p}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-2xl bg-[var(--md-error-container)] text-[var(--md-on-error-container)] text-xs font-mono">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-3.5 pt-1">
          <MarkdownContent
            content={result.answer}
            className="p-4 rounded-2xl bg-[var(--md-surface-container-lowest)] text-sm text-[var(--md-on-surface)]"
          />

          {result.citations.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--md-on-surface-variant)]">
                Cited moments
              </div>
              <div className="grid grid-cols-1 gap-2">
                {result.citations.map((c, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-2xl bg-[var(--md-surface-container-lowest)]/85 space-y-1 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono">
                        <span className="px-2 py-0.5 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] font-semibold">
                          {c.moduleCode}
                        </span>
                        {c.timestampLabel && (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)] font-medium">
                            @{c.timestampLabel}
                          </span>
                        )}
                        <span className="font-sans font-semibold text-[var(--md-on-surface)]">
                          {c.lectureTitle}
                        </span>
                      </div>
                      {c.lectureId && (
                        <Link
                          to="/c/lectures/$lectureId"
                          params={{ lectureId: c.lectureId }}
                          className="text-[11px] text-[var(--md-primary)] hover:underline inline-flex items-center gap-0.5"
                        >
                          <span>Open</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </Link>
                      )}
                    </div>
                    {c.quote && (
                      <p className="text-[var(--md-on-surface-variant)] italic leading-relaxed">
                        &ldquo;{c.quote}&rdquo;
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {result.fileCitations.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
              <span className="text-[var(--md-on-surface-variant)]">Vector Store files:</span>
              {result.fileCitations.map((fc) => (
                <span
                  key={fc.fileId}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)]"
                >
                  <FileText className="w-3 h-3" />
                  {fc.filename}
                </span>
              ))}
            </div>
          )}

          {result.followUps.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {result.followUps.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => void submitQuestion(f)}
                  className="text-xs px-3 py-1.5 rounded-full bg-[var(--md-secondary-container)]/70 hover:bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] transition-colors text-left"
                >
                  {f}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
