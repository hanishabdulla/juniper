#!/usr/bin/env tsx
/**
 * Juniper Tailscale Interactive Login Portal (zero X11/VNC/sudo required).
 *
 * Launches the exact same Linux Chromium binary and persistent profile used by
 * `npm run sync`, streams live frames via Chrome DevTools Protocol (CDP
 * `Page.startScreencast`) over HTTP/SSE on the Tailscale interface, and forwards
 * mouse clicks, keyboard input, and scrolling so you can complete Leeds SSO +
 * MFA from your Mac or phone browser.
 */
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { config as loadEnv } from 'dotenv'
import { chromium, type CDPSession, type Page } from 'playwright'

const PROJECT_ROOT = path.resolve(import.meta.dirname, '..', '..')
loadEnv({ path: path.join(PROJECT_ROOT, '.env.local') })
loadEnv({ path: path.join(PROJECT_ROOT, '.env') })

const MINERVA_URL = process.env.MINERVA_BASE_URL || 'https://minerva.leeds.ac.uk'
const PANOPTO_URL = process.env.PANOPTO_BASE_URL || 'https://leeds.cloud.panopto.eu'
const PROFILE_DIR =
  process.env.JUNIPER_PROFILE_DIR || path.join(os.homedir(), '.juniper', 'browser-profile')
const STORAGE_STATE_PATH = path.join(path.dirname(PROFILE_DIR), 'storage-state.json')
const BIND_HOST = process.env.JUNIPER_LOGIN_HOST || '0.0.0.0'
const PORT = Number(process.env.JUNIPER_LOGIN_PORT || '7788')
const VIEWPORT = { width: 1280, height: 800 }

async function detectChrome(): Promise<string | undefined> {
  if (process.env.JUNIPER_CHROME_EXECUTABLE) return process.env.JUNIPER_CHROME_EXECUTABLE
  if (process.platform !== 'linux') return undefined
  for (const bin of [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ]) {
    try {
      await fs.access(bin)
      return bin
    } catch {
      // next
    }
  }
  return undefined
}

const HTML_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Juniper · Leeds SSO Sign-In</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #141715; color: #f3f1ea; display: flex; flex-direction: column; height: 100vh; }
  header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 14px; background: #1c211e; border-bottom: 1px solid #2d3430; }
  .brand { font-weight: 600; color: #9ad1b9; margin-right: 6px; font-size: 14px; }
  button { background: #29312c; color: #f3f1ea; border: 1px solid #3c4740; border-radius: 8px; padding: 6px 11px; font-size: 12.5px; cursor: pointer; }
  button:hover { background: #344039; }
  button.primary { background: #1f4e3d; border-color: #2e6d56; color: #fff; font-weight: 600; }
  button.primary:hover { background: #26614c; }
  button.active { border-color: #7cc5a5; background: #22382e; }
  input.url { flex: 1; min-width: 200px; background: #111412; color: #e5e3dc; border: 1px solid #353e38; border-radius: 8px; padding: 6px 10px; font-family: ui-monospace, monospace; font-size: 12px; }
  .status { font-size: 12px; color: #a7b2ab; padding: 6px 14px; background: #181c19; border-bottom: 1px solid #262c28; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .stage { flex: 1; display: flex; align-items: center; justify-content: center; overflow: auto; padding: 12px; }
  canvas { max-width: 100%; max-height: 100%; border-radius: 10px; border: 1px solid #2e3531; box-shadow: 0 12px 32px rgba(0,0,0,.45); cursor: pointer; outline: none; background: #fff; }
</style>
</head>
<body>
  <header>
    <span class="brand">Juniper · Orange Pi Login</span>
    <button id="tab-minerva" class="active">1. Minerva</button>
    <button id="tab-panopto">2. Panopto</button>
    <button id="btn-back" title="Back">←</button>
    <button id="btn-reload" title="Reload">↻</button>
    <input id="url-input" class="url" placeholder="https://minerva.leeds.ac.uk" />
    <button id="btn-paste" title="Paste text into focused field">Type Text…</button>
    <button id="btn-save" class="primary">Save Session &amp; Finish</button>
  </header>
  <div class="status">
    <span id="status-text">Connecting to Orange Pi Chromium… Click anywhere on the page to interact and type directly.</span>
    <span id="hint">Check "Stay signed in?" during Leeds SSO</span>
  </div>
  <div class="stage">
    <canvas id="screen" width="${VIEWPORT.width}" height="${VIEWPORT.height}" tabindex="0"></canvas>
  </div>
<script>
const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status-text');
const urlInput = document.getElementById('url-input');
const tabMinerva = document.getElementById('tab-minerva');
const tabPanopto = document.getElementById('tab-panopto');

const img = new Image();
img.onload = () => {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
};

async function send(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {})
  });
  return res.json().catch(() => ({}));
}

const es = new EventSource('/stream');
es.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.frame) {
    img.src = 'data:image/jpeg;base64,' + msg.frame;
  }
  if (msg.url && document.activeElement !== urlInput) {
    urlInput.value = msg.url;
  }
  if (msg.activeTab) {
    tabMinerva.classList.toggle('active', msg.activeTab === 'minerva');
    tabPanopto.classList.toggle('active', msg.activeTab === 'panopto');
  }
  if (msg.status) statusEl.textContent = msg.status;
};
es.onerror = () => { statusEl.textContent = 'Stream disconnected (session may have finished).'; };

function toCoords(e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: Math.round(((e.clientX - r.left) / r.width) * canvas.width),
    y: Math.round(((e.clientY - r.top) / r.height) * canvas.height)
  };
}

canvas.addEventListener('mousedown', (e) => {
  canvas.focus();
  const { x, y } = toCoords(e);
  send('/input', { type: 'click', x, y });
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const { x, y } = toCoords(e);
  send('/input', { type: 'wheel', x, y, deltaX: e.deltaX, deltaY: e.deltaY });
}, { passive: false });

canvas.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey) {
    if (e.key.toLowerCase() === 'v') return; // let paste event handle it
  }
  e.preventDefault();
  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
    send('/input', { type: 'text', text: e.key });
  } else {
    send('/input', { type: 'key', key: e.key });
  }
});

