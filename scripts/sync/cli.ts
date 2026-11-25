#!/usr/bin/env tsx
import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline/promises'
import { config as loadEnv } from 'dotenv'
import { chromium } from 'playwright'
import { parseIcalDeadlines } from '../../src/lib/parsers'
import { scanLocalDirectory } from './local-import'
import { scrapeMinerva } from './minerva'
import { scrapePanopto } from './panopto'
import { installLaunchdSchedule } from './schedule'
import { AuthExpiredError, type SyncPayload } from './types'
import { ConvexSyncClient, pushSyncPayload } from './uploader'

const PROJECT_ROOT = path.resolve(import.meta.dirname, '..', '..')
loadEnv({ path: path.join(PROJECT_ROOT, '.env.local') })
loadEnv({ path: path.join(PROJECT_ROOT, '.env') })

const MINERVA_BASE_URL = process.env.MINERVA_BASE_URL || 'https://minerva.leeds.ac.uk'
const PANOPTO_BASE_URL = process.env.PANOPTO_BASE_URL || 'https://leeds.cloud.panopto.eu'
const PROFILE_DIR =
  process.env.JUNIPER_PROFILE_DIR || path.join(os.homedir(), '.juniper', 'browser-profile')
const STORAGE_STATE_PATH = path.join(path.dirname(PROFILE_DIR), 'storage-state.json')
const DATA_DIR = process.env.JUNIPER_DATA_DIR || path.join(PROJECT_ROOT, 'data')

function deriveConvexSiteUrl(): string | undefined {
  if (process.env.CONVEX_SITE_URL) return process.env.CONVEX_SITE_URL
  if (process.env.VITE_CONVEX_SITE_URL) return process.env.VITE_CONVEX_SITE_URL
  if (process.env.VITE_CONVEX_URL?.includes('.convex.cloud')) {
    return process.env.VITE_CONVEX_URL.replace('.convex.cloud', '.convex.site')
  }
  return undefined
}

