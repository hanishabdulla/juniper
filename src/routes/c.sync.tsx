import { convexQuery } from '@convex-dev/react-query'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { useAction, useMutation } from 'convex/react'
import {
  AlertTriangle,
  BellRing,
  Bot,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  Download,
  ExternalLink,
  Loader2,
  Monitor,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Server,
  Sparkles,
  Square,
  Trash2,
  XCircle,
} from 'lucide-react'
import { useState } from 'react'
import { api } from '@convex/_generated/api'
import { buildJuniperDotPrompt, JUNIPER_MCP_EVENTS, JUNIPER_MCP_TOOLS } from '@convex/mcpProtocol'
import { useSessionToken } from '~/components/AuthGate'
import { formatDateTimeShort } from '~/lib/format'

export const Route = createFileRoute('/c/sync')({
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
        <span className="text-xs font-semibold text-[var(--md-on-surface)]">{title}</span>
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
      <p className="text-xs text-[var(--md-on-surface-variant)] leading-relaxed">{note}</p>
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
  const { data: mcpStatus } = useQuery(
    convexQuery(api.mcp.getStatus, { sessionToken }),
  )
  const { data: aiStatus } = useQuery(
    convexQuery(api.openai.getAiStatus, { sessionToken }),
  )

  const seedDemo = useMutation(api.seed.seedLeedsDemo)
  const clearAll = useMutation(api.seed.clearAll)
  const setAutoSync = useMutation(api.kernel.setAutoSync)
  const startCloudLogin = useAction(api.kernel.startCloudLogin)
  const finishCloudLogin = useAction(api.kernel.finishCloudLogin)
  const cancelCloudLogin = useAction(api.kernel.cancelCloudLogin)
  const triggerCloudSync = useAction(api.kernel.triggerCloudSync)

  const registerSub = useMutation(api.mcp.registerManualSubscription)
  const removeSub = useMutation(api.mcp.removeSubscription)
  const triggerDemoEvent = useMutation(api.mcp.triggerDemoEvent)

  const syncVectorStore = useAction(api.openai.syncVectorStore)
  const enrichPending = useAction(api.openai.enrichPendingLectures)

  const [copiedContext, setCopiedContext] = useState(false)
  const [copiedMcpUrl, setCopiedMcpUrl] = useState(false)
  const [copiedDotPrompt, setCopiedDotPrompt] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [cloudFeedback, setCloudFeedback] = useState<string | null>(null)
  const [aiFeedback, setAiFeedback] = useState<string | null>(null)
  const [dotFeedback, setDotFeedback] = useState<string | null>(null)

  const [subEvent, setSubEvent] = useState<string>('*')
  const [subMode, setSubMode] = useState<'webhook' | 'poll'>('webhook')
  const [subUrl, setSubUrl] = useState('')
  const [subLabel, setSubLabel] = useState('ChatGPT Dot')

  const convexUrl = (import.meta.env.VITE_CONVEX_URL as string | undefined) ?? ''
  const convexSiteUrl =
    (import.meta.env.VITE_CONVEX_SITE_URL as string | undefined) ||
    (convexUrl.includes('.convex.cloud')
      ? convexUrl.replace('.convex.cloud', '.convex.site')
      : 'https://<your-deployment>.convex.site')
  const mcpUrl = `${convexSiteUrl}/mcp`
  const dotPrompt = buildJuniperDotPrompt(mcpUrl)

  const worker = kernelStatus?.worker
  const kernelConfigured = kernelStatus?.configured ?? false
  const liveViewUrl = worker?.liveViewUrl

  async function runAction(
    name: string,
    fn: () => Promise<string>,
    onFeedback: (msg: string) => void,
  ) {
    setBusy(name)
    onFeedback('')
    try {
      const msg = await fn()
      onFeedback(msg)
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : String(err))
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
          Sync · OpenAI · ChatGPT Dots
        </div>
        <h1 className="font-display text-4xl font-semibold">
          Sync, OpenAI &amp; Dots Hub
        </h1>
        <p className="text-sm text-[var(--md-on-surface-variant)] mt-1 max-w-2xl">
          Connect Juniper to your always-on ChatGPT Dot via Remote MCP + MCP Events, manage OpenAI Vector Store indexing, and run Minerva + Panopto sync from your laptop, Linux host, or cloud browser.
        </p>
      </div>

      {/* Layer 1: ChatGPT Dots + Remote MCP + MCP Events */}
      <section className="j-feature-card rounded-[28px] p-6 bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)] space-y-5">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className="j-feature-icon w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}
            >
              <Radio className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-2xl font-semibold">
                  ChatGPT Dots · Remote MCP &amp; Events
                </h2>
                <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[var(--md-surface-container-lowest)]/80 text-[var(--md-on-surface)]">
                  {JUNIPER_MCP_TOOLS.length} tools · {JUNIPER_MCP_EVENTS.length} events · 3 Apps SDK widgets
                </span>
              </div>
              <p className="text-xs opacity-90 dark:text-[var(--md-on-surface-variant)] dark:opacity-100 mt-1 max-w-2xl leading-relaxed">
                Add this URL in <strong>ChatGPT → Settings → Apps &amp; Connectors → Add Custom MCP Server</strong> (with Developer Mode enabled). Your ChatGPT Dot can read transcripts &amp; grades, render inline Juniper widgets, write study notes back into Juniper, and wake up proactively on sync events.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(mcpUrl)
                setCopiedMcpUrl(true)
                setTimeout(() => setCopiedMcpUrl(false), 1800)
              }}
              className="md-btn-filled px-4 py-2 text-xs inline-flex items-center gap-1.5"
            >
              {copiedMcpUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedMcpUrl ? 'Copied MCP URL' : 'Copy /mcp URL'}</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(dotPrompt)
                setCopiedDotPrompt(true)
                setTimeout(() => setCopiedDotPrompt(false), 1800)
              }}
              className="px-4 py-2 rounded-full text-xs font-medium bg-[var(--md-surface-container-lowest)]/85 text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-lowest)] inline-flex items-center gap-1.5 transition-colors"
            >
              {copiedDotPrompt ? <Check className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
              <span>{copiedDotPrompt ? 'Copied Dot Prompt' : 'Copy Juniper Dot Prompt'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Endpoint + Live Event Triggers */}
          <div className="lg:col-span-6 space-y-3">
            <div className="p-4 rounded-2xl bg-[var(--md-surface-container-lowest)]/90 text-[var(--md-on-surface)] space-y-2">
              <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[var(--md-on-surface-variant)]">
                <span>Streamable HTTP MCP Endpoint</span>
                <span>
                  {mcpStatus?.mcpTokenProtected ? 'Bearer / ?token= auth' : 'Open (set JUNIPER_MCP_TOKEN to lock)'}
                </span>
              </div>
              <pre className="j-code bg-[var(--md-inverse-surface)] text-[var(--md-inverse-on-surface)] font-mono text-[11px] p-3 rounded-xl overflow-x-auto">
{`${mcpUrl}
${convexSiteUrl}/.well-known/oauth-protected-resource`}
              </pre>
            </div>

            <div className="p-4 rounded-2xl bg-[var(--md-surface-container-lowest)]/90 text-[var(--md-on-surface)] space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <BellRing className="w-4 h-4 text-[var(--md-primary)]" />
                <span>Emit Live MCP Event to Subscribed Dots</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {JUNIPER_MCP_EVENTS.map((ev) => (
                  <button
                    key={ev.name}
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      runAction(
                        `evt-${ev.name}`,
                        async () => {
                          const r = await triggerDemoEvent({ sessionToken, eventName: ev.name })
                          return `Dispatched ${ev.name}: ${r.summary}`
                        },
                        setDotFeedback,
                      )
                    }
                    className="md-btn-tonal px-3 py-1.5 text-[11px] font-mono disabled:opacity-40"
                  >
                    {ev.name.replace('juniper.', '')}
                  </button>
                ))}
              </div>
              {dotFeedback && (
                <div className="text-[11px] font-mono text-[var(--md-primary)]">{dotFeedback}</div>
              )}
            </div>
          </div>

          {/* Subscriptions + Recent Events */}
          <div className="lg:col-span-6 space-y-3">
            <div className="p-4 rounded-2xl bg-[var(--md-surface-container-lowest)]/90 text-[var(--md-on-surface)] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">
                  Active Dot Event Subscriptions ({mcpStatus?.subscriptions.length ?? 0})
                </span>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  await registerSub({
                    sessionToken,
                    eventName: subEvent,
                    deliveryMode: subMode,
                    callbackUrl: subMode === 'webhook' ? subUrl : undefined,
                    label: subLabel || 'ChatGPT Dot',
                  })
                  setSubUrl('')
                  setDotFeedback(`Subscribed "${subLabel || 'ChatGPT Dot'}" to ${subEvent}.`)
                }}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2"
              >
                <select
                  value={subEvent}
                  onChange={(e) => setSubEvent(e.target.value)}
                  className="md-input h-9 px-3 text-xs sm:col-span-4"
                >
                  <option value="*">All events (*)</option>
                  {JUNIPER_MCP_EVENTS.map((ev) => (
                    <option key={ev.name} value={ev.name}>
                      {ev.name}
                    </option>
                  ))}
                </select>
                <select
                  value={subMode}
                  onChange={(e) => setSubMode(e.target.value as 'webhook' | 'poll')}
                  className="md-input h-9 px-3 text-xs sm:col-span-3"
                >
                  <option value="webhook">Webhook</option>
                  <option value="poll">Poll</option>
                </select>
                <input
                  value={subMode === 'webhook' ? subUrl : subLabel}
                  onChange={(e) =>
                    subMode === 'webhook' ? setSubUrl(e.target.value) : setSubLabel(e.target.value)
                  }
                  placeholder={subMode === 'webhook' ? 'https://webhook-url…' : 'Subscriber label'}
                  className="md-input h-9 px-3 text-xs sm:col-span-3"
                />
                <button
                  type="submit"
                  className="md-btn-filled h-9 px-3 text-xs inline-flex items-center justify-center gap-1 sm:col-span-2"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </form>

              {(mcpStatus?.subscriptions ?? []).length > 0 && (
                <div className="space-y-1.5 max-h-28 overflow-y-auto">
                  {(mcpStatus?.subscriptions ?? []).map((s) => (
                    <div
                      key={s.subscriptionId}
                      className="px-3 py-2 rounded-xl bg-[var(--md-surface-container-low)] flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-semibold">{s.eventName}</span>
                        <span className="text-[var(--md-on-surface-variant)] ml-2">
                          {s.deliveryMode} · {s.label ?? s.subscriptionId}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          removeSub({ sessionToken, subscriptionId: s.subscriptionId })
                        }
                        className="text-[var(--md-error)] hover:underline text-[11px] shrink-0"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {(mcpStatus?.recentEvents ?? []).length > 0 && (
                <div className="space-y-1 pt-1 border-t border-[var(--md-outline-variant)]/40">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--md-on-surface-variant)]">
                    Recent MCP Event Log
                  </div>
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {(mcpStatus?.recentEvents ?? []).slice(0, 6).map((ev) => (
                      <div
                        key={ev.eventId}
                        className="text-[11px] flex items-center justify-between gap-2 py-1"
                      >
                        <span className="truncate">
                          <span className="font-mono font-semibold text-[var(--md-primary)] mr-1.5">
                            {ev.eventName.replace('juniper.', '')}
                          </span>
                          {ev.summary}
                        </span>
                        <span className="font-mono text-[10px] text-[var(--md-on-surface-variant)] shrink-0">
                          {formatDateTimeShort(ev.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Layer 2: OpenAI Platform Intelligence Status & Vector Store */}
      <section className="md-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-xl font-semibold">
                  OpenAI Intelligence Stack
                </h2>
                <span
                  className={`text-[11px] font-mono font-medium px-2.5 py-0.5 rounded-full ${
                    aiStatus?.configured
                      ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                      : 'bg-[var(--md-warning-container)] text-[var(--md-on-warning-container)]'
                  }`}
                >
                  {aiStatus?.configured ? 'OPENAI_API_KEY configured' : 'Set OPENAI_API_KEY'}
                </span>
              </div>
              <p className="text-xs text-[var(--md-on-surface-variant)] mt-0.5">
                Responses API ({aiStatus?.models.workhorse ?? 'gpt-6.2-sol'} /{' '}
                {aiStatus?.models.fast ?? 'gpt-6-luna'}), Realtime Viva (
                {aiStatus?.models.realtime ?? 'gpt-realtime-2.1'}), Vector Store File Search, and{' '}
                <code className="font-mono">@openai/agents</code>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                runAction(
                  'vector-sync',
                  async () => {
                    const r = await syncVectorStore({ sessionToken })
                    return `Synced Vector Store (${r.vectorStoreId}): +${r.uploadedLectures} lectures, +${r.uploadedMaterials} files.`
                  },
                  setAiFeedback,
                )
              }
              className="md-btn-tonal px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              {busy === 'vector-sync' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Database className="w-3.5 h-3.5" />
              )}
              <span>
                Index Vector Store ({aiStatus?.stats.indexedLectures ?? 0}/
                {aiStatus?.stats.totalLecturesWithTranscript ?? 0})
              </span>
            </button>

            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                runAction(
                  'enrich-all',
                  async () => {
                    const r = await enrichPending({ sessionToken, limit: 5 })
                    return `Enriched ${r.enriched} lecture(s) with AI summaries & exam hints${r.failed > 0 ? ` (${r.failed} failed)` : ''}.`
                  },
                  setAiFeedback,
                )
              }
              className="md-btn-filled px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              {busy === 'enrich-all' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                Enrich Lectures ({aiStatus?.stats.enrichedLectures ?? 0}/
                {aiStatus?.stats.totalLecturesWithTranscript ?? 0})
              </span>
            </button>
          </div>
        </div>

        {!aiStatus?.configured && (
          <CommandRow
            title="Enable all OpenAI layers in Convex"
            command={`npx convex env set OPENAI_API_KEY "sk-your-key"\nnpx convex env set JUNIPER_MCP_TOKEN "$(openssl rand -hex 24)"`}
            note="Optionally override models with OPENAI_MODEL, OPENAI_FAST_MODEL, or OPENAI_REALTIME_MODEL in Convex env vars."
          />
        )}

        {aiFeedback && (
          <div className="p-3.5 rounded-2xl bg-[var(--md-surface-container-highest)] text-xs font-mono">
            {aiFeedback}
          </div>
        )}
      </section>

      {/* Two-column: Self-Hosted Sync Worker + Markdown Context & Workspace Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 md-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center">
                <Server className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-xl font-semibold">
                  Deterministic LMS &amp; Panopto Sync
                </h2>
                <div className="text-xs font-mono text-[var(--md-on-surface-variant)]">
                  Local laptop · macOS launchd · Self-hosted Raspberry/Orange Pi
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <CommandRow
              title="1. Sign in locally (one-time SSO + MFA)"
              command="npm run sync:login"
              note="Opens headed Chromium and caches your university SSO cookies locally in ~/.juniper/browser-profile."
            />
            <CommandRow
              title="2. Run Minerva + Panopto sync"
              command="npm run sync"
              note="Scrapes active modules, slides, grades, announcements, deadlines, and UK Panopto transcripts into Convex — automatically firing MCP Events to your ChatGPT Dot."
            />
            <CommandRow
              title="3. Optional: Deploy to an always-on Linux box / Pi"
              command={`JUNIPER_SSH_HOST=user@your-host npm run pi:deploy\nJUNIPER_SSH_HOST=user@your-host npm run pi:sync`}
              note="Installs Node 22 + daily 07:30 cron job on any Tailscale/SSH Linux machine. Or run `npm run sync:schedule` on macOS."
            />
          </div>
        </div>

        {/* Right column: Context Export + Workspace Controls */}
        <div className="lg:col-span-5 space-y-5">
          <div className="md-card p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] flex items-center justify-center">
                <Bot className="w-5 h-5" />
              </div>
              <h2 className="font-display text-xl font-semibold">
                Markdown &amp; REST Context Feed
              </h2>
            </div>
            <p className="text-xs text-[var(--md-on-surface-variant)] leading-relaxed">
              Prefer a raw Markdown snapshot or JSON feed for Codex CLI, Claude, or custom scripts? Copy or curl it anytime.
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
                className="md-btn-tonal px-4 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .md</span>
              </button>
            </div>

            <pre className="j-code bg-[var(--md-inverse-surface)] text-[var(--md-inverse-on-surface)] font-mono text-[11px] p-3.5 rounded-2xl overflow-x-auto">
{`curl "${convexSiteUrl}/api/context"
curl "${convexSiteUrl}/api/context?module=COMP3611&format=json"`}
            </pre>
          </div>

          <div className="md-card p-5 space-y-3">
            <h3 className="font-display text-lg font-semibold">Workspace data</h3>
            <p className="text-xs text-[var(--md-on-surface-variant)] leading-relaxed">
              Load University of Leeds demo modules for testing or clear all synced data before a fresh sync.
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
                Optional serverless cloud browser for daily automatic scraping without keeping a Pi or laptop online.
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
                    runAction(
                      'finish-login',
                      async () => {
                        await finishCloudLogin({ sessionToken })
                        return 'Saved Chrome profile to Kernel.'
                      },
                      setCloudFeedback,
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
                runAction(
                  'cloud-login',
                  async () => {
                    await startCloudLogin({ sessionToken })
                    return 'Cloud browser opened.'
                  },
                  setCloudFeedback,
                )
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
                runAction(
                  'cloud-sync',
                  async () => {
                    await triggerCloudSync({ sessionToken })
                    return 'Kernel sync complete.'
                  },
                  setCloudFeedback,
                )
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
                  runAction(
                    'cancel-login',
                    async () => {
                      await cancelCloudLogin({ sessionToken })
                      return 'Session closed.'
                    },
                    setCloudFeedback,
                  )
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
            note="Only needed if you want serverless cloud-browser sync from kernel.sh without running a local/Pi worker."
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
