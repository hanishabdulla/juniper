import { httpRouter } from 'convex/server'
import { httpAction } from './_generated/server'
import { internal } from './_generated/api'

const http = httpRouter()

function verifySyncAuth(request: Request): Response | null {
  const configuredToken = process.env.JUNIPER_SYNC_TOKEN
  if (!configuredToken) {
    return null
  }
  const authHeader = request.headers.get('authorization') ?? ''
  if (authHeader !== `Bearer ${configuredToken}`) {
    return new Response(JSON.stringify({ error: 'Unauthorized sync token' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  return null
}

function verifyContextAuth(request: Request): Response | null {
  const syncToken = process.env.JUNIPER_SYNC_TOKEN
  const password = process.env.JUNIPER_PASSWORD
  if (!syncToken && !password) return null

  const authHeader = request.headers.get('authorization') ?? ''
  if (syncToken && authHeader === `Bearer ${syncToken}`) return null
  if (password && authHeader === `Bearer ${password}`) return null

  return new Response(JSON.stringify({ error: 'Unauthorized' }), {
    status: 401,
    headers: { 'Content-Type': 'application/json' },
  })
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

http.route({
  path: '/api/sync/start',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    const authErr = verifySyncAuth(request)
    if (authErr) return authErr

    const payload = (await request.json()) as {
      source?: 'playwright' | 'kernel-cloud' | 'local-import' | 'ical' | 'manual'
      message?: string
    }
    const runId = await ctx.runMutation(internal.sync.startRun, {
      source: payload.source ?? 'playwright',
      message: payload.message,
    })
    return jsonResponse({ runId })
  }),
})

http.route({
  path: '/api/sync/upload-url',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    const authErr = verifySyncAuth(request)
    if (authErr) return authErr

    const uploadUrl = await ctx.storage.generateUploadUrl()
    return jsonResponse({ uploadUrl })
  }),
})

http.route({
  path: '/api/sync/check-hashes',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    const authErr = verifySyncAuth(request)
    if (authErr) return authErr

    const payload = (await request.json()) as { hashes?: string[] }
    const existing = await ctx.runQuery(internal.sync.checkHashes, {
      hashes: payload.hashes ?? [],
    })
    return jsonResponse({ existing })
  }),
})

http.route({
  path: '/api/sync/batch',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    const authErr = verifySyncAuth(request)
    if (authErr) return authErr

    const payload = await request.json()
    const stats = await ctx.runMutation(internal.sync.upsertBatch, payload)
    return jsonResponse({ ok: true, stats })
  }),
})

http.route({
  path: '/api/sync/finish',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    const authErr = verifySyncAuth(request)
    if (authErr) return authErr

    const payload = await request.json()
    await ctx.runMutation(internal.sync.finishRun, payload)
    return jsonResponse({ ok: true })
  }),
})

http.route({
  path: '/api/context',
  method: 'GET',
  handler: httpAction(async (ctx, request) => {
    const authErr = verifyContextAuth(request)
    if (authErr) return authErr

    const url = new URL(request.url)
    const format = url.searchParams.get('format') ?? 'markdown'
    const moduleCode = url.searchParams.get('module') ?? undefined
    const includeTranscripts = url.searchParams.get('transcripts') !== 'false'

    const snapshot = await ctx.runQuery(internal.sync.buildContextSnapshot, {
      moduleCode,
      includeTranscripts,
    })

    if (format === 'json') {
      return jsonResponse(snapshot.data)
    }

    return new Response(snapshot.markdown, {
      status: 200,
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
      },
    })
  }),
})

export default http
