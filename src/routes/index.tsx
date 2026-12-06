import { createFileRoute, Link } from '@tanstack/react-router'
import {
  ArrowRight,
  ArrowUpRight,
  BellRing,
  Bot,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Database,
  FileText,
  GraduationCap,
  Layers,
  Lightbulb,
  Lock,
  Mic,
  Moon,
  Radio,
  Search,
  Server,
  Sparkles,
  Sprout,
  Sun,
  Terminal,
} from 'lucide-react'
import { useState } from 'react'
import { useTheme } from '~/components/ThemeProvider'

export const Route = createFileRoute('/')({
  component: ShowcaseLandingPage,
})

const GITHUB_URL = 'https://github.com/hanishabdulla/juniper'

type PreviewTab = 'workspace' | 'transcript' | 'dots' | 'viva'
type SetupTab = 'demo' | 'sync' | 'openai' | 'cloud'

const SETUP_TABS: Record<
  SetupTab,
  {
    badge: string
    title: string
    subtitle: string
    steps: Array<{ label: string; code: string; note: string }>
  }
> = {
  demo: {
    badge: '2 minutes · No login required',
    title: 'Try Juniper locally with demo Leeds modules',
    subtitle:
      'Clone the repo, bootstrap a free personal Convex deployment, and explore realistic timestamped transcripts, grades, and deadlines immediately.',
    steps: [
      {
        label: '1. Clone & install dependencies',
        code: `git clone ${GITHUB_URL}.git\ncd juniper\nnpm install`,
        note: 'Requires Node.js 22+ and npm.',
      },
      {
        label: '2. Create your personal Convex backend & start dev server',
        code: `npx convex dev --once\nnpm run dev`,
        note: 'Open http://localhost:3000/c and click “Load demo data”.',
      },
    ],
  },
  sync: {
    badge: '5 minutes · Free on laptop',
    title: 'Sync your real Minerva & Panopto account',
    subtitle:
      'Pre-configured for University of Leeds (and customizable for any Blackboard Ultra + Panopto university via 2 env vars). Credentials stay strictly on your own machine.',
    steps: [
      {
        label: '1. Sign in once with headed Chromium (SSO + Microsoft MFA)',
        code: `npx playwright install chromium\nnpm run sync:login`,
        note: 'Caches session cookies locally in ~/.juniper/browser-profile.',
      },
      {
        label: '2. Pull modules, slides, grades, notices & UK Panopto transcripts',
        code: `npm run sync\n# Optional macOS daily 07:30 schedule:\nnpm run sync:schedule`,
        note: 'At another university? Set MINERVA_BASE_URL & PANOPTO_BASE_URL in .env.local, or import any folder with `npm run sync:import -- ./folder`.',
      },
    ],
  },
  openai: {
    badge: '4 OpenAI layers + ChatGPT Dots',
    title: 'Connect OpenAI & your always-on ChatGPT Dot',
    subtitle:
      'Set your OpenAI key in Convex to unlock Responses API enrichment, Vector Store File Search, Realtime Viva, and @openai/agents — then wire /mcp into ChatGPT Dots.',
    steps: [
      {
        label: '1. Add OpenAI & MCP tokens to Convex (server-side only)',
        code: `npx convex env set OPENAI_API_KEY "sk-your-openai-key"\nnpx convex env set JUNIPER_MCP_TOKEN "$(openssl rand -hex 24)"`,
        note: 'Optional model overrides: OPENAI_MODEL, OPENAI_FAST_MODEL, OPENAI_REALTIME_MODEL.',
      },
      {
        label: '2. Add Custom MCP Server in ChatGPT (Settings → Apps & Connectors)',
        code: `https://<your-deployment>.convex.site/mcp?token=<JUNIPER_MCP_TOKEN>`,
        note: 'Enable Developer Mode in ChatGPT, attach the connector to a new ChatGPT Dot, and paste the prompt from /c/sync.',
      },
    ],
  },
  cloud: {
    badge: 'Always-on · Vercel + Convex + Pi / Kernel',
    title: 'Deploy your private instance to your own domain',
    subtitle:
      'Host this public showcase at `/` and lock your personal academic workspace at `/c` behind a server-verified Convex password.',
    steps: [
      {
        label: '1. Deploy Convex production & enable the /c lock screen',
        code: `npx convex deploy\nnpx convex env set --prod JUNIPER_PASSWORD "choose-a-strong-password"\nnpx convex env set --prod OPENAI_API_KEY "sk-your-openai-key"\nnpx convex env set --prod JUNIPER_MCP_TOKEN "$(openssl rand -hex 24)"`,
        note: 'Deploy the frontend on Vercel with VITE_CONVEX_URL and VITE_CONVEX_SITE_URL.',
      },
      {
        label: '2. Optional always-on daily scraper (Raspberry/Orange Pi or Kernel Cloud)',
        code: `JUNIPER_SSH_HOST=user@your-tailscale-host npm run pi:deploy\n# Or serverless cloud browser:\nnpx convex env set --prod KERNEL_API_KEY "your-kernel-key"`,
        note: 'Full deployment runbook in docs/SELF_HOSTING.md on GitHub.',
      },
    ],
  },
}

