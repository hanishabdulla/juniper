import { convexQuery } from '@convex-dev/react-query'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { useAction, useMutation } from 'convex/react'
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Monitor,
  Play,
  RefreshCw,
  Server,
  Sparkles,
  Square,
  Trash2,
  XCircle,
} from 'lucide-react'
import { useState } from 'react'
import { api } from '@convex/_generated/api'
import { useSessionToken } from '~/components/AuthGate'
import { formatDateTimeShort } from '~/lib/format'

export const Route = createFileRoute('/sync')({
  component: SyncHubPage,
})

function CommandRow({
  title,
  command,
  note,
}: {
  title: string
  command: string
  note: string
}) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    await navigator.clipboard.writeText(command)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div className="p-4 rounded-[18px] bg-[var(--md-surface-container-lowest)] space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--md-on-surface)]">
          {title}
        </span>
        <button
          type="button"
          onClick={copy}
          className="md-btn-text px-2.5 py-1 text-[11px] font-mono inline-flex items-center gap-1"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="j-code bg-[var(--md-inverse-surface)] text-[var(--md-inverse-on-surface)] font-mono text-xs px-3.5 py-2.5 rounded-xl overflow-x-auto">
        {command}
      </pre>
      <p className="text-xs text-[var(--md-on-surface-variant)] leading-relaxed">
        {note}
      </p>
    </div>
  )
}