window.addEventListener('paste', (e) => {
  if (document.activeElement === urlInput) return;
  const text = e.clipboardData?.getData('text');
  if (text) {
    e.preventDefault();
    send('/input', { type: 'text', text });
  }
});

tabMinerva.onclick = () => send('/tab', { tab: 'minerva' });
tabPanopto.onclick = () => send('/tab', { tab: 'panopto' });
document.getElementById('btn-back').onclick = () => send('/nav', { action: 'back' });
document.getElementById('btn-reload').onclick = () => send('/nav', { action: 'reload' });
urlInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') send('/nav', { url: urlInput.value.trim() });
});
document.getElementById('btn-paste').onclick = () => {
  const t = prompt('Text to type into the currently focused field:');
  if (t) send('/input', { type: 'text', text: t });
};
document.getElementById('btn-save').onclick = async () => {
  statusEl.textContent = 'Saving Leeds SSO session & cookies…';
  const res = await send('/save', {});
  statusEl.textContent = res.message || 'Session saved! You can close this tab.';
  es.close();
};
</script>
</body>
</html>`

async function main() {
  await fs.mkdir(PROFILE_DIR, { recursive: true })
  const executablePath = await detectChrome()

  console.log(`Starting Juniper remote login Chromium (${executablePath ?? 'playwright'})…`)
  console.log(`Profile dir: ${PROFILE_DIR}`)

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    ...(executablePath ? { executablePath } : { channel: 'chromium' }),
    headless: true,
    viewport: VIEWPORT,
    args:
      process.platform === 'linux'
        ? ['--no-sandbox', '--disable-dev-shm-usage', '--password-store=basic']
        : [],
  })

  // Restore prior cookies if any
  try {
    const raw = await fs.readFile(STORAGE_STATE_PATH, 'utf8')
    const parsed = JSON.parse(raw) as {
      cookies?: Array<Parameters<typeof context.addCookies>[0][number]>
    }
    if (parsed.cookies?.length) await context.addCookies(parsed.cookies)
  } catch {
    // fresh profile
  }

  const minervaPage = context.pages()[0] ?? (await context.newPage())
  const panoptoPage = await context.newPage()
  await minervaPage.goto(MINERVA_URL, { waitUntil: 'domcontentloaded' }).catch(() => undefined)
  await panoptoPage.goto(PANOPTO_URL, { waitUntil: 'domcontentloaded' }).catch(() => undefined)

  let activeTab: 'minerva' | 'panopto' = 'minerva'
  let activePage: Page = minervaPage
  let cdp: CDPSession | null = null
  let latestFrame = ''
  const clients = new Set<http.ServerResponse>()

  function broadcast(payload: Record<string, unknown>) {
    const chunk = `data: ${JSON.stringify(payload)}\n\n`
    for (const res of clients) {
      res.write(chunk)
    }
  }

  async function attachScreencast(page: Page) {
    if (cdp) {
      await cdp.send('Page.stopScreencast').catch(() => undefined)
      await cdp.detach().catch(() => undefined)
      cdp = null
    }
    activePage = page
    await page.bringToFront().catch(() => undefined)
    cdp = await context.newCDPSession(page)
    cdp.on('Page.screencastFrame', async (evt) => {
      latestFrame = evt.data
      broadcast({
        frame: evt.data,
        url: page.url(),
        activeTab,
        status: `Connected (${activeTab === 'minerva' ? 'Minerva' : 'Panopto'})`,
      })
      await cdp?.send('Page.screencastFrameAck', { sessionId: evt.sessionId }).catch(() => undefined)
    })
    await cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 78,
      maxWidth: VIEWPORT.width,
      maxHeight: VIEWPORT.height,
      everyNthFrame: 1,
    })
  }

  await attachScreencast(minervaPage)

  // Periodically send a fallback screenshot in case the page is static
  const keepalive = setInterval(async () => {
    if (clients.size === 0) return
    try {
      const buf = await activePage.screenshot({ type: 'jpeg', quality: 75 })
      latestFrame = buf.toString('base64')
      broadcast({
        frame: latestFrame,
        url: activePage.url(),
        activeTab,
        status: `Connected (${activeTab === 'minerva' ? 'Minerva' : 'Panopto'})`,
      })
    } catch {
      // ignore during navigation
    }
  }, 2000)

  async function readBody(req: http.IncomingMessage): Promise<Record<string, any>> {
    const chunks: Buffer[] = []
    for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c))
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
    } catch {
      return {}
    }
  }

  const server = http.createServer(async (req, res) => {
    const url = req.url || '/'

    if (req.method === 'GET' && url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(HTML_PAGE)
      return
    }

    if (req.method === 'GET' && url === '/stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      })
      clients.add(res)
      if (latestFrame) {
        res.write(
          `data: ${JSON.stringify({
            frame: latestFrame,
            url: activePage.url(),
            activeTab,
            status: `Connected (${activeTab === 'minerva' ? 'Minerva' : 'Panopto'})`,
          })}\n\n`,
        )
      }
      req.on('close', () => clients.delete(res))
      return
    }

    if (req.method === 'POST' && url === '/tab') {
      const body = await readBody(req)
      if (body.tab === 'panopto') {
        activeTab = 'panopto'
        await attachScreencast(panoptoPage)
      } else {
        activeTab = 'minerva'
        await attachScreencast(minervaPage)
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, activeTab }))
      return
    }

    if (req.method === 'POST' && url === '/nav') {
      const body = await readBody(req)
      if (body.action === 'back') {
        await activePage.goBack().catch(() => undefined)
      } else if (body.action === 'reload') {
        await activePage.reload().catch(() => undefined)
      } else if (typeof body.url === 'string' && body.url) {
        const dest = /^https?:\/\//i.test(body.url) ? body.url : `https://${body.url}`
        await activePage.goto(dest, { waitUntil: 'domcontentloaded' }).catch(() => undefined)
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true }))
      return
    }

    if (req.method === 'POST' && url === '/input') {
      const body = await readBody(req)
      try {
        if (body.type === 'click') {
          await activePage.mouse.click(Number(body.x), Number(body.y))
        } else if (body.type === 'wheel') {
          await activePage.mouse.move(Number(body.x), Number(body.y))
          await activePage.mouse.wheel(Number(body.deltaX) || 0, Number(body.deltaY) || 0)
        } else if (body.type === 'text' && typeof body.text === 'string') {
          await activePage.keyboard.insertText(body.text)
        } else if (body.type === 'key' && typeof body.key === 'string') {
          await activePage.keyboard.press(body.key)
        }
      } catch {
        // ignore transient input errors during navigation
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true }))
      return
    }

    if (req.method === 'POST' && url === '/save') {
      const state = await context.storageState({ path: STORAGE_STATE_PATH })
      await fs.chmod(STORAGE_STATE_PATH, 0o600).catch(() => undefined)
      const minervaCookies = state.cookies.filter((c) =>
        c.domain.includes('minerva.leeds.ac.uk'),
      ).length
      const panoptoCookies = state.cookies.filter((c) => c.domain.includes('panopto')).length
      const msCookies = state.cookies.filter((c) =>
        c.domain.includes('microsoftonline.com'),
      ).length
      const message = `Saved Leeds session (${minervaCookies} Minerva, ${panoptoCookies} Panopto, ${msCookies} Microsoft cookies). You can close this tab!`
      console.log(message)
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, message }))

      setTimeout(async () => {
        clearInterval(keepalive)
        await context.close().catch(() => undefined)
        server.close()
        process.exit(0)
      }, 400)
      return
    }

    res.writeHead(404)
    res.end('Not found')
  })

  server.listen(PORT, BIND_HOST, () => {
    const displayHost =
      process.env.JUNIPER_LOGIN_HOST || (BIND_HOST === '0.0.0.0' ? '<your-host-ip>' : BIND_HOST)
    console.log(`\n==========================================================`)
    console.log(`Juniper Remote Login Portal listening on port ${PORT}`)
    console.log(`Open in your browser over Tailscale / LAN:`)
    console.log(`  http://${displayHost}:${PORT}`)
    console.log(`==========================================================\n`)
  })

  const shutdown = async () => {
    clearInterval(keepalive)
    await context.close().catch(() => undefined)
    server.close()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