const FAQS = [
  {
    q: 'Is Juniper safe to use with my university SSO and MFA?',
    a: 'Yes — Juniper is single-user and self-hosted by design. Your Microsoft SSO cookies stay strictly inside your own machine (or your private Kernel profile) and sync only into your own personal Convex database. Nothing is ever shared centrally or scraped on behalf of other students.',
  },
  {
    q: 'How does Juniper actually integrate with ChatGPT Dots?',
    a: 'ChatGPT Dots connect to external software via Remote MCP Servers, Apps SDK widgets, and MCP Events (SEP-3415). Juniper serves a Streamable HTTP MCP server at /mcp with 8 read/write tools (including save_study_note and create_custom_deadline), 3 inline Skybridge widgets (text/html+skybridge), and 4 proactive events (lecture.synced, announcement.posted, deadline.due_soon, grade.released) that wake your Dot when something changes in Minerva or Panopto.',
  },
  {
    q: 'Does it work if I am not at the University of Leeds?',
    a: 'Yes! Any university running Blackboard Ultra + Panopto works by setting MINERVA_BASE_URL, PANOPTO_BASE_URL, and VITE_UNIVERSITY_NAME in .env.local. Students on Canvas, Moodle, or custom portals can also import local folders of .vtt/.srt transcripts, PDFs, and .ics calendars via `npm run sync:import`.',
  },
  {
    q: 'Do I need an OpenAI API key or ChatGPT Dots to use Juniper?',
    a: 'No. The core workspace (Material Design 3 dashboard, Minerva + Panopto sync, transcript reader, gradebook, deadline auto-status, and full-text Convex search) runs 100% free without an OpenAI key. Adding OPENAI_API_KEY and connecting ChatGPT Dots unlocks all four AI layers.',
  },
  {
    q: 'What is at juniper.cydev.cfd/c?',
    a: '`/c` is the password-protected personal Juniper workspace (with `/c/planner`, `/c/grades`, `/c/library`, `/c/sync`, module pages, and lecture readers). Keeping `/` as a public open-source overview lets anyone explore how Juniper works and self-host their own copy without hitting a lock screen.',
  },
]

function CopyBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="relative group">
      <pre className="j-code bg-[var(--md-inverse-surface)] text-[var(--md-inverse-on-surface)] font-mono text-xs leading-relaxed px-4 py-3.5 pr-20 rounded-2xl overflow-x-auto">
        {code}
      </pre>
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(code)
          setCopied(true)
          setTimeout(() => setCopied(false), 1800)
        }}
        className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full text-[11px] font-mono bg-white/10 hover:bg-white/20 text-[var(--md-inverse-on-surface)] inline-flex items-center gap-1 transition-colors"
      >
        {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
        <span>{copied ? 'Copied' : 'Copy'}</span>
      </button>
    </div>
  )
}

function ChapterRail({ active }: { active: number }) {
  const items = [
    { n: '01', label: 'Sync', href: '#sync' },
    { n: '02', label: 'Dots & MCP', href: '#dots' },
    { n: '03', label: 'Ask & Enrich', href: '#openai' },
    { n: '04', label: 'Viva & Agents', href: '#viva' },
    { n: '05', label: 'Self-Host', href: '#self-host' },
  ]
  return (
    <div className="flex items-center gap-2 text-[11px] font-mono text-[var(--md-on-surface-variant)]">
      {items.map((item, idx) => (
        <a
          key={item.n}
          href={item.href}
          className={`inline-flex items-center gap-1.5 transition-colors ${
            idx + 1 === active
              ? 'text-[var(--md-primary)] font-semibold'
              : 'opacity-55 hover:opacity-100'
          }`}
        >
          <span
            className={`h-1.5 rounded-full transition-all ${
              idx + 1 === active
                ? 'w-5 bg-[var(--md-primary)]'
                : 'w-1.5 bg-[var(--md-outline)]'
            }`}
          />
          {idx + 1 === active && (
            <span>
              {item.n} · {item.label}
            </span>
          )}
        </a>
      ))}
    </div>
  )
}