function SyncHubPage() {
  const sessionToken = useSessionToken()
  const { data: runs } = useQuery(
    convexQuery(api.sync.listRuns, { sessionToken, limit: 15 }),
  )
  const { data: fullContext } = useQuery(
    convexQuery(api.sync.getFullContextMarkdown, { sessionToken }),
  )
  const { data: kernelStatus } = useQuery(
    convexQuery(api.kernel.getWorker, { sessionToken }),
  )

  const seedDemo = useMutation(api.seed.seedLeedsDemo)
  const clearAll = useMutation(api.seed.clearAll)
  const setAutoSync = useMutation(api.kernel.setAutoSync)
  const startCloudLogin = useAction(api.kernel.startCloudLogin)
  const finishCloudLogin = useAction(api.kernel.finishCloudLogin)
  const cancelCloudLogin = useAction(api.kernel.cancelCloudLogin)
  const triggerCloudSync = useAction(api.kernel.triggerCloudSync)

  const [copiedContext, setCopiedContext] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [cloudFeedback, setCloudFeedback] = useState<string | null>(null)

  const convexUrl = (import.meta.env.VITE_CONVEX_URL as string | undefined) ?? ''
  const convexSiteUrl =
    (import.meta.env.VITE_CONVEX_SITE_URL as string | undefined) ||
    (convexUrl.includes('.convex.cloud')
      ? convexUrl.replace('.convex.cloud', '.convex.site')
      : 'https://<your-deployment>.convex.site')

  const worker = kernelStatus?.worker
  const kernelConfigured = kernelStatus?.configured ?? false
  const liveViewUrl = worker?.liveViewUrl

  async function runCloudAction(name: string, fn: () => Promise<unknown>, successMsg: string) {
    setBusy(name)
    setCloudFeedback(null)
    try {
      await fn()
      setCloudFeedback(successMsg)
    } catch (err) {
      setCloudFeedback(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  async function handleCopyContext() {
    if (!fullContext) return
    await navigator.clipboard.writeText(fullContext)
    setCopiedContext(true)
    setTimeout(() => setCopiedContext(false), 2000)
  }

  function handleDownloadContext() {
    if (!fullContext) return
    const blob = new Blob([fullContext], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `juniper-context-${new Date().toISOString().slice(0, 10)}.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-7">
      <div>
        <div className="inline-flex items-center px-3 py-1 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] text-xs font-medium mb-2.5">
          Sync &amp; Agent Context
        </div>
        <h1 className="font-display text-4xl font-semibold">
          Minerva &amp; Panopto Sync
        </h1>
        <p className="text-sm text-[var(--md-on-surface-variant)] mt-1 max-w-2xl">
          Automated daily scraping from your always-on Orange Pi over Tailscale (with optional Kernel Cloud Browser fallback) straight into Convex Cloud.
        </p>
      </div>

      {/* Two-column: Orange Pi Worker + AI Agent Context */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 md-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center">
                <Server className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-xl font-semibold">
                  Orange Pi Worker
                </h2>
                <div className="text-xs font-mono text-[var(--md-on-surface-variant)]">
                  orangepi@100.78.174.1 · daily 07:30 cron
                </div>
              </div>
            </div>
            <span className="text-[11px] font-mono font-medium px-3 py-1 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
              Active
            </span>
          </div>

          <div className="space-y-3">
            <CommandRow
              title="1. Sign in to Leeds SSO + MFA over Tailscale"
              command="npm run pi:login"
              note="Starts the live interactive Chrome login portal at http://100.78.174.1:7788 (Tailscale-only) using the Pi's persistent /usr/bin/chromium profile."
            />
            <CommandRow
              title="2. Run Minerva + Panopto sync now"
              command="npm run pi:sync"
              note="Scrapes active Leeds modules, slides, announcements, deadlines, and UK Panopto transcripts (language=1) straight into Convex Cloud."
            />
            <CommandRow
              title="3. Redeploy script updates or view daily cron logs"
              command={`npm run pi:deploy\nnpm run pi:logs`}
              note="Updates ~/juniper-sync on 100.78.174.1 and tails ~/juniper-sync/sync.log."
            />
          </div>
        </div>

        {/* Right column: Agent Context + Workspace Controls */}
        <div className="lg:col-span-5 space-y-5">
          <div className="j-feature-card rounded-[24px] p-6 bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)] space-y-4">
            <div className="flex items-center gap-2.5">
              <div
                className="j-feature-icon w-10 h-10 rounded-2xl flex items-center justify-center"
                style={{ backgroundColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}
              >
                <Bot className="w-5 h-5" />
              </div>
              <h2 className="font-display text-xl font-semibold">
                AI Agent Context Feed
              </h2>
            </div>
            <p className="text-xs opacity-90 dark:text-[var(--md-on-surface-variant)] dark:opacity-100 leading-relaxed">
              Give Claude, ChatGPT, or Codex instant access to all your Leeds modules, deadlines, announcements, and lecture transcripts.
            </p>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopyContext}
                className="md-btn-filled px-4 py-2 text-xs inline-flex items-center gap-1.5"
              >
                {copiedContext ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedContext ? 'Copied Markdown' : 'Copy full context'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadContext}
                className="px-4 py-2 rounded-full text-xs font-medium bg-[var(--md-surface-container-lowest)]/85 text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-lowest)] inline-flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .md</span>
              </button>
            </div>

            <div className="space-y-1.5 pt-2">
              <div className="text-[11px] font-mono uppercase tracking-wider opacity-75">
                Live HTTP Endpoint
              </div>
              <pre className="j-code bg-[var(--md-inverse-surface)] text-[var(--md-inverse-on-surface)] font-mono text-[11px] p-3.5 rounded-2xl overflow-x-auto">
{`curl "${convexSiteUrl}/api/context"
curl "${convexSiteUrl}/api/context?module=COMP2870&format=json"`}
              </pre>
            </div>
          </div>

          <div className="md-card p-5 space-y-3">
            <h3 className="font-display text-lg font-semibold">
              Workspace data
            </h3>
            <p className="text-xs text-[var(--md-on-surface-variant)] leading-relaxed">
              Load demo modules or clear all synced data before a fresh sync.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={async () => {
                  setBusy('seed')
                  try {
                    await seedDemo({ sessionToken })
                  } finally {
                    setBusy(null)
                  }
                }}
                className="md-btn-tonal px-4 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{busy === 'seed' ? 'Seeding…' : 'Seed demo'}</span>
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={async () => {
                  if (
                    !window.confirm(
                      'Delete all modules, lectures, materials, deadlines, and announcements in Juniper?',
                    )
                  ) {
                    return
                  }
                  setBusy('clear')
                  try {
                    await clearAll({ sessionToken })
                  } finally {
                    setBusy(null)
                  }
                }}
                className="px-4 py-2 rounded-full text-xs font-medium bg-[var(--md-error-container)] text-[var(--md-on-error-container)] hover:opacity-90 inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{busy === 'clear' ? 'Clearing…' : 'Clear workspace'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Optional Kernel Cloud Browser Fallback */}
      <section className="md-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] flex items-center justify-center">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-xl font-semibold">
                  Kernel Cloud Browser (Optional)
                </h2>
                <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[var(--md-surface-container-highest)] text-[var(--md-on-surface-variant)]">
                  {kernelConfigured ? (worker?.state.replace('_', ' ') ?? 'ready') : 'Not configured'}
                </span>
              </div>
              <p className="text-xs text-[var(--md-on-surface-variant)]">
                Optional serverless browser fallback if your Orange Pi is ever offline.
              </p>
            </div>
          </div>

          {kernelConfigured && (
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-[var(--md-on-surface-variant)]">
                Daily 07:30 UTC
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={worker?.autoSyncEnabled ?? true}
                data-checked={worker?.autoSyncEnabled ?? true}
                onClick={() =>
                  setAutoSync({
                    sessionToken,
                    enabled: !(worker?.autoSyncEnabled ?? true),
                  })
                }
                className="md-switch"
              >
                <span className="md-switch-thumb" />
              </button>
            </div>
          )}
        </div>

        {liveViewUrl && (
          <div className="space-y-3">
            <div className="p-4 rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-medium">
                Cloud Chrome live — sign in to Minerva &amp; Panopto, then save profile.
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={liveViewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="md-btn-outlined px-3 py-1.5 text-xs inline-flex items-center gap-1"
                >
                  <span>Pop out</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() =>
                    runCloudAction(
                      'finish-login',
                      () => finishCloudLogin({ sessionToken }),
                      'Saved Leeds Chrome profile to Kernel.',
                    )
                  }
                  className="md-btn-filled px-4 py-1.5 text-xs"
                >
                  Save profile
                </button>
              </div>
            </div>
            <div className="rounded-[20px] overflow-hidden bg-black aspect-video w-full">
              <iframe
                src={liveViewUrl}
                title="Kernel Cloud Browser Live View"
                className="w-full h-full border-0"
                allow="clipboard-read; clipboard-write"
              />
            </div>
          </div>
        )}

        {worker?.lastError && (
          <div className="p-3.5 rounded-2xl bg-[var(--md-error-container)] text-[var(--md-on-error-container)] text-xs font-mono">
            {worker.lastError}
          </div>
        )}
        {cloudFeedback && (
          <div className="p-3.5 rounded-2xl bg-[var(--md-surface-container-highest)] text-xs">
            {cloudFeedback}
          </div>
        )}

        {kernelConfigured ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                runCloudAction('cloud-login', () => startCloudLogin({ sessionToken }), 'Cloud browser opened.')
              }
              className="md-btn-tonal px-4 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Open Cloud Browser</span>
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                runCloudAction('cloud-sync', () => triggerCloudSync({ sessionToken }), 'Kernel sync complete.')
              }
              className="md-btn-filled px-4 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Sync via Kernel</span>
            </button>
            {worker?.activeSessionId && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  runCloudAction('cancel-login', () => cancelCloudLogin({ sessionToken }), 'Session closed.')
                }
                className="md-btn-outlined px-4 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Square className="w-3 h-3" />
                <span>Close session</span>
              </button>
            )}
          </div>
        ) : (
          <CommandRow
            title="Optional: Add KERNEL_API_KEY in Convex"
            command={`npx convex env set KERNEL_API_KEY "your_kernel_api_key"`}
            note="Only needed if you also want cloud-browser sync from kernel.sh alongside your Orange Pi."
          />
        )}
      </section>

      {/* Sync Run History */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 px-1">
          <RefreshCw className="w-4 h-4 text-[var(--md-primary)]" />
          <h2 className="font-display text-2xl font-semibold">Sync history</h2>
        </div>

        <div className="md-card p-2.5 space-y-1.5">
          {(runs ?? []).length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--md-on-surface-variant)]">
              No sync runs recorded yet.
            </div>
          ) : (
            (runs ?? []).map((run) => (
              <details
                key={run._id}
                className="rounded-[18px] bg-[var(--md-surface-container-lowest)]/85 open:bg-[var(--md-surface-container-lowest)] transition-colors"
              >
                <summary className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer list-none">
                  <div className="flex items-center gap-3">
                    {run.status === 'success' ? (
                      <CheckCircle2 className="w-5 h-5 text-[var(--md-primary)] shrink-0" />
                    ) : run.status === 'auth_required' ? (
                      <AlertTriangle className="w-5 h-5 text-[var(--md-warning)] shrink-0" />
                    ) : run.status === 'running' ? (
                      <RefreshCw className="w-5 h-5 text-[var(--md-tertiary)] animate-spin shrink-0" />
                    ) : (
                      <XCircle className="w-5 h-5 text-[var(--md-error)] shrink-0" />
                    )}
                    <div>
                      <div className="text-sm font-semibold text-[var(--md-on-surface)]">
                        {run.message || `Sync (${run.source})`}
                      </div>
                      <div className="text-xs font-mono text-[var(--md-on-surface-variant)]">
                        {formatDateTimeShort(run.startedAt)} · {run.source}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--md-surface-container)] text-[var(--md-on-surface-variant)]">
                      {run.stats.modules} mod
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)]">
                      {run.stats.transcripts} transcripts
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)]">
                      {run.stats.materials} files
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--md-surface-container)] text-[var(--md-on-surface-variant)]">
                      {run.stats.deadlines} deadlines
                    </span>
                  </div>
                </summary>
                {run.logs.length > 0 && (
                  <div className="px-4 pb-4">
                    <pre className="j-code bg-[var(--md-inverse-surface)] text-[var(--md-inverse-on-surface)] font-mono text-[11px] p-4 rounded-2xl overflow-x-auto leading-relaxed">
                      {run.logs.join('\n')}
                    </pre>
                  </div>
                )}
              </details>
            ))
          )}
        </div>
      </section>
    </div>
  )
}
