import { v } from 'convex/values'
import { internal } from './_generated/api'
import type { Doc, Id } from './_generated/dataModel'
import {
  type ActionCtx,
  action,
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from './_generated/server'
import { requireAuth, requireAuthAction } from './auth'
import {
  classifyDeadlineKind,
  classifyMaterialKind,
  inferModuleCode,
  parseIcalDeadlines,
  parseTranscript,
} from '../src/lib/parsers'

const KERNEL_API_BASE = 'https://api.onkernel.com'
const DEFAULT_PROFILE_NAME = process.env.JUNIPER_PROFILE_NAME || 'juniper-leeds'
const MINERVA_BASE = process.env.MINERVA_BASE_URL || 'https://minerva.leeds.ac.uk'
const PANOPTO_BASE = process.env.PANOPTO_BASE_URL || 'https://leeds.cloud.panopto.eu'

function getKernelApiKey(): string {
  const key = process.env.KERNEL_API_KEY
  if (!key) {
    throw new Error(
      'KERNEL_API_KEY is not set in Convex environment. Run: npx convex env set KERNEL_API_KEY "<your-key>"',
    )
  }
  return key
}

async function kernelRequest<T>(
  method: string,
  path: string,
  body?: unknown,
  allowStatuses: number[] = [],
): Promise<{ status: number; data: T }> {
  const apiKey = getKernelApiKey()
  const res = await fetch(`${KERNEL_API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let parsed: unknown = null
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = { raw: text }
  }

  if (!res.ok && !allowStatuses.includes(res.status)) {
    const msg =
      typeof parsed === 'object' && parsed && 'message' in parsed
        ? String((parsed as { message: unknown }).message)
        : text || `HTTP ${res.status}`
    throw new Error(`Kernel API ${method} ${path} failed (${res.status}): ${msg}`)
  }

  return { status: res.status, data: parsed as T }
}

interface KernelBrowserResponse {
  session_id: string
  cdp_ws_url: string
  browser_live_view_url?: string
  headless?: boolean
}

interface PlaywrightExecuteResult<T = unknown> {
  success: boolean
  result?: T
  error?: string
  stdout?: string
  stderr?: string
}

async function ensureKernelProfile(name: string): Promise<void> {
  // 409 Conflict simply means the profile already exists
  await kernelRequest('POST', '/profiles', { name }, [409])
}

async function createKernelBrowser(opts: {
  profileName: string
  saveChanges: boolean
  headless: boolean
  timeoutSeconds: number
}): Promise<KernelBrowserResponse> {
  const { data } = await kernelRequest<KernelBrowserResponse>('POST', '/browsers', {
    profile: {
      name: opts.profileName,
      save_changes: opts.saveChanges,
    },
    stealth: true,
    headless: opts.headless,
    timeout_seconds: opts.timeoutSeconds,
  })
  return data
}

async function deleteKernelBrowser(sessionId: string): Promise<void> {
  await kernelRequest('DELETE', `/browsers/${encodeURIComponent(sessionId)}`, undefined, [
    404,
  ])
}

async function executePlaywright<T>(
  sessionId: string,
  code: string,
  timeoutSec = 180,
): Promise<PlaywrightExecuteResult<T>> {
  const { data } = await kernelRequest<PlaywrightExecuteResult<T>>(
    'POST',
    `/browsers/${encodeURIComponent(sessionId)}/playwright/execute`,
    { code, timeout_sec: timeoutSec },
  )
  return data
}

/**
 * Self-contained Playwright script executed co-located inside Kernel's VM
 * to scrape University of Leeds Minerva (Blackboard Ultra) + Panopto.
 */
function buildMinervaScrapeCode(minervaBase: string): string {
  return `
const MINERVA_BASE = ${JSON.stringify(minervaBase)};
const AUTH_RE = /login\\.microsoftonline\\.com|sts\\.leeds\\.ac\\.uk|shibboleth|adfs|\\/auth-saml\\//i;

async function waitForSso(targetUrl, timeoutMs = 25000) {
  const targetHost = new URL(targetUrl).host.toLowerCase();
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
  const deadline = Date.now() + timeoutMs;
  let clickedKmsi = false;
  let clickedTile = false;
  let promptStreak = 0;

  while (Date.now() < deadline) {
    const url = page.url();
    let host = '';
    try { host = new URL(url).host.toLowerCase(); } catch {}

    if (host === targetHost && !AUTH_RE.test(url)) {
      await page.waitForTimeout(1500);
      if (!AUTH_RE.test(page.url())) return { ok: true, url: page.url() };
    }

    if (/login\\.microsoftonline\\.com/i.test(url)) {
      if (!clickedKmsi) {
        const kmsi = await page.locator('#KmsiCheckboxField, #idBtn_Back').first().isVisible().catch(() => false);
        const btn = await page.locator('#idSIButton9').first().isVisible().catch(() => false);
        if (kmsi && btn) {
          clickedKmsi = true;
          promptStreak = 0;
          await page.locator('#idSIButton9').first().click().catch(() => {});
          await page.waitForTimeout(1500);
          continue;
        }
      }
      if (!clickedTile) {
        const tile = page.locator('div.table[role="button"][data-test-id*="leeds.ac.uk"], div[data-test-id*="leeds.ac.uk"]').first();
        if (await tile.isVisible().catch(() => false)) {
          clickedTile = true;
          promptStreak = 0;
          await tile.click().catch(() => {});
          await page.waitForTimeout(1500);
          continue;
        }
      }
      const mfa = await page.locator('#idDiv_SAOTCS_Title, #idRichContext_DisplaySign, #idTxtBx_SAOTCC_OTC').first().isVisible().catch(() => false);
      if (mfa) return { ok: false, reason: 'Leeds MFA verification required', url };

      const pwd = await page.locator('input[type="password"]:visible').first().isVisible().catch(() => false);
      const email = await page.locator('input[name="loginfmt"]:visible').first().isVisible().catch(() => false);
      if (pwd || email) {
        promptStreak++;
        if (promptStreak >= 4) return { ok: false, reason: 'Microsoft sign-in prompt shown', url };
      } else {
        promptStreak = 0;
      }
    }
    await page.waitForTimeout(650);
  }
  return { ok: false, reason: 'Timed out waiting for Leeds SSO', url: page.url() };
}

async function fetchJson(apiPath) {
  return await page.evaluate(async (u) => {
    try {
      const r = await fetch(u, { credentials: 'include', headers: { Accept: 'application/json' } });
      if (!r.ok) return null;
      return await r.json();
    } catch { return null; }
  }, apiPath);
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<style[\\s\\S]*?<\\/style>/gi, ' ')
    .replace(/<script[\\s\\S]*?<\\/script>/gi, ' ')
    .replace(/<\\/(p|div|li|br|h[1-6])>/gi, '\\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \\t]+/g, ' ')
    .replace(/\\n{3,}/g, '\\n\\n')
    .trim();
}

function extractPanoptoIds(text) {
  const out = new Set();
  const res = [
    /panopto[^"'\\s<>]*[?&]id=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi,
    /Sessions\\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi,
  ];
  for (const re of res) {
    let m;
    while ((m = re.exec(text)) !== null) { if (m[1]) out.add(m[1]); }
  }
  return Array.from(out);
}

const sso = await waitForSso(MINERVA_BASE + '/ultra/course');
if (!sso.ok) return { authRequired: true, reason: sso.reason, url: sso.url };

const me = await fetchJson('/learn/api/public/v1/users/me');
let courses = [];
if (me && me.id) {
  const mems = await fetchJson('/learn/api/public/v1/users/' + encodeURIComponent(me.id) + '/courses?limit=50');
  for (const m of (mems && mems.results) || []) {
    if (!m.courseId) continue;
    const detail = await fetchJson('/learn/api/public/v1/courses/' + encodeURIComponent(m.courseId));
    if (detail && detail.id) courses.push(detail);
  }
}

if (courses.length === 0) {
  const domCourses = await page.evaluate(() => {
    const out = [];
    const seen = new Set();
    for (const a of document.querySelectorAll('a[href*="/ultra/courses/"]')) {
      const m = a.href.match(/\\/ultra\\/courses\\/([^/]+)/);
      if (m && m[1] && !seen.has(m[1])) {
        seen.add(m[1]);
        out.push({ id: m[1], name: (a.textContent || '').trim() });
      }
    }
    return out;
  });
  courses = domCourses;
}

const modules = [];
const materials = [];
const announcements = [];
const discoveredPanoptoIds = [];

for (const c of courses) {
  const rawName = (c.name || c.courseId || c.id || '').trim();
  const courseUrl = MINERVA_BASE + '/ultra/courses/' + c.id + '/outline';
  modules.push({
    id: c.id,
    courseId: c.courseId || '',
    name: rawName,
    term: (c.term && c.term.name) || '2026/27',
    description: c.description ? stripHtml(c.description) : undefined,
    minervaUrl: courseUrl,
  });

  const queue = [{ contentId: null, depth: 0 }];
  const visited = new Set();
  while (queue.length > 0 && visited.size < 180) {
    const next = queue.shift();
    if (next.depth > 3) continue;
    const ep = next.contentId
      ? '/learn/api/public/v1/courses/' + encodeURIComponent(c.id) + '/contents/' + encodeURIComponent(next.contentId) + '/children?limit=100'
      : '/learn/api/public/v1/courses/' + encodeURIComponent(c.id) + '/contents?limit=100';
    const listing = await fetchJson(ep);
    for (const item of (listing && listing.results) || []) {
      if (visited.has(item.id)) continue;
      visited.add(item.id);
      const title = (item.title || 'Untitled Material').trim();
      const body = item.body || '';
      const hUrl = (item.contentHandler && item.contentHandler.url) || '';

      for (const pid of extractPanoptoIds(body + ' ' + hUrl)) {
        discoveredPanoptoIds.push({ sessionId: pid, courseRawName: rawName, courseId: c.courseId || '', title });
      }
      if (item.hasChildren) queue.push({ contentId: item.id, depth: next.depth + 1 });

      const atts = await fetchJson('/learn/api/public/v1/courses/' + encodeURIComponent(c.id) + '/contents/' + encodeURIComponent(item.id) + '/attachments');
      for (const att of (atts && atts.results) || []) {
        const fileName = (att.fileName || title + '.pdf').trim();
        const downloadUrl = MINERVA_BASE + '/learn/api/public/v1/courses/' + encodeURIComponent(c.id) + '/contents/' + encodeURIComponent(item.id) + '/attachments/' + encodeURIComponent(att.id) + '/download';
        materials.push({
          courseRawName: rawName,
          courseId: c.courseId || '',
          title,
          fileName,
          mimeType: att.mimeType || undefined,
          sourceUrl: downloadUrl,
          externalId: 'minerva_att_' + att.id,
        });
      }
    }
  }

  const anns = await fetchJson('/learn/api/public/v1/courses/' + encodeURIComponent(c.id) + '/announcements?limit=20');
  for (const a of (anns && anns.results) || []) {
    announcements.push({
      courseRawName: rawName,
      courseId: c.courseId || '',
      title: (a.title || 'Minerva Announcement').trim(),
      body: stripHtml(a.body || ''),
      postedAt: Date.parse(a.created || a.modified || '') || Date.now(),
      externalId: 'minerva_ann_' + a.id,
      sourceUrl: courseUrl,
    });
  }
}

const since = new Date(Date.now() - 14 * 86400000).toISOString();
const until = new Date(Date.now() + 120 * 86400000).toISOString();
const cal = await fetchJson('/learn/api/public/v1/calendars/items?since=' + encodeURIComponent(since) + '&until=' + encodeURIComponent(until) + '&limit=100');
const deadlines = [];
for (const item of (cal && cal.results) || []) {
  const dueAt = Date.parse(item.end || item.start || '');
  if (!item.title || Number.isNaN(dueAt)) continue;
  deadlines.push({
    title: item.title.trim(),
    description: item.description ? stripHtml(item.description) : undefined,
    calendarId: item.calendarId || '',
    dueAt,
    externalId: 'minerva_cal_' + item.id,
  });
}

return {
  authRequired: false,
  modules,
  materials,
  announcements,
  deadlines,
  discoveredPanoptoIds,
};
`
}

function buildPanoptoScrapeCode(
  panoptoBase: string,
  discoveredIds: Array<{ sessionId: string; moduleCode: string; title?: string }>,
): string {
  return `
const PANOPTO_BASE = ${JSON.stringify(panoptoBase)};
const DISCOVERED = ${JSON.stringify(discoveredIds)};
const AUTH_RE = /login\\.microsoftonline\\.com|sts\\.leeds\\.ac\\.uk|shibboleth|adfs|\\/Panopto\\/Pages\\/Auth\\/Login\\.aspx/i;

const targetUrl = PANOPTO_BASE + '/Panopto/Pages/Sessions/List.aspx';
await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
const deadline = Date.now() + 25000;
let clickedPanopto = false;
let clickedTile = false;
let clickedKmsi = false;
let promptStreak = 0;
let landed = false;

while (Date.now() < deadline) {
  const url = page.url();
  if (url.includes('panopto') && !AUTH_RE.test(url)) {
    await page.waitForTimeout(1500);
    if (!AUTH_RE.test(page.url())) { landed = true; break; }
  }
  if (!clickedPanopto && /\\/Panopto\\/Pages\\/Auth\\/Login\\.aspx/i.test(url)) {
    const ssoBtn = page.locator('#PageContentPlaceholder_loginControl_externalLoginButton, a:has-text("Sign in"), button:has-text("Sign in")').first();
    if (await ssoBtn.isVisible().catch(() => false)) {
      clickedPanopto = true;
      await ssoBtn.click().catch(() => {});
      await page.waitForTimeout(1500);
      continue;
    }
  }
  if (/login\\.microsoftonline\\.com/i.test(url)) {
    if (!clickedKmsi) {
      const kmsi = await page.locator('#KmsiCheckboxField, #idBtn_Back').first().isVisible().catch(() => false);
      const btn = await page.locator('#idSIButton9').first().isVisible().catch(() => false);
      if (kmsi && btn) {
        clickedKmsi = true;
        await page.locator('#idSIButton9').first().click().catch(() => {});
        await page.waitForTimeout(1500);
        continue;
      }
    }
    if (!clickedTile) {
      const tile = page.locator('div.table[role="button"][data-test-id*="leeds.ac.uk"], div[data-test-id*="leeds.ac.uk"]').first();
      if (await tile.isVisible().catch(() => false)) {
        clickedTile = true;
        await tile.click().catch(() => {});
        await page.waitForTimeout(1500);
        continue;
      }
    }
    const mfa = await page.locator('#idDiv_SAOTCS_Title, #idRichContext_DisplaySign, #idTxtBx_SAOTCC_OTC').first().isVisible().catch(() => false);
    if (mfa) return { authRequired: true, reason: 'Panopto requires Leeds MFA', url };
    const pwd = await page.locator('input[type="password"]:visible').first().isVisible().catch(() => false);
    const email = await page.locator('input[name="loginfmt"]:visible').first().isVisible().catch(() => false);
    if (pwd || email) {
      promptStreak++;
      if (promptStreak >= 4) return { authRequired: true, reason: 'Panopto Microsoft login prompt shown', url };
    } else {
      promptStreak = 0;
    }
  }
  await page.waitForTimeout(650);
}

if (!landed) return { authRequired: true, reason: 'Timed out waiting for Panopto SSO', url: page.url() };

let rows = await page.evaluate(async () => {
  try {
    const res = await fetch('/Panopto/Services/Data.svc/GetSessions', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({
        queryParameters: {
          query: null,
          bookmarked: false,
          getFolderData: true,
          isSharedWithMe: false,
          maxResults: 50,
          page: 0,
          sortColumn: 1,
          sortAscending: false,
        },
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return (data && data.d && data.d.Results) || null;
  } catch { return null; }
});

if (!Array.isArray(rows) || rows.length === 0) {
  rows = await page.evaluate(() => {
    const out = [];
    const seen = new Set();
    for (const a of document.querySelectorAll('a[href*="Viewer.aspx?id="]')) {
      const m = a.href.match(/[?&]id=([0-9a-f-]{36})/i);
      if (m && m[1] && !seen.has(m[1])) {
        seen.add(m[1]);
        out.push({ DeliveryID: m[1], SessionName: (a.textContent || '').trim(), ViewerUrl: a.href });
      }
    }
    return out;
  });
}

const byId = new Map();
for (const r of rows) {
  const id = r.DeliveryID || r.SessionID;
  if (!id) continue;
  let lectureDate = Date.now();
  if (r.StartTime) {
    const wcf = String(r.StartTime).match(/\\/Date\\((\\d+)/);
    lectureDate = wcf ? Number(wcf[1]) : (Date.parse(r.StartTime) || Date.now());
  }
  byId.set(id, {
    sessionId: id,
    title: (r.SessionName || 'Recorded Lecture').trim(),
    folderName: (r.FolderName || '').trim(),
    lectureDate,
    durationSeconds: r.Duration ? Math.round(r.Duration) : undefined,
    viewerUrl: r.ViewerUrl || (PANOPTO_BASE + '/Panopto/Pages/Viewer.aspx?id=' + encodeURIComponent(id)),
  });
}

for (const d of DISCOVERED) {
  if (!byId.has(d.sessionId)) {
    byId.set(d.sessionId, {
      sessionId: d.sessionId,
      title: d.title || ('Panopto Lecture ' + d.sessionId.slice(0, 8)),
      folderName: d.moduleCode || '',
      lectureDate: Date.now(),
      viewerUrl: PANOPTO_BASE + '/Panopto/Pages/Viewer.aspx?id=' + encodeURIComponent(d.sessionId),
    });
  } else if (d.moduleCode && !byId.get(d.sessionId).folderName) {
    byId.get(d.sessionId).folderName = d.moduleCode;
  }
}

const lectures = [];
for (const item of byId.values()) {
  let rawCaption = '';
  let captionHint = '';
  const urls = [
    PANOPTO_BASE + '/Panopto/Pages/Transcription/GenerateSRT.ashx?id=' + encodeURIComponent(item.sessionId) + '&language=0',
    PANOPTO_BASE + '/Panopto/Pages/Transcription/GenerateSRT.ashx?id=' + encodeURIComponent(item.sessionId),
    PANOPTO_BASE + '/Panopto/Pages/Transcription/GetCaptionDownload.ashx?id=' + encodeURIComponent(item.sessionId),
  ];
  for (const u of urls) {
    try {
      const resp = await context.request.get(u, { timeout: 20000 });
      if (!resp.ok()) continue;
      const txt = await resp.text();
      if (txt && txt.trim().length > 20 && !/<html|<!doctype/i.test(txt.slice(0, 250))) {
        rawCaption = txt;
        captionHint = u.includes('SRT') ? 'transcript.srt' : 'transcript.txt';
        break;
      }
    } catch {}
  }

  if (!rawCaption) {
    try {
      const resp = await context.request.post(PANOPTO_BASE + '/Panopto/Pages/Viewer/DeliveryInfo.aspx', {
        form: { deliveryId: item.sessionId, getCaptions: 'true', language: '0', responseType: 'json' },
        timeout: 20000,
      });
      if (resp.ok()) {
        const cues = await resp.json();
        if (Array.isArray(cues) && cues.length > 0) {
          rawCaption = cues
            .filter((c) => c && c.Caption && String(c.Caption).trim())
            .map((c) => {
              const t = Math.max(0, Math.floor(c.Time || 0));
              const h = String(Math.floor(t / 3600)).padStart(2, '0');
              const m = String(Math.floor((t % 3600) / 60)).padStart(2, '0');
              const s = String(t % 60).padStart(2, '0');
              return '[' + h + ':' + m + ':' + s + '] ' + String(c.Caption).trim();
            })
            .join('\\n');
          captionHint = 'delivery.txt';
        }
      }
    } catch {}
  }

  lectures.push({
    ...item,
    rawCaption,
    captionHint,
  });
}

return { authRequired: false, lectures };
`
}

export const getWorker = query({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const worker = await ctx.db.query('kernelWorker').first()
    return {
      configured: Boolean(process.env.KERNEL_API_KEY),
      worker: worker ?? null,
    }
  },
})

export const getWorkerInternal = internalQuery({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query('kernelWorker').first()
  },
})

export const upsertWorkerInternal = internalMutation({
  args: {
    profileName: v.optional(v.string()),
    activeSessionId: v.optional(v.string()),
    clearSession: v.optional(v.boolean()),
    liveViewUrl: v.optional(v.string()),
    state: v.string(),
    autoSyncEnabled: v.optional(v.boolean()),
    lastLoginAt: v.optional(v.number()),
    lastSyncedAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
    clearError: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.query('kernelWorker').first()
    const now = Date.now()
    if (existing) {
      await ctx.db.patch(existing._id, {
        profileName: args.profileName ?? existing.profileName,
        activeSessionId: args.clearSession
          ? undefined
          : args.activeSessionId !== undefined
            ? args.activeSessionId
            : existing.activeSessionId,
        liveViewUrl: args.clearSession
          ? undefined
          : args.liveViewUrl !== undefined
            ? args.liveViewUrl
            : existing.liveViewUrl,
        state: args.state,
        autoSyncEnabled: args.autoSyncEnabled ?? existing.autoSyncEnabled,
        lastLoginAt: args.lastLoginAt ?? existing.lastLoginAt,
        lastSyncedAt: args.lastSyncedAt ?? existing.lastSyncedAt,
        lastError: args.clearError
          ? undefined
          : args.lastError !== undefined
            ? args.lastError
            : existing.lastError,
        updatedAt: now,
      })
      return existing._id
    }

    return await ctx.db.insert('kernelWorker', {
      profileName: args.profileName ?? DEFAULT_PROFILE_NAME,
      activeSessionId: args.clearSession ? undefined : args.activeSessionId,
      liveViewUrl: args.clearSession ? undefined : args.liveViewUrl,
      state: args.state,
      autoSyncEnabled: args.autoSyncEnabled ?? true,
      syncHourUtc: 7,
      lastLoginAt: args.lastLoginAt,
      lastSyncedAt: args.lastSyncedAt,
      lastError: args.lastError,
      updatedAt: now,
    })
  },
})

export const setAutoSync = mutation({
  args: { sessionToken: v.optional(v.string()), enabled: v.boolean() },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const existing = await ctx.db.query('kernelWorker').first()
    if (!existing) {
      await ctx.db.insert('kernelWorker', {
        profileName: DEFAULT_PROFILE_NAME,
        state: 'idle',
        autoSyncEnabled: args.enabled,
        syncHourUtc: 7,
        updatedAt: Date.now(),
      })
      return
    }
    await ctx.db.patch(existing._id, {
      autoSyncEnabled: args.enabled,
      updatedAt: Date.now(),
    })
  },
})

export const startCloudLogin = action({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (
    ctx,
    args,
  ): Promise<{ sessionId: string; liveViewUrl: string; profileName: string }> => {
    await requireAuthAction(ctx, args.sessionToken)
    const worker: Doc<'kernelWorker'> | null = await ctx.runQuery(
      internal.kernel.getWorkerInternal,
      {},
    )
    const profileName = worker?.profileName ?? DEFAULT_PROFILE_NAME

    if (worker?.activeSessionId) {
      await deleteKernelBrowser(worker.activeSessionId).catch(() => undefined)
    }

    await ensureKernelProfile(profileName)

    const browser = await createKernelBrowser({
      profileName,
      saveChanges: true,
      headless: false,
      timeoutSeconds: 600,
    })

    // Open Minerva & Panopto immediately so the user lands directly on Leeds login
    await executePlaywright(
      browser.session_id,
      `
        await page.goto(${JSON.stringify(MINERVA_BASE)}, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
        const p2 = await context.newPage();
        await p2.goto(${JSON.stringify(PANOPTO_BASE)}, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
        await page.bringToFront();
        return { ok: true };
      `,
      45,
    ).catch(() => undefined)

    const liveViewUrl = browser.browser_live_view_url ?? ''
    await ctx.runMutation(internal.kernel.upsertWorkerInternal, {
      profileName,
      activeSessionId: browser.session_id,
      liveViewUrl,
      state: 'login_ready',
      clearError: true,
    })

    return { sessionId: browser.session_id, liveViewUrl, profileName }
  },
})

export const finishCloudLogin = action({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ ok: boolean }> => {
    await requireAuthAction(ctx, args.sessionToken)
    const worker: Doc<'kernelWorker'> | null = await ctx.runQuery(
      internal.kernel.getWorkerInternal,
      {},
    )
    if (!worker?.activeSessionId) {
      await ctx.runMutation(internal.kernel.upsertWorkerInternal, {
        state: 'idle',
        clearSession: true,
      })
      return { ok: true }
    }

    await ctx.runMutation(internal.kernel.upsertWorkerInternal, {
      state: 'saving_profile',
    })

    try {
      // Save profile explicitly and terminate the browser session so changes persist & billing stops
      await kernelRequest(
        'POST',
        `/browsers/${encodeURIComponent(worker.activeSessionId)}/profiles`,
        { name: worker.profileName },
        [404],
      ).catch(() => undefined)
      await deleteKernelBrowser(worker.activeSessionId)

      await ctx.runMutation(internal.kernel.upsertWorkerInternal, {
        state: 'idle',
        clearSession: true,
        lastLoginAt: Date.now(),
        clearError: true,
      })
      return { ok: true }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      await ctx.runMutation(internal.kernel.upsertWorkerInternal, {
        state: 'error',
        clearSession: true,
        lastError: msg,
      })
      throw err
    }
  },
})

export const cancelCloudLogin = action({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ ok: boolean }> => {
    await requireAuthAction(ctx, args.sessionToken)
    const worker: Doc<'kernelWorker'> | null = await ctx.runQuery(
      internal.kernel.getWorkerInternal,
      {},
    )
    if (worker?.activeSessionId) {
      await deleteKernelBrowser(worker.activeSessionId).catch(() => undefined)
    }
    await ctx.runMutation(internal.kernel.upsertWorkerInternal, {
      state: 'idle',
      clearSession: true,
      clearError: true,
    })
    return { ok: true }
  },
})

interface MinervaExecResult {
  authRequired: boolean
  reason?: string
  url?: string
  modules?: Array<{
    id: string
    courseId: string
    name: string
    term: string
    description?: string
    minervaUrl: string
  }>
  materials?: Array<{
    courseRawName: string
    courseId: string
    title: string
    fileName: string
    mimeType?: string
    sourceUrl: string
    externalId: string
  }>
  announcements?: Array<{
    courseRawName: string
    courseId: string
    title: string
    body: string
    postedAt: number
    externalId: string
    sourceUrl: string
  }>
  deadlines?: Array<{
    title: string
    description?: string
    calendarId: string
    dueAt: number
    externalId: string
  }>
  discoveredPanoptoIds?: Array<{
    sessionId: string
    courseRawName: string
    courseId: string
    title?: string
  }>
}

interface PanoptoExecResult {
  authRequired: boolean
  reason?: string
  url?: string
  lectures?: Array<{
    sessionId: string
    title: string
    folderName: string
    lectureDate: number
    durationSeconds?: number
    viewerUrl: string
    rawCaption: string
    captionHint: string
  }>
}

interface CloudSyncResult {
  ok: boolean
  authRequired?: boolean
  message: string
}

async function runKernelSyncCore(ctx: ActionCtx): Promise<CloudSyncResult> {
  const worker: Doc<'kernelWorker'> | null = await ctx.runQuery(
    internal.kernel.getWorkerInternal,
    {},
  )
  const profileName = worker?.profileName ?? DEFAULT_PROFILE_NAME
  const logs: string[] = []
  const log = (m: string) => logs.push(`[${new Date().toISOString()}] ${m}`)

  const runId: Id<'syncRuns'> = await ctx.runMutation(internal.sync.startRun, {
    source: 'kernel-cloud',
    message: `Starting Kernel cloud sync (profile: ${profileName})`,
  })

  await ctx.runMutation(internal.kernel.upsertWorkerInternal, {
    profileName,
    state: 'running_sync',
    clearError: true,
  })

  let sessionId: string | null = null

  try {
    await ensureKernelProfile(profileName)
    log(`Launching headless Kernel browser with profile "${profileName}"`)
    const browser = await createKernelBrowser({
      profileName,
      saveChanges: true,
      headless: true,
      timeoutSeconds: 300,
    })
    sessionId = browser.session_id

    await ctx.runMutation(internal.kernel.upsertWorkerInternal, {
      profileName,
      activeSessionId: sessionId,
      state: 'running_sync',
    })

    // 1. Scrape Minerva (Blackboard Ultra)
    log('Scraping University of Leeds Minerva…')
    const minervaExec = await executePlaywright<MinervaExecResult>(
      sessionId,
      buildMinervaScrapeCode(MINERVA_BASE),
      180,
    )
    if (!minervaExec.success || !minervaExec.result) {
      throw new Error(`Minerva Playwright error: ${minervaExec.error || 'empty result'}`)
    }
    const minerva = minervaExec.result
    if (minerva.authRequired) {
      const msg = `Leeds SSO sign-in required (${minerva.reason || 'session expired'}). Click "Open Cloud Browser" to sign in.`
      log(msg)
      await ctx.runMutation(internal.sync.finishRun, {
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
        message: msg,
        logs,
      })
      await ctx.runMutation(internal.kernel.upsertWorkerInternal, {
        state: 'idle',
        clearSession: true,
        lastError: msg,
      })
      return { ok: false, authRequired: true, message: msg }
    }

    const resolveCode = (courseId: string, rawName: string) =>
      inferModuleCode(courseId) ??
      inferModuleCode(rawName) ??
      (courseId || rawName).replace(/[^A-Za-z0-9]/g, '').slice(0, 10).toUpperCase() ??
      'GENERAL'

    const modules = (minerva.modules ?? []).map((m) => {
      const code = resolveCode(m.courseId, m.name)
      const cleanName = m.name.replace(code, '').replace(/^[\s\-–:|]+/, '').trim() || m.name
      return {
        code,
        name: cleanName,
        term: m.term || '2026/27',
        description: m.description,
        externalId: `minerva_${m.id}`,
        minervaUrl: m.minervaUrl,
      }
    })
    log(`Discovered ${modules.length} Minerva modules`)

    const discoveredPanopto = (minerva.discoveredPanoptoIds ?? []).map((p) => ({
      sessionId: p.sessionId,
      moduleCode: resolveCode(p.courseId, p.courseRawName),
      title: p.title,
    }))

    // 2. Scrape Panopto sessions & caption transcripts
    log('Scraping Leeds Panopto sessions & transcripts…')
    const panoptoExec = await executePlaywright<PanoptoExecResult>(
      sessionId,
      buildPanoptoScrapeCode(PANOPTO_BASE, discoveredPanopto),
      180,
    )
    if (!panoptoExec.success || !panoptoExec.result) {
      throw new Error(`Panopto Playwright error: ${panoptoExec.error || 'empty result'}`)
    }
    const panopto = panoptoExec.result
    if (panopto.authRequired) {
      log(`Panopto needs sign-in (${panopto.reason}); continuing with Minerva data.`)
    }

    const lectures = (panopto.lectures ?? []).map((l) => {
      const parsed = l.rawCaption
        ? parseTranscript(l.rawCaption, l.captionHint)
        : { plainText: '', segments: [], format: 'plain' as const }
      const moduleCode =
        inferModuleCode(l.folderName) ??
        inferModuleCode(l.title) ??
        (l.folderName ? l.folderName.toUpperCase().slice(0, 10) : 'GENERAL')
      const weekMatch = l.title.match(/\b(?:week|w|lecture|lec)\s*0?(\d{1,2})\b/i)
      return {
        moduleCode,
        title: l.title,
        lectureDate: l.lectureDate,
        durationSeconds: l.durationSeconds,
        weekNumber: weekMatch ? Number(weekMatch[1]) : undefined,
        externalId: `panopto_${l.sessionId}`,
        panoptoUrl: l.viewerUrl,
        transcriptText: parsed.plainText,
        transcriptSegments: parsed.segments,
        transcriptFormat: parsed.format,
        topics: [],
      }
    })
    log(
      `Fetched ${lectures.length} Panopto lectures (${lectures.filter((l) => l.transcriptText.length > 0).length} with transcripts)`,
    )

    const materials = (minerva.materials ?? []).map((mat) => {
      const moduleCode = resolveCode(mat.courseId, mat.courseRawName)
      const weekMatch = `${mat.title} ${mat.fileName}`.match(/\b(?:week|w)\s*0?(\d{1,2})\b/i)
      return {
        moduleCode,
        title: mat.title,
        kind: classifyMaterialKind(mat.fileName, mat.title),
        fileName: mat.fileName,
        mimeType: mat.mimeType,
        sourceUrl: mat.sourceUrl,
        externalId: mat.externalId,
        weekNumber: weekMatch ? Number(weekMatch[1]) : undefined,
      }
    })

    const announcements = (minerva.announcements ?? []).map((a) => ({
      moduleCode: resolveCode(a.courseId, a.courseRawName),
      title: a.title,
      body: a.body,
      postedAt: a.postedAt,
      externalId: a.externalId,
      sourceUrl: a.sourceUrl,
    }))

    const deadlines: Array<{
      moduleCode?: string
      title: string
      kind: 'assignment' | 'exam' | 'lab' | 'reading' | 'quiz' | 'other'
      dueAt: number
      description?: string
      externalId?: string
    }> = (minerva.deadlines ?? []).map((d) => ({
      moduleCode:
        inferModuleCode(d.title) ??
        (d.description ? inferModuleCode(d.description) : undefined) ??
        (d.calendarId ? inferModuleCode(d.calendarId) : undefined),
      title: d.title,
      kind: classifyDeadlineKind(d.title, d.description),
      dueAt: d.dueAt,
      description: d.description,
      externalId: d.externalId,
    }))

    // Optional Minerva iCal URL configured in Convex env
    if (process.env.MINERVA_ICAL_URL) {
      try {
        const icsRes = await fetch(process.env.MINERVA_ICAL_URL)
        if (icsRes.ok) {
          const icalItems = parseIcalDeadlines(await icsRes.text())
          deadlines.push(...icalItems)
          log(`Merged ${icalItems.length} deadlines from MINERVA_ICAL_URL`)
        }
      } catch (err) {
        log(`iCal fetch warning: ${(err as Error).message}`)
      }
    }

    const stats = await ctx.runMutation(internal.sync.upsertBatch, {
      modules,
      lectures,
      materials,
      deadlines,
      announcements,
    })

    const summary = `Synced ${stats.modules} modules, ${stats.transcripts} transcripts, ${stats.materials} materials, ${stats.deadlines} deadlines`
    log(summary)

    await ctx.runMutation(internal.sync.finishRun, {
      runId,
      status: 'success',
      stats,
      message: summary,
      logs,
    })

    await ctx.runMutation(internal.kernel.upsertWorkerInternal, {
      state: 'idle',
      clearSession: true,
      lastSyncedAt: Date.now(),
      clearError: true,
    })

    return { ok: true, message: summary }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    log(`ERROR: ${msg}`)
    await ctx.runMutation(internal.sync.finishRun, {
      runId,
      status: 'failed',
      stats: {
        modules: 0,
        lectures: 0,
        transcripts: 0,
        materials: 0,
        deadlines: 0,
        announcements: 0,
      },
      message: msg,
      logs,
    })
    await ctx.runMutation(internal.kernel.upsertWorkerInternal, {
      state: 'error',
      clearSession: true,
      lastError: msg,
    })
    throw err
  } finally {
    if (sessionId) {
      await deleteKernelBrowser(sessionId).catch(() => undefined)
    }
  }
}

export const triggerCloudSync = action({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, args): Promise<CloudSyncResult> => {
    await requireAuthAction(ctx, args.sessionToken)
    return await runKernelSyncCore(ctx)
  },
})

export const scheduledCloudSync = internalAction({
  args: {},
  handler: async (ctx): Promise<void> => {
    if (!process.env.KERNEL_API_KEY) return
    const worker: Doc<'kernelWorker'> | null = await ctx.runQuery(
      internal.kernel.getWorkerInternal,
      {},
    )
    if (!worker || !worker.autoSyncEnabled) return
    await runKernelSyncCore(ctx)
  },
})