function ShowcaseLandingPage() {
  const { theme, toggleTheme } = useTheme()
  const [previewTab, setPreviewTab] = useState<PreviewTab>('workspace')
  const [setupTab, setSetupTab] = useState<SetupTab>('demo')
  const [openFaq, setOpenFaq] = useState<number | null>(0)

  return (
    <div className="j-hero-wash min-h-screen text-[var(--md-on-surface)] selection:bg-[var(--md-primary-container)] selection:text-[var(--md-on-primary-container)]">
      {/* Quiet Sticky Editorial Nav */}
      <header className="sticky top-0 z-40 backdrop-blur-md bg-[var(--md-surface)]/85 border-b border-[var(--md-outline-variant)]/40 dark:border-[var(--j-hairline)]">
        <div className="max-w-[1140px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <a href="#top" className="inline-flex items-center gap-2.5 group">
            <span className="w-9 h-9 rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center transition-transform group-hover:scale-105">
              <Sprout className="w-[18px] h-[18px]" />
            </span>
            <span className="font-editorial text-2xl font-medium tracking-tight">
              Juniper
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm text-[var(--md-on-surface-variant)]">
            <a href="#preview" className="hover:text-[var(--md-on-surface)] transition-colors">
              Preview
            </a>
            <a href="#dots" className="hover:text-[var(--md-on-surface)] transition-colors">
              ChatGPT Dots
            </a>
            <a href="#openai" className="hover:text-[var(--md-on-surface)] transition-colors">
              OpenAI Stack
            </a>
            <a href="#self-host" className="hover:text-[var(--md-on-surface)] transition-colors">
              Self-Host
            </a>
            <a href="#faq" className="hover:text-[var(--md-on-surface)] transition-colors">
              Questions
            </a>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[var(--md-on-surface)] transition-colors inline-flex items-center gap-1"
            >
              <span>GitHub</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container-high)] transition-colors"
              title={theme === 'dark' ? 'Switch to light paper mode' : 'Switch to Conifer at night'}
              aria-label="Toggle color theme"
            >
              {theme === 'dark' ? (
                <Sun className="w-[18px] h-[18px]" />
              ) : (
                <Moon className="w-[18px] h-[18px]" />
              )}
            </button>
            <Link
              to="/c"
              className="md-btn-tonal h-9 px-3.5 text-xs inline-flex items-center gap-1.5"
              title="Open personal Juniper instance"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Workspace /c</span>
            </Link>
          </div>
        </div>
      </header>

      <main id="top" className="max-w-[1140px] mx-auto px-5 sm:px-8">
        {/* Hero */}
        <section className="pt-14 sm:pt-20 pb-12 sm:pb-16 text-center max-w-3xl mx-auto space-y-6">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] text-xs font-medium">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Open-Source Academic OS · University of Leeds · Built for OpenAI &amp; Dots</span>
          </div>

          <h1 className="font-editorial text-4xl sm:text-6xl leading-[1.06] font-normal text-[var(--md-on-surface)]">
            A calm workspace for your degree — and a{' '}
            <em className="italic text-[var(--md-primary)]">live brain</em> for your ChatGPT Dot.
          </h1>

          <p className="text-base sm:text-lg text-[var(--md-on-surface-variant)] leading-relaxed max-w-2xl mx-auto">
            Juniper deterministically syncs <strong>Minerva (Blackboard Ultra)</strong> and{' '}
            <strong>Panopto</strong> into your own private Convex workspace, then connects every
            transcript, slide deck, grade, and deadline to <strong>ChatGPT Dots</strong>,{' '}
            <strong>Responses API + File Search</strong>, <strong>Realtime Voice Viva</strong>, and{' '}
            <strong>@openai/agents</strong>.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <a
              href="#self-host"
              className="md-btn-filled h-12 px-6 text-sm inline-flex items-center gap-2"
            >
              <Terminal className="w-4 h-4" />
              <span>Self-host in 2 minutes</span>
            </a>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="md-btn-outlined h-12 px-6 text-sm inline-flex items-center gap-2"
            >
              <span>Explore on GitHub</span>
              <ArrowUpRight className="w-4 h-4" />
            </a>
            <Link
              to="/c"
              className="md-btn-text h-12 px-5 text-sm inline-flex items-center gap-1.5"
            >
              <span>Personal instance (/c)</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </section>

        {/* Interactive App Window Showcase ("How Juniper Looks") */}
        <section id="preview" className="pb-20 sm:pb-28 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="md-segmented flex-wrap">
              {(
                [
                  ['workspace', 'Today Workspace', Sprout],
                  ['transcript', 'Lecture & Exam Hints', FileText],
                  ['dots', 'ChatGPT Dot + Skybridge', Radio],
                  ['viva', 'Realtime Viva & Agents', Mic],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  data-active={previewTab === id}
                  onClick={() => setPreviewTab(id)}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="md-btn-tonal px-3.5 py-2 text-xs inline-flex items-center gap-1.5 self-start sm:self-auto"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>
                {theme === 'dark' ? 'Previewing Conifer at night' : 'Preview Conifer at night'}
              </span>
            </button>
          </div>

          {/* Browser Chrome Frame */}
          <div className="md-card-elevated rounded-[28px] overflow-hidden border border-[var(--md-outline-variant)]/50 dark:border-[var(--j-hairline-strong)]">
            <div className="h-11 px-4 flex items-center justify-between bg-[var(--md-surface-container-low)] border-b border-[var(--md-outline-variant)]/40 dark:border-[var(--j-hairline)]">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--md-outline)]/40" />
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--md-outline)]/40" />
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--md-outline)]/40" />
              </div>
              <div className="text-[11px] font-mono text-[var(--md-on-surface-variant)] px-3 py-1 rounded-full bg-[var(--md-surface-container-lowest)]">
                {previewTab === 'workspace' && 'juniper.cydev.cfd/c'}
                {previewTab === 'transcript' && 'juniper.cydev.cfd/c/lectures/comp3611-l08'}
                {previewTab === 'dots' && 'chatgpt.com/dots · connected to juniper /mcp'}
                {previewTab === 'viva' && 'juniper.cydev.cfd/c/planner · Realtime & @openai/agents'}
              </div>
              <div className="text-[11px] font-mono text-[var(--md-primary)] hidden sm:block">
                Material Design 3
              </div>
            </div>

            <div className="p-5 sm:p-7 bg-[var(--md-surface)]">
              {previewTab === 'workspace' && <PreviewWorkspace />}
              {previewTab === 'transcript' && <PreviewTranscript />}
              {previewTab === 'dots' && <PreviewDots />}
              {previewTab === 'viva' && <PreviewVivaAndAgents />}
            </div>
          </div>
        </section>

        {/* Chapter 01 — Deterministic Sync */}
        <section
          id="sync"
          className="py-16 sm:py-20 border-t border-[var(--md-outline-variant)]/40 dark:border-[var(--j-hairline)] grid grid-cols-1 lg:grid-cols-12 gap-10 items-start"
        >
          <div className="lg:col-span-5 space-y-4">
            <ChapterRail active={1} />
            <h2 className="font-editorial text-3xl sm:text-5xl leading-[1.08] font-normal">
              Minerva and Panopto,{' '}
              <span className="text-[var(--md-on-surface-variant)]">quietly in sync.</span>
            </h2>
            <p className="text-sm sm:text-base text-[var(--md-on-surface-variant)] leading-relaxed">
              No brittle browser extensions or manual downloads. Juniper runs a deterministic
              Playwright sync against Blackboard Ultra and Panopto — locally on your laptop, on a
              £30 Raspberry/Orange Pi over Tailscale, or in a serverless Kernel Cloud Browser.
            </p>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FeatureTile
              icon={FileText}
              title="UK Panopto Transcripts"
              body="Pulls timestamped SRT/VTT/JSON captions for every enrolled module with live in-transcript search and Timestamped vs. Clean Prose reading modes."
            />
            <FeatureTile
              icon={Layers}
              title="Deduplicated Slides & PDFs"
              body="Recursively scrapes Minerva Ultra content folders and deduplicates attachments via SHA-256 content hashes into Convex File Storage."
            />
            <FeatureTile
              icon={GraduationCap}
              title="Gradebook-Derived Deadlines"
              body="Cross-references Minerva calendar items with your live gradebook so submitted and graded coursework marks itself done automatically."
            />
            <FeatureTile
              icon={Server}
              title="Single-User Privacy"
              body="Your Microsoft SSO cookies never touch a third-party server. Everything runs in your own Convex deployment behind an optional M3 password lock screen."
            />
          </div>
        </section>

        {/* Chapter 02 — ChatGPT Dots + Remote MCP */}
        <section
          id="dots"
          className="py-16 sm:py-20 border-t border-[var(--md-outline-variant)]/40 dark:border-[var(--j-hairline)] space-y-10"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-7 space-y-4">
              <ChapterRail active={2} />
              <h2 className="font-editorial text-3xl sm:text-5xl leading-[1.08] font-normal">
                Built natively for{' '}
                <em className="italic text-[var(--md-primary)]">ChatGPT Dots.</em>
              </h2>
              <p className="text-sm sm:text-base text-[var(--md-on-surface-variant)] leading-relaxed max-w-2xl">
                ChatGPT Dots stay awake in the background on their own cloud computer. Juniper turns
                your university portal into a first-class <strong>Remote MCP Server</strong> with{' '}
                <strong>Apps SDK Skybridge widgets</strong> and{' '}
                <strong>SEP-3415 MCP Events</strong> so your Dot reacts the moment a lecture,
                announcement, or mark drops.
              </p>
            </div>
            <div className="lg:col-span-5 flex lg:justify-end">
              <a
                href={`${GITHUB_URL}/blob/main/docs/CHATGPT_DOTS_SETUP.md`}
                target="_blank"
                rel="noreferrer"
                className="md-btn-tonal px-5 py-3 text-xs inline-flex items-center gap-2"
              >
                <Radio className="w-4 h-4" />
                <span>Read full ChatGPT Dots guide</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md-card p-6 space-y-3">
              <div className="text-xs font-mono font-semibold text-[var(--md-primary)]">
                8 READ &amp; WRITE MCP TOOLS
              </div>
              <h3 className="font-display text-lg font-semibold">Two-way workspace memory</h3>
              <p className="text-xs text-[var(--md-on-surface-variant)] leading-relaxed">
                Your Dot reads modules, transcripts, grades, announcements, and deadlines — and
                writes back directly via <code className="font-mono">save_study_note</code> and{' '}
                <code className="font-mono">create_custom_deadline</code>.
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[
                  'list_modules',
                  'get_upcoming_deadlines',
                  'search_lectures',
                  'save_study_note',
                  'create_custom_deadline',
                ].map((t) => (
                  <span
                    key={t}
                    className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[var(--md-surface-container-lowest)] text-[var(--md-on-surface)]"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>

            <div className="md-card p-6 space-y-3">
              <div className="text-xs font-mono font-semibold text-[var(--md-primary)]">
                SEP-3415 MCP EVENTS
              </div>
              <h3 className="font-display text-lg font-semibold">Proactive background triggers</h3>
              <p className="text-xs text-[var(--md-on-surface-variant)] leading-relaxed">
                Supports <code className="font-mono">events/list</code>,{' '}
                <code className="font-mono">events/subscribe</code>,{' '}
                <code className="font-mono">events/poll</code>, and HMAC-SHA256 signed webhooks
                fired straight from Minerva/Panopto sync and a daily 08:00 UTC urgency cron.
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[
                  'lecture.synced',
                  'announcement.posted',
                  'deadline.due_soon',
                  'grade.released',
                ].map((e) => (
                  <span
                    key={e}
                    className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)]"
                  >
                    {e}
                  </span>
                ))}
              </div>
            </div>

            <div className="md-card p-6 space-y-3">
              <div className="text-xs font-mono font-semibold text-[var(--md-primary)]">
                APPS SDK SKYBRIDGE WIDGETS
              </div>
              <h3 className="font-display text-lg font-semibold">Inline M3 cards in ChatGPT</h3>
              <p className="text-xs text-[var(--md-on-surface-variant)] leading-relaxed">
                Read tools declare <code className="font-mono">openai/outputTemplate</code> URIs
                served as <code className="font-mono">text/html+skybridge</code> so ChatGPT and
                Dots render Juniper&apos;s deadlines, gradebook, and module cards natively in chat.
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {['juniper-deadlines.html', 'juniper-grades.html', 'juniper-overview.html'].map(
                  (w) => (
                    <span
                      key={w}
                      className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]"
                    >
                      {w}
                    </span>
                  ),
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Chapter 03 & 04 — Full 4-Layer OpenAI Platform Stack */}
        <section
          id="openai"
          className="py-16 sm:py-20 border-t border-[var(--md-outline-variant)]/40 dark:border-[var(--j-hairline)] space-y-10"
        >
          <div className="max-w-2xl space-y-4">
            <ChapterRail active={3} />
            <h2 className="font-editorial text-3xl sm:text-5xl leading-[1.08] font-normal">
              Four OpenAI layers,{' '}
              <span className="text-[var(--md-on-surface-variant)]">
                one grounded study loop.
              </span>
            </h2>
            <p className="text-sm sm:text-base text-[var(--md-on-surface-variant)] leading-relaxed">
              Every AI interaction in Juniper is grounded strictly in your actual enrolled lectures,
              PDF slides, grades, and deadlines — never generic textbook guesses.
            </p>
          </div>

          <div id="viva" className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="md-card p-6 sm:p-7 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-mono font-semibold text-[var(--md-primary)]">
                  <Sparkles className="w-4 h-4" />
                  <span>LAYER 2 · RESPONSES API + FILE SEARCH</span>
                </span>
                <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[var(--md-surface-container-lowest)] text-[var(--md-on-surface-variant)]">
                  gpt-6.2-sol · gpt-6-luna
                </span>
              </div>
              <h3 className="font-display text-xl font-semibold">
                Auto-enriched lectures &amp; Ask Juniper
              </h3>
              <p className="text-xs sm:text-sm text-[var(--md-on-surface-variant)] leading-relaxed">
                New Panopto transcripts are automatically parsed with strict JSON Schema Structured
                Outputs into summaries, topics, and <strong>timestamped exam hints</strong>. Sync
                all transcripts &amp; PDFs to an OpenAI Vector Store for cross-module{' '}
                <code className="font-mono">file_search</code> answers with clickable{' '}
                <code className="font-mono">@MM:SS</code> citations.
              </p>
            </div>

            <div className="md-card p-6 sm:p-7 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-mono font-semibold text-[var(--md-primary)]">
                  <Mic className="w-4 h-4" />
                  <span>LAYER 3 · REALTIME API (WEBRTC)</span>
                </span>
                <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[var(--md-surface-container-lowest)] text-[var(--md-on-surface-variant)]">
                  gpt-realtime-2.1
                </span>
              </div>
              <h3 className="font-display text-xl font-semibold">
                Live spoken Viva &amp; oral exam coach
              </h3>
              <p className="text-xs sm:text-sm text-[var(--md-on-surface-variant)] leading-relaxed">
                Mints an ephemeral client secret (<code className="font-mono">/v1/realtime/client_secrets</code>)
                and opens a low-latency browser WebRTC audio session grounded in your lecture.
                Interrupt anytime; concepts you miss trigger live{' '}
                <code className="font-mono">log_weak_topic</code> tool calls appended straight to
                your study notes.
              </p>
            </div>

            <div className="md-card p-6 sm:p-7 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-mono font-semibold text-[var(--md-primary)]">
                  <Bot className="w-4 h-4" />
                  <span>LAYER 4 · OPENAI AGENTS SDK</span>
                </span>
                <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[var(--md-surface-container-lowest)] text-[var(--md-on-surface-variant)]">
                  @openai/agents + zod
                </span>
              </div>
              <h3 className="font-display text-xl font-semibold">
                3-Agent Revision Schedule Architect
              </h3>
              <p className="text-xs sm:text-sm text-[var(--md-on-surface-variant)] leading-relaxed">
                <strong>DeadlineTriageAgent</strong> ranks assessment urgency and grade risk →{' '}
                <strong>LectureGapAgent</strong> maps high-yield exam hints and un-noted lectures →{' '}
                <strong>RevisionArchitectAgent</strong> outputs a structured multi-day plan you can
                commit straight into your Planner in one click.
              </p>
            </div>

            <div className="md-card p-6 sm:p-7 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-mono font-semibold text-[var(--md-primary)]">
                  <Database className="w-4 h-4" />
                  <span>OPEN ARCHITECTURE · BRING YOUR OWN KEYS</span>
                </span>
                <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[var(--md-surface-container-lowest)] text-[var(--md-on-surface-variant)]">
                  Zero lock-in
                </span>
              </div>
              <h3 className="font-display text-xl font-semibold">
                Raw Markdown &amp; JSON feed included
              </h3>
              <p className="text-xs sm:text-sm text-[var(--md-on-surface-variant)] leading-relaxed">
                Alongside <code className="font-mono">/mcp</code>, Juniper keeps{' '}
                <code className="font-mono">GET /api/context</code> and one-click Markdown exports
                so Codex CLI, Claude, Cursor, or custom scripts can read your entire semester
                without friction.
              </p>
            </div>
          </div>
        </section>

        {/* Chapter 05 — Interactive Self-Hosting Guide */}
        <section
          id="self-host"
          className="py-16 sm:py-20 border-t border-[var(--md-outline-variant)]/40 dark:border-[var(--j-hairline)] space-y-8"
        >
          <div className="max-w-2xl space-y-4">
            <ChapterRail active={5} />
            <h2 className="font-editorial text-3xl sm:text-5xl leading-[1.08] font-normal">
              Run your own Juniper{' '}
              <span className="text-[var(--md-on-surface-variant)]">in minutes.</span>
            </h2>
            <p className="text-sm sm:text-base text-[var(--md-on-surface-variant)] leading-relaxed">
              Start in local demo mode in two minutes, then layer on Minerva + Panopto sync,
              OpenAI, ChatGPT Dots, and always-on cloud hosting whenever you&apos;re ready.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                ['demo', '01 · Demo (2 min)'],
                ['sync', '02 · Minerva & Panopto Sync'],
                ['openai', '03 · OpenAI & ChatGPT Dots'],
                ['cloud', '04 · Vercel & Always-On'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSetupTab(id)}
                className={`h-10 px-4 rounded-full text-xs sm:text-sm font-medium transition-colors ${
                  setupTab === id
                    ? 'bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] font-semibold'
                    : 'bg-[var(--md-surface-container-low)] text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="md-card p-6 sm:p-8 space-y-6">
            <div className="space-y-1.5">
              <span className="inline-block text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
                {SETUP_TABS[setupTab].badge}
              </span>
              <h3 className="font-display text-2xl font-semibold">
                {SETUP_TABS[setupTab].title}
              </h3>
              <p className="text-sm text-[var(--md-on-surface-variant)] max-w-2xl">
                {SETUP_TABS[setupTab].subtitle}
              </p>
            </div>

            <div className="space-y-4">
              {SETUP_TABS[setupTab].steps.map((step) => (
                <div key={step.label} className="space-y-2">
                  <div className="text-xs font-semibold text-[var(--md-on-surface)]">
                    {step.label}
                  </div>
                  <CopyBlock code={step.code} />
                  <p className="text-xs text-[var(--md-on-surface-variant)]">{step.note}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Questions / FAQ */}
        <section
          id="faq"
          className="py-16 sm:py-20 border-t border-[var(--md-outline-variant)]/40 dark:border-[var(--j-hairline)] grid grid-cols-1 lg:grid-cols-12 gap-10 items-start"
        >
          <div className="lg:col-span-4 space-y-3">
            <div className="text-xs font-mono uppercase tracking-wider text-[var(--md-primary)]">
              Questions
            </div>
            <h2 className="font-editorial text-3xl sm:text-4xl font-normal leading-tight">
              Everything you might ask before cloning.
            </h2>
            <p className="text-sm text-[var(--md-on-surface-variant)] leading-relaxed">
              Full MCP reference, environment variable tables, and non-Leeds presets live in the
              GitHub repository.
            </p>
          </div>

          <div className="lg:col-span-8 space-y-2.5">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx
              return (
                <div key={item.q} className="md-card overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full p-5 flex items-center justify-between gap-4 text-left"
                  >
                    <span className="font-medium text-sm sm:text-[15px] text-[var(--md-on-surface)]">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[var(--md-on-surface-variant)] shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-5 text-xs sm:text-sm text-[var(--md-on-surface-variant)] leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>

        {/* Closing Editorial Banner */}
        <section className="py-12 pb-20">
          <div className="j-feature-card rounded-[28px] p-8 sm:p-10 bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <h2 className="font-editorial text-3xl sm:text-4xl font-normal leading-tight">
                Own your lectures, deadlines, and AI study context.
              </h2>
              <p className="text-sm opacity-90 dark:text-[var(--md-on-surface-variant)] dark:opacity-100">
                MIT-licensed, built at the University of Leeds with TanStack Start, Convex,
                Material Design 3, and the OpenAI Platform.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noreferrer"
                className="md-btn-filled px-5 py-3 text-sm inline-flex items-center gap-2"
              >
                <span>Star &amp; clone on GitHub</span>
                <ArrowUpRight className="w-4 h-4" />
              </a>
              <Link
                to="/c"
                className="px-5 py-3 rounded-full text-sm font-medium bg-[var(--md-surface-container-lowest)]/85 text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-lowest)] inline-flex items-center gap-1.5 transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Open /c</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--md-outline-variant)]/40 dark:border-[var(--j-hairline)]">
        <div className="max-w-[1140px] mx-auto px-5 sm:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[var(--md-on-surface-variant)]">
          <div className="inline-flex items-center gap-2">
            <Sprout className="w-4 h-4 text-[var(--md-primary)]" />
            <span>Juniper · Open-Source MIT License</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="hover:underline">
              GitHub
            </a>
            <a
              href={`${GITHUB_URL}/blob/main/docs/CHATGPT_DOTS_SETUP.md`}
              target="_blank"
              rel="noreferrer"
              className="hover:underline"
            >
              ChatGPT Dots Guide
            </a>
            <a
              href={`${GITHUB_URL}/blob/main/docs/SELF_HOSTING.md`}
              target="_blank"
              rel="noreferrer"
              className="hover:underline"
            >
              Self-Hosting Docs
            </a>
            <Link to="/c" className="hover:underline font-mono">
              /c
            </Link>
          </div>
        </div>
      </footer>
    </div>
  )
}

function FeatureTile({
  icon: Icon,
  title,
  body,
}: {
  icon: typeof FileText
  title: string
  body: string
}) {
  return (
    <div className="md-card p-5 space-y-2.5">
      <div className="w-9 h-9 rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center">
        <Icon className="w-4 h-4" />
      </div>
      <h3 className="font-display text-base font-semibold text-[var(--md-on-surface)]">
        {title}
      </h3>
      <p className="text-xs text-[var(--md-on-surface-variant)] leading-relaxed">{body}</p>
    </div>
  )
}

/* ---------- High-Craft Live Interactive UI Previews ---------- */

function PreviewWorkspace() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Mini M3 Sidebar */}
      <div className="lg:col-span-3 md-card p-3.5 space-y-3 hidden lg:block">
        <div className="flex items-center gap-2.5 px-2 pt-1">
          <span className="w-8 h-8 rounded-xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center">
            <Sprout className="w-4 h-4" />
          </span>
          <div>
            <div className="text-sm font-semibold leading-none">Juniper</div>
            <div className="text-[10px] font-mono text-[var(--md-on-surface-variant)] mt-0.5">
              Leeds · Minerva
            </div>
          </div>
        </div>
        <div className="space-y-1 text-xs">
          {[
            ['Home', true],
            ['Planner', false],
            ['Grades', false],
            ['Library', false],
            ['Sync & Dots', false],
          ].map(([label, active]) => (
            <div
              key={String(label)}
              className={`px-3 py-2 rounded-full ${
                active
                  ? 'bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] font-semibold'
                  : 'text-[var(--md-on-surface-variant)]'
              }`}
            >
              {String(label)}
            </div>
          ))}
        </div>
        <div className="pt-2 border-t border-[var(--md-outline-variant)]/40 text-[11px] font-mono px-2 text-[var(--md-primary)] flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[var(--md-primary)]" />
          <span>Minerva synced · 07:30</span>
        </div>
      </div>

      {/* Main Preview Canvas */}
      <div className="lg:col-span-9 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="inline-block text-[11px] px-2.5 py-0.5 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] font-medium">
              University of Leeds · 2026/27
            </span>
            <div className="font-display text-2xl sm:text-3xl font-semibold mt-1.5">
              Today in Juniper
            </div>
          </div>
          <div className="md-searchbar h-9 px-3.5 inline-flex items-center gap-2 text-xs text-[var(--md-on-surface-variant)]">
            <Search className="w-3.5 h-3.5" />
            <span>Search 47 transcripts &amp; 191 slides…</span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            ['Active modules', '4', 'var(--md-primary-container)', 'var(--md-on-primary-container)'],
            ['Transcripts', '47', 'var(--md-tertiary-container)', 'var(--md-on-tertiary-container)'],
            ['Slides & files', '191', 'var(--md-secondary-container)', 'var(--md-on-secondary-container)'],
            ['Open deadlines', '3', 'var(--md-warning-container)', 'var(--md-on-warning-container)'],
          ].map(([label, val, bg, fg]) => (
            <div
              key={label}
              className="rounded-2xl p-3.5"
              style={{ backgroundColor: bg, color: fg }}
            >
              <div className="text-[11px] opacity-80">{label}</div>
              <div className="font-display text-2xl font-semibold mt-1">{val}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            {
              code: 'COMP3811',
              name: 'Computer Graphics',
              color: '#1F4E3D',
              meta: '14 transcripts · 38 files',
              due: 'CW2 PBR Renderer · 4d left',
            },
            {
              code: 'COMP3611',
              name: 'Machine Learning',
              color: '#2E5A88',
              meta: '16 transcripts · 52 files',
              due: 'Problem Sheet 4 · 48h left',
            },
          ].map((m) => (
            <div key={m.code} className="md-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-[var(--md-surface-container-lowest)]">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: m.color }} />
                  {m.code}
                </span>
                <span className="text-[11px] font-mono text-[var(--md-on-surface-variant)]">
                  {m.meta}
                </span>
              </div>
              <div className="font-display text-lg font-semibold">{m.name}</div>
              <div className="text-xs px-3 py-2 rounded-xl bg-[var(--md-surface-container-lowest)] flex items-center justify-between">
                <span className="font-medium truncate">{m.due.split(' · ')[0]}</span>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-[var(--md-warning-container)] text-[var(--md-on-warning-container)]">
                  {m.due.split(' · ')[1]}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function PreviewTranscript() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-7 space-y-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <span className="px-2.5 py-0.5 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] font-semibold">
              COMP3611
            </span>
            <span className="text-[var(--md-on-surface-variant)]">Week 8 · 54m</span>
          </div>
          <div className="font-display text-2xl font-semibold">
            Lecture 08 — Kernel Methods, Dual Form &amp; SVMs
          </div>
        </div>

        <div className="md-card p-4 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <Lightbulb className="w-4 h-4 text-[var(--md-warning)]" />
            <span>AI-Extracted Exam Hints (Responses API)</span>
          </div>
          <div className="p-3 rounded-2xl bg-[var(--md-surface-container-lowest)] flex items-start gap-2.5 text-xs">
            <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)] shrink-0">
              34:10
            </span>
            <div>
              <span className="uppercase font-mono text-[10px] text-[var(--md-primary)] font-semibold">
                EXAM
              </span>
              <p className="mt-0.5">
                Show via complementary slackness why αᵢ &gt; 0 holds strictly for support vectors on
                the margin boundary.
              </p>
            </div>
          </div>
        </div>

        <div className="md-card-elevated p-4 space-y-3 text-xs leading-relaxed">
          {[
            [
              '19:40',
              'When we move to the Lagrangian dual, training inputs only appear as inner products xᵢᵀxⱼ — unlocking the kernel trick.',
            ],
            [
              '34:10',
              'Notice for the January exam: by complementary slackness, αᵢ is strictly positive only on the margin boundary.',
            ],
          ].map(([ts, line]) => (
            <div key={ts} className="grid grid-cols-[56px_1fr] gap-3 items-baseline">
              <span className="font-mono text-[11px] text-center py-0.5 rounded-full bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)]">
                {ts}
              </span>
              <span>{line}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="lg:col-span-5 md-card p-5 space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="inline-flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="w-4 h-4 text-[var(--md-primary)]" />
            <span>Ask Juniper</span>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[var(--md-surface-container-lowest)] text-[var(--md-on-surface-variant)]">
            File Search + gpt-6.2-sol
          </span>
        </div>
        <div className="p-3 rounded-2xl bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] text-xs">
          &ldquo;What did Prof. Hogg flag for the January exam in SVMs?&rdquo;
        </div>
        <div className="p-3.5 rounded-2xl bg-[var(--md-surface-container-lowest)] text-xs leading-relaxed space-y-2.5">
          <p>
            In <strong>COMP3611 Lecture 08</strong>, Prof. Hogg explicitly flagged{' '}
            <strong>complementary slackness</strong>: removing any non-support vector leaves the
            decision boundary unchanged because only boundary points have αᵢ &gt; 0.
          </p>
          <div className="flex flex-wrap gap-1.5 font-mono text-[10.5px]">
            <span className="px-2 py-0.5 rounded-full bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)]">
              COMP3611 · @34:10
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[var(--md-surface-container-high)]">
              COMP3611_W08_SVMs.pdf
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

function PreviewDots() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-5 md-card p-5 space-y-3">
        <div className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-[var(--md-primary)]">
          <BellRing className="w-4 h-4" />
          <span>1. JUNIPER FIRES MCP EVENT</span>
        </div>
        <pre className="j-code bg-[var(--md-inverse-surface)] text-[var(--md-inverse-on-surface)] font-mono text-[11px] p-3.5 rounded-2xl overflow-x-auto leading-relaxed">
{`POST /webhook (X-MCP-Signature: sha256=...)
{
  "method": "notifications/event",
  "params": {
    "event": "juniper.lecture.synced",
    "payload": {
      "moduleCode": "COMP3611",
      "title": "Lecture 08 — SVMs & Kernels",
      "wordCount": 6840
    }
  }
}`}
        </pre>
        <div className="text-xs text-[var(--md-on-surface-variant)]">
          Triggered automatically right after the 07:30 Minerva &amp; Panopto sync completes.
        </div>
      </div>

      <div className="lg:col-span-7 md-card p-5 space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="inline-flex items-center gap-2 text-xs font-semibold">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--md-primary)] animate-pulse" />
            <span>2. ChatGPT Dot Wakes Up &amp; Renders Skybridge Widget</span>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
            text/html+skybridge
          </span>
        </div>

        <p className="text-xs text-[var(--md-on-surface)] leading-relaxed">
          I read your newly synced <strong>COMP3611 Lecture 08</strong> transcript and appended 3
          timestamped exam hints directly into your Juniper study notes via{' '}
          <code className="font-mono text-[11px]">save_study_note</code>. Here&apos;s what&apos;s
          due next:
        </p>

        {/* Simulated Skybridge Widget */}
        <div className="rounded-2xl p-4 bg-[var(--md-surface-container-lowest)] border border-[var(--md-outline-variant)]/50 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[var(--md-primary)]" />
              <span>Juniper · Upcoming Deadlines</span>
            </span>
            <span className="font-mono text-[10.5px] px-2 py-0.5 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
              2 open
            </span>
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="p-2.5 rounded-xl bg-[var(--md-surface)] flex items-center justify-between gap-2">
              <div>
                <div className="font-semibold">Problem Sheet 4 — SVM Dual &amp; Kernel Proofs</div>
                <div className="text-[11px] text-[var(--md-on-surface-variant)]">
                  COMP3611 · lab · 10%
                </div>
              </div>
              <span className="font-mono text-[10.5px] px-2 py-0.5 rounded-full bg-[var(--md-warning-container)] text-[var(--md-on-warning-container)]">
                48h left
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-[var(--md-surface)] flex items-center justify-between gap-2">
              <div>
                <div className="font-semibold">Coursework 2 — PBR &amp; Shadow Mapping</div>
                <div className="text-[11px] text-[var(--md-on-surface-variant)]">
                  COMP3811 · assignment · 35%
                </div>
              </div>
              <span className="font-mono text-[10.5px] px-2 py-0.5 rounded-full bg-[var(--md-surface-container)]">
                4d left
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function PreviewVivaAndAgents() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Realtime Viva Preview */}
      <div className="lg:col-span-6 md-card p-5 space-y-3.5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-[var(--md-primary)]">
            <Mic className="w-3.5 h-3.5" />
            <span>REALTIME API · WEBRTC VIVA</span>
          </span>
          <span className="text-[10.5px] font-mono px-2 py-0.5 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
            gpt-realtime-2.1 · Live
          </span>
        </div>

        <div className="space-y-2 text-xs">
          <div className="p-3 rounded-2xl bg-[var(--md-surface-container-lowest)]">
            <div className="text-[10px] font-mono uppercase opacity-65 mb-0.5">Juniper Examiner</div>
            In Lecture 07, why does Dr. Billeter warn you to convert sRGB textures to linear space
            before evaluating the Cook-Torrance BRDF?
          </div>
          <div className="p-3 rounded-2xl bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] ml-6">
            <div className="text-[10px] font-mono uppercase opacity-65 mb-0.5">You (Voice)</div>
            Because lighting math is linear, and sRGB is gamma-encoded — otherwise specular
            highlights look washed out.
          </div>
        </div>

        <div className="p-3 rounded-2xl bg-[var(--md-warning-container)]/70 text-[var(--md-on-warning-container)] text-xs">
          <span className="font-mono text-[10.5px] font-semibold">
            tool_call: log_weak_topic →
          </span>{' '}
          Logged <strong>F0 metallic workflow remapping</strong> to COMP3811 Lecture 07 notes.
        </div>
      </div>

      {/* @openai/agents Multi-Agent Planner Preview */}
      <div className="lg:col-span-6 md-card p-5 space-y-3.5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-[var(--md-primary)]">
            <Bot className="w-3.5 h-3.5" />
            <span>@OPENAI/AGENTS · 3-STAGE PIPELINE</span>
          </span>
          <span className="text-[10.5px] font-mono px-2 py-0.5 rounded-full bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)]">
            Zod Structured Output
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 text-[11px]">
          {[
            ['1. Triage', 'Ranked COMP3611 PS4 (48h) & COMP3811 CW2 (35%)'],
            ['2. Gap Analyst', 'Mapped Lecture 08 KKT proof & Lecture 07 GGX'],
            ['3. Architect', 'Built 6 focused blocks ready to add to Planner'],
          ].map(([step, desc]) => (
            <div key={step} className="p-2.5 rounded-xl bg-[var(--md-surface-container-lowest)]">
              <div className="font-mono font-semibold text-[var(--md-primary)]">{step}</div>
              <div className="text-[var(--md-on-surface-variant)] mt-1 leading-snug">{desc}</div>
            </div>
          ))}
        </div>

        <div className="p-3.5 rounded-2xl bg-[var(--md-surface-container-lowest)] flex items-center justify-between gap-3 text-xs">
          <div>
            <div className="flex items-center gap-1.5 font-mono text-[10.5px] text-[var(--md-on-surface-variant)]">
              <span className="px-2 py-0.5 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] font-semibold">
                COMP3611
              </span>
              <span>Day 1</span>
            </div>
            <div className="font-semibold mt-1">Derive soft-margin SVM dual &amp; KKT slackness</div>
          </div>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--md-on-surface-variant)] shrink-0">
            <Clock className="w-3 h-3" />
            60m
          </span>
        </div>
      </div>
    </div>
  )
}