function notifyMac(title: string, message: string): void {
  if (process.platform !== 'darwin') return
  const safeTitle = title.replace(/"/g, '\\"')
  const safeMsg = message.replace(/"/g, '\\"')
  execFile('osascript', [
    '-e',
    `display notification "${safeMsg}" with title "${safeTitle}"`,
  ])
}

function parseFlags(argv: string[]) {
  const flags = {
    login: false,
    sync: false,
    importDir: undefined as string | undefined,
    ical: process.env.MINERVA_ICAL_URL as string | undefined,
    dryRun: false,
    headed: false,
    skipFiles: false,
    moduleFilter: undefined as string | undefined,
    source: 'playwright' as 'playwright' | 'kernel-cloud',
    installSchedule: false,
    hour: 7,
    minute: 30,
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--login') flags.login = true
    else if (arg === '--sync') flags.sync = true
    else if (arg === '--dry-run') flags.dryRun = true
    else if (arg === '--headed') flags.headed = true
    else if (arg === '--skip-files') flags.skipFiles = true
    else if (arg === '--install-schedule') flags.installSchedule = true
    else if (arg === '--import' && argv[i + 1]) flags.importDir = argv[++i]
    else if (arg === '--ical' && argv[i + 1]) flags.ical = argv[++i]
    else if (arg === '--module' && argv[i + 1]) flags.moduleFilter = argv[++i]
    else if (arg === '--source' && argv[i + 1]) {
      const s = argv[++i]
      if (s === 'kernel-cloud' || s === 'playwright') flags.source = s
    } else if (arg === '--hour' && argv[i + 1]) flags.hour = Number(argv[++i])
    else if (arg === '--minute' && argv[i + 1]) flags.minute = Number(argv[++i])
  }

  if (!flags.login && !flags.importDir && !flags.installSchedule) {
    flags.sync = true
  }
  return flags
}

async function detectLinuxSystemChrome(): Promise<string | undefined> {
  if (process.env.JUNIPER_CHROME_EXECUTABLE) {
    return process.env.JUNIPER_CHROME_EXECUTABLE
  }
  if (process.platform !== 'linux') return undefined
  const candidates = [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ]
  for (const bin of candidates) {
    try {
      await fs.access(bin)
      return bin
    } catch {
      // try next
    }
  }
  return undefined
}

async function runLoginFlow() {
  await fs.mkdir(PROFILE_DIR, { recursive: true })
  console.log(`\nJuniper Login Setup`)
  console.log(`Persistent browser profile: ${PROFILE_DIR}\n`)
  console.log(`1. Sign in to University of Leeds Minerva (${MINERVA_BASE_URL}) with SSO + MFA (check "Stay signed in" if asked).`)
  console.log(`2. Open Panopto (${PANOPTO_BASE_URL}) in the second tab so both cookies are cached.`)
  console.log(`3. Press ENTER in this terminal once both tabs are signed in.\n`)

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    channel: 'chromium',
    headless: false,
    viewport: { width: 1280, height: 840 },
  })

  try {
    const minervaPage = context.pages()[0] ?? (await context.newPage())
    await minervaPage.goto(MINERVA_BASE_URL, { waitUntil: 'domcontentloaded' })
    const panoptoPage = await context.newPage()
    await panoptoPage.goto(PANOPTO_BASE_URL, { waitUntil: 'domcontentloaded' })

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    })
    await rl.question('Press ENTER after signing in to Minerva & Panopto... ')
    rl.close()

    // Also snapshot session cookies (like Blackboard JSESSIONID / BbRouter) so they survive browser restarts
    const state = await context.storageState({ path: STORAGE_STATE_PATH })
    await fs.chmod(STORAGE_STATE_PATH, 0o600).catch(() => undefined)
    const minervaCookies = state.cookies.filter((c) => c.domain.includes('minerva.leeds.ac.uk')).length
    const panoptoCookies = state.cookies.filter((c) => c.domain.includes('panopto')).length
    const msCookies = state.cookies.filter((c) => c.domain.includes('microsoftonline.com')).length
    console.log(
      `Saved Leeds SSO session (${minervaCookies} Minerva, ${panoptoCookies} Panopto, ${msCookies} Microsoft cookies).`,
    )
  } finally {
    await context.close()
  }
}

async function fetchIcalDeadlines(source: string, log: (m: string) => void) {
  let raw: string
  if (/^https?:\/\//i.test(source)) {
    log(`Fetching Minerva iCal feed: ${source}`)
    const res = await fetch(source)
    if (!res.ok) throw new Error(`Failed to fetch iCal (${res.status})`)
    raw = await res.text()
  } else {
    log(`Reading local iCal file: ${source}`)
    raw = await fs.readFile(path.resolve(source), 'utf8')
  }
  const deadlines = parseIcalDeadlines(raw)
  log(`Parsed ${deadlines.length} deadlines from iCal feed`)
  return deadlines
}

async function main() {
  const flags = parseFlags(process.argv.slice(2))
  const runLogs: string[] = []
  const log = (msg: string) => {
    const line = `[${new Date().toISOString()}] ${msg}`
    runLogs.push(line)
    console.log(line)
  }

  if (flags.installSchedule) {
    const { plistPath, loaded } = await installLaunchdSchedule({
      projectRoot: PROJECT_ROOT,
      hour: flags.hour,
      minute: flags.minute,
      loadNow: true,
    })
    console.log(
      `Installed macOS daily sync schedule (${String(flags.hour).padStart(2, '0')}:${String(flags.minute).padStart(2, '0')}): ${plistPath}`,
    )
    console.log(loaded ? 'Loaded into launchd.' : 'Saved plist (non-macOS or not loaded).')
    return
  }

  if (flags.login) {
    await runLoginFlow()
    return
  }

  const convexSiteUrl = deriveConvexSiteUrl()
  const syncToken = process.env.JUNIPER_SYNC_TOKEN || undefined

  if (flags.importDir) {
    const payload = await scanLocalDirectory(flags.importDir, log)
    await pushSyncPayload(
      payload,
      {
        convexSiteUrl,
        syncToken,
        dataDir: DATA_DIR,
        dryRun: flags.dryRun,
        source: 'local-import',
        log,
      },
      runLogs,
    )
    return
  }

  // Deterministic Playwright sync against Minerva + Panopto
  await fs.mkdir(PROFILE_DIR, { recursive: true })
  log(`Starting Juniper deterministic sync (source: ${flags.source}, profile: ${PROFILE_DIR})`)

  const systemChrome = await detectLinuxSystemChrome()
  if (systemChrome) {
    log(`Using system Chrome binary: ${systemChrome}`)
  }

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    ...(systemChrome ? { executablePath: systemChrome } : { channel: 'chromium' }),
    headless: !flags.headed,
    viewport: { width: 1280, height: 840 },
    args:
      process.platform === 'linux'
        ? ['--no-sandbox', '--disable-dev-shm-usage', '--password-store=basic']
        : [],
  })

  // Restore any saved session cookies (e.g. Blackboard JSESSIONID / Panopto session) from last login
  try {
    const rawState = await fs.readFile(STORAGE_STATE_PATH, 'utf8')
    const parsedState = JSON.parse(rawState) as {
      cookies?: Array<Parameters<typeof context.addCookies>[0][number]>
    }
    if (parsedState.cookies && parsedState.cookies.length > 0) {
      await context.addCookies(parsedState.cookies)
    }
  } catch {
    // storage-state.json may not exist yet; persistent profile cookies still apply
  }

  try {
    const minervaResult = await scrapeMinerva(context, {
      baseUrl: MINERVA_BASE_URL,
      downloadDir: DATA_DIR,
      moduleFilter: flags.moduleFilter,
      skipFiles: flags.skipFiles,
      log,
    })

    const activeModuleCodes = new Set(
      minervaResult.modules.map((m) => m.code.toUpperCase()),
    )

    const lectures = await scrapePanopto(context, {
      baseUrl: PANOPTO_BASE_URL,
      discoveredIds: minervaResult.discoveredPanoptoIds,
      allowedModules: activeModuleCodes.size > 0 ? activeModuleCodes : undefined,
      moduleFilter: flags.moduleFilter,
      log,
    })

    const icalDeadlines = flags.ical
      ? await fetchIcalDeadlines(flags.ical, log)
      : []

    const payload: SyncPayload = {
      modules: minervaResult.modules,
      lectures,
      materials: minervaResult.materials,
      deadlines: [...minervaResult.deadlines, ...icalDeadlines],
      announcements: minervaResult.announcements,
      grades: minervaResult.grades,
      discoveredPanoptoIds: minervaResult.discoveredPanoptoIds,
    }

    // Refresh cached cookies after successful Minerva/Panopto access
    await context.storageState({ path: STORAGE_STATE_PATH }).catch(() => undefined)
    await fs.chmod(STORAGE_STATE_PATH, 0o600).catch(() => undefined)

    await pushSyncPayload(
      payload,
      {
        convexSiteUrl,
        syncToken,
        dataDir: DATA_DIR,
        dryRun: flags.dryRun,
        source: flags.source,
        log,
      },
      runLogs,
    )
  } catch (err) {
    if (err instanceof AuthExpiredError) {
      log(`AUTH REQUIRED: ${err.message}`)
      notifyMac('Juniper Sync — Sign-in Required', 'Leeds SSO session expired. Sign in again.')
      if (convexSiteUrl && !flags.dryRun) {
        try {
          const client = new ConvexSyncClient(convexSiteUrl, syncToken)
          const runId = await client.startRun(flags.source, err.message)
          await client.finishRun({
            runId,
            status: 'auth_required',
            stats: {
              modules: 0,
              lectures: 0,
              transcripts: 0,
              materials: 0,
              deadlines: 0,
              announcements: 0,
            },
            message: err.message,
            logs: runLogs,
          })
        } catch {
          // best effort reporting
        }
      }
      process.exitCode = 2
      return
    }
    throw err
  } finally {
    await context.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
