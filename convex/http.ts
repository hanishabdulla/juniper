import { httpRouter } from 'convex/server'
import { httpAction } from './_generated/server'
import { internal } from './_generated/api'
import {
  JUNIPER_MCP_EVENTS,
  JUNIPER_MCP_TOOLS,
  JUNIPER_WIDGET_RESOURCES,
  MCP_PROTOCOL_VERSION,
  MCP_SERVER_INFO,
  jsonRpcError,
  jsonRpcResult,
  renderWidgetHtml,
  type JsonRpcRequest,
} from './mcpProtocol'

const http = httpRouter()

const MCP_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, WWW-Authenticate',
}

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

function isMcpAuthorized(request: Request): boolean {
  const mcpToken = process.env.JUNIPER_MCP_TOKEN || process.env.JUNIPER_SYNC_TOKEN
  if (!mcpToken) return true

  const authHeader = request.headers.get('authorization') ?? ''
  if (authHeader === `Bearer ${mcpToken}`) return true

  const url = new URL(request.url)
  if (url.searchParams.get('token') === mcpToken) return true

  return false
}

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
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

// ---------- ChatGPT Dots / OpenAI Apps SDK Remote MCP Server ----------

http.route({
  path: '/.well-known/oauth-protected-resource',
  method: 'GET',
  handler: httpAction(async (_ctx, request) => {
    const origin = new URL(request.url).origin
    const issuer = process.env.JUNIPER_OAUTH_ISSUER?.trim()
    return jsonResponse(
      {
        resource: `${origin}/mcp`,
        authorization_servers: issuer ? [issuer] : [],
        bearer_methods_supported: ['header', 'query'],
        scopes_supported: ['juniper:read', 'juniper:write', 'juniper:events'],
        resource_documentation: 'https://github.com/hanishabdulla/juniper',
      },
      200,
      MCP_CORS_HEADERS,
    )
  }),
})

http.route({
  path: '/mcp',
  method: 'OPTIONS',
  handler: httpAction(async () => {
    return new Response(null, { status: 204, headers: MCP_CORS_HEADERS })
  }),
})

http.route({
  path: '/mcp',
  method: 'GET',
  handler: httpAction(async (_ctx, request) => {
    const origin = new URL(request.url).origin
    return jsonResponse(
      {
        name: MCP_SERVER_INFO.name,
        version: MCP_SERVER_INFO.version,
        protocolVersion: MCP_PROTOCOL_VERSION,
        transport: 'streamable-http',
        endpoint: `${origin}/mcp`,
        capabilities: {
          tools: JUNIPER_MCP_TOOLS.map((t) => t.name),
          resources: JUNIPER_WIDGET_RESOURCES.map((r) => r.uri),
          events: JUNIPER_MCP_EVENTS.map((e) => e.name),
        },
      },
      200,
      MCP_CORS_HEADERS,
    )
  }),
})

http.route({
  path: '/mcp',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    let rpc: JsonRpcRequest
    try {
      rpc = (await request.json()) as JsonRpcRequest
    } catch {
      return jsonResponse(
        jsonRpcError(null, -32700, 'Parse error: invalid JSON body'),
        400,
        MCP_CORS_HEADERS,
      )
    }

    const id = rpc.id ?? null
    const method = rpc.method ?? ''
    const params = (rpc.params ?? {}) as Record<string, unknown>

    // Mixed authentication: allow protocol discovery before auth; protect data/write/event calls
    const discoveryMethods = new Set([
      'initialize',
      'notifications/initialized',
      'ping',
      'tools/list',
      'resources/list',
      'resources/read',
      'events/list',
    ])

    if (!discoveryMethods.has(method) && !isMcpAuthorized(request)) {
      const origin = new URL(request.url).origin
      return jsonResponse(
        jsonRpcError(id, -32001, 'Unauthorized: provide Bearer token or ?token= parameter'),
        401,
        {
          ...MCP_CORS_HEADERS,
          'WWW-Authenticate': `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
        },
      )
    }

    if (method === 'notifications/initialized') {
      return new Response(null, { status: 202, headers: MCP_CORS_HEADERS })
    }

    if (method === 'ping') {
      return jsonResponse(jsonRpcResult(id, {}), 200, MCP_CORS_HEADERS)
    }

    if (method === 'initialize') {
      return jsonResponse(
        jsonRpcResult(id, {
          protocolVersion: MCP_PROTOCOL_VERSION,
          serverInfo: MCP_SERVER_INFO,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
            experimental: {
              'io.modelcontextprotocol/events': {
                deliveryModes: ['webhook', 'poll'],
              },
            },
          },
          instructions:
            'Juniper Academic MCP server. Use read tools for modules, Panopto transcripts, Minerva grades, announcements, and deadlines; use save_study_note and create_custom_deadline to write revision artifacts back into Juniper; subscribe via events/subscribe for proactive ChatGPT Dot notifications.',
        }),
        200,
        MCP_CORS_HEADERS,
      )
    }

    if (method === 'tools/list') {
      return jsonResponse(
        jsonRpcResult(id, { tools: JUNIPER_MCP_TOOLS }),
        200,
        MCP_CORS_HEADERS,
      )
    }

    if (method === 'resources/list') {
      return jsonResponse(
        jsonRpcResult(id, { resources: JUNIPER_WIDGET_RESOURCES }),
        200,
        MCP_CORS_HEADERS,
      )
    }

    if (method === 'resources/read') {
      const uri = typeof params.uri === 'string' ? params.uri : ''
      const html = renderWidgetHtml(uri)
      if (!html) {
        return jsonResponse(
          jsonRpcError(id, -32602, `Unknown resource URI: ${uri}`),
          404,
          MCP_CORS_HEADERS,
        )
      }
      return jsonResponse(
        jsonRpcResult(id, {
          contents: [
            {
              uri,
              mimeType: 'text/html+skybridge',
              text: html,
            },
          ],
        }),
        200,
        MCP_CORS_HEADERS,
      )
    }

    // ---------- MCP Events Extension (SEP-3415) for ChatGPT Dots ----------

    if (method === 'events/list') {
      return jsonResponse(
        jsonRpcResult(id, { events: JUNIPER_MCP_EVENTS }),
        200,
        MCP_CORS_HEADERS,
      )
    }

    if (method === 'events/subscribe') {
      const eventName =
        typeof params.event === 'string'
          ? params.event
          : typeof params.eventName === 'string'
            ? params.eventName
            : '*'
      const delivery = (params.delivery ?? {}) as Record<string, unknown>
      const deliveryMode =
        delivery.mode === 'poll' || params.deliveryMode === 'poll' ? 'poll' : 'webhook'
      const callbackUrl =
        typeof delivery.url === 'string'
          ? delivery.url
          : typeof params.callbackUrl === 'string'
            ? params.callbackUrl
            : undefined
      const signingSecret =
        typeof delivery.secret === 'string'
          ? delivery.secret
          : typeof params.signingSecret === 'string'
            ? params.signingSecret
            : undefined
      const argsObj = (params.arguments ?? params.filter ?? {}) as Record<string, unknown>
      const filterModuleCode =
        typeof argsObj.moduleCode === 'string' ? argsObj.moduleCode : undefined

      const res = await ctx.runMutation(internal.mcp.subscribeEvent, {
        eventName,
        deliveryMode,
        callbackUrl,
        signingSecret,
        filterModuleCode,
        label: typeof params.label === 'string' ? params.label : 'ChatGPT Dot',
      })
      return jsonResponse(
        jsonRpcResult(id, {
          subscriptionId: res.subscriptionId,
          event: eventName,
          deliveryMode,
          status: 'active',
        }),
        200,
        MCP_CORS_HEADERS,
      )
    }

    if (method === 'events/unsubscribe') {
      const subscriptionId =
        typeof params.subscriptionId === 'string' ? params.subscriptionId : ''
      if (!subscriptionId) {
        return jsonResponse(
          jsonRpcError(id, -32602, 'subscriptionId is required'),
          400,
          MCP_CORS_HEADERS,
        )
      }
      const res = await ctx.runMutation(internal.mcp.unsubscribeEvent, { subscriptionId })
      return jsonResponse(jsonRpcResult(id, res), 200, MCP_CORS_HEADERS)
    }

    if (method === 'events/poll') {
      const subscriptionId =
        typeof params.subscriptionId === 'string' ? params.subscriptionId : undefined
      const cursorNum =
        typeof params.cursor === 'string'
          ? Number(params.cursor)
          : typeof params.cursor === 'number'
            ? params.cursor
            : undefined
      const limit = typeof params.limit === 'number' ? params.limit : undefined
      const res = await ctx.runQuery(internal.mcp.pollEvents, {
        subscriptionId,
        cursorMs: Number.isFinite(cursorNum) ? cursorNum : undefined,
        limit,
      })
      return jsonResponse(jsonRpcResult(id, res), 200, MCP_CORS_HEADERS)
    }

    // ---------- MCP Tool Execution ----------

    if (method === 'tools/call') {
      const name = typeof params.name === 'string' ? params.name : ''
      const args = (params.arguments ?? {}) as Record<string, unknown>

      try {
        if (name === 'list_modules') {
          const modules = await ctx.runQuery(internal.mcp.toolListModules, {})
          const textSummary = modules
            .map(
              (m) =>
                `- ${m.code} (${m.name}): ${m.transcriptCount} transcripts, ${m.materialCount} files, ${m.openDeadlineCount} open deadlines${m.averagePercent !== null ? `, avg ${m.averagePercent}%` : ''}`,
            )
            .join('\n')
          return jsonResponse(
            jsonRpcResult(id, {
              content: [{ type: 'text', text: textSummary || 'No modules synced yet.' }],
              structuredContent: { modules },
              _meta: { 'openai/outputTemplate': 'ui://widget/juniper-overview.html' },
            }),
            200,
            MCP_CORS_HEADERS,
          )
        }

        if (name === 'get_upcoming_deadlines') {
          const deadlines = await ctx.runQuery(internal.mcp.toolGetUpcomingDeadlines, {
            moduleCode: typeof args.moduleCode === 'string' ? args.moduleCode : undefined,
            daysAhead: typeof args.daysAhead === 'number' ? args.daysAhead : undefined,
            includeCompleted:
              typeof args.includeCompleted === 'boolean' ? args.includeCompleted : undefined,
          })
          const textSummary = deadlines
            .map(
              (d) =>
                `- [${d.moduleCode}] ${d.title} (${d.kind}${d.weightPercent ? `, ${d.weightPercent}%` : ''}) — due ${d.dueAtIso.slice(0, 16).replace('T', ' ')} UTC (${d.hoursRemaining}h remaining)`,
            )
            .join('\n')
          return jsonResponse(
            jsonRpcResult(id, {
              content: [{ type: 'text', text: textSummary || 'No open deadlines in this window.' }],
              structuredContent: { deadlines },
              _meta: { 'openai/outputTemplate': 'ui://widget/juniper-deadlines.html' },
            }),
            200,
            MCP_CORS_HEADERS,
          )
        }

        if (name === 'get_grades_summary') {
          const summary = await ctx.runQuery(internal.mcp.toolGetGradesSummary, {
            moduleCode: typeof args.moduleCode === 'string' ? args.moduleCode : undefined,
          })
          const header =
            summary.overallAverage !== null
              ? `Overall Average: ${summary.overallAverage}% (${summary.overallBand})`
              : 'No graded items synced yet.'
          const lines = summary.moduleSummaries.map(
            (m) =>
              `- ${m.code} (${m.name}): ${m.averagePercent !== null ? `${m.averagePercent}% (${m.band})` : 'ungraded'} [${m.gradedCount}/${m.totalCount}]`,
          )
          return jsonResponse(
            jsonRpcResult(id, {
              content: [{ type: 'text', text: [header, ...lines].join('\n') }],
              structuredContent: summary,
              _meta: { 'openai/outputTemplate': 'ui://widget/juniper-grades.html' },
            }),
            200,
            MCP_CORS_HEADERS,
          )
        }

        if (name === 'search_lectures') {
          const queryText = typeof args.query === 'string' ? args.query : ''
          if (!queryText.trim()) {
            return jsonResponse(
              jsonRpcError(id, -32602, 'query is required'),
              400,
              MCP_CORS_HEADERS,
            )
          }
          const hits = await ctx.runQuery(internal.mcp.toolSearchLectures, {
            query: queryText,
            moduleCode: typeof args.moduleCode === 'string' ? args.moduleCode : undefined,
            limit: typeof args.limit === 'number' ? args.limit : undefined,
          })
          const textSummary = hits
            .map(
              (h) =>
                `- [${h.moduleCode}] ${h.title} (${h.lectureDateIso}${h.matchedTimestamp ? ` @ ${h.matchedTimestamp}` : ''})\n  Excerpt: ${h.matchedExcerpt}`,
            )
            .join('\n')
          return jsonResponse(
            jsonRpcResult(id, {
              content: [{ type: 'text', text: textSummary || `No transcripts matched "${queryText}".` }],
              structuredContent: { query: queryText, hits },
            }),
            200,
            MCP_CORS_HEADERS,
          )
        }

        if (name === 'get_lecture_transcript') {
          const lecture = await ctx.runQuery(internal.mcp.toolGetLectureTranscript, {
            lectureId: typeof args.lectureId === 'string' ? args.lectureId : undefined,
            titleQuery: typeof args.titleQuery === 'string' ? args.titleQuery : undefined,
            moduleCode: typeof args.moduleCode === 'string' ? args.moduleCode : undefined,
          })
          if (!lecture) {
            return jsonResponse(
              jsonRpcResult(id, {
                isError: true,
                content: [{ type: 'text', text: 'Lecture not found.' }],
              }),
              200,
              MCP_CORS_HEADERS,
            )
          }
          const body = [
            `# ${lecture.moduleCode} — ${lecture.title} (${lecture.lectureDateIso})`,
            lecture.summary ? `Summary: ${lecture.summary}` : '',
            lecture.notes ? `Notes:\n${lecture.notes}` : '',
            `Transcript:\n${lecture.transcriptTimestamped}`,
          ]
            .filter(Boolean)
            .join('\n\n')
          return jsonResponse(
            jsonRpcResult(id, {
              content: [{ type: 'text', text: body }],
              structuredContent: lecture,
            }),
            200,
            MCP_CORS_HEADERS,
          )
        }

        if (name === 'list_announcements') {
          const notices = await ctx.runQuery(internal.mcp.toolListAnnouncements, {
            moduleCode: typeof args.moduleCode === 'string' ? args.moduleCode : undefined,
            unreadOnly: typeof args.unreadOnly === 'boolean' ? args.unreadOnly : undefined,
            limit: typeof args.limit === 'number' ? args.limit : undefined,
          })
          const textSummary = notices
            .map((n) => `- [${n.moduleCode}] ${n.title} (${n.postedAtIso.slice(0, 10)}): ${n.body}`)
            .join('\n')
          return jsonResponse(
            jsonRpcResult(id, {
              content: [{ type: 'text', text: textSummary || 'No announcements found.' }],
              structuredContent: { announcements: notices },
            }),
            200,
            MCP_CORS_HEADERS,
          )
        }

        if (name === 'save_study_note') {
          const note = typeof args.note === 'string' ? args.note : ''
          if (!note.trim()) {
            return jsonResponse(
              jsonRpcError(id, -32602, 'note is required'),
              400,
              MCP_CORS_HEADERS,
            )
          }
          const result = await ctx.runMutation(internal.mcp.toolSaveStudyNote, {
            lectureId: typeof args.lectureId === 'string' ? args.lectureId : undefined,
            titleQuery: typeof args.titleQuery === 'string' ? args.titleQuery : undefined,
            note,
            mode: args.mode === 'replace' ? 'replace' : 'append',
          })
          return jsonResponse(
            jsonRpcResult(id, {
              isError: !result.ok,
              content: [
                {
                  type: 'text',
                  text: result.ok
                    ? `Saved study note to "${result.title}" in Juniper.`
                    : `Could not save note: ${result.error}`,
                },
              ],
              structuredContent: result,
            }),
            200,
            MCP_CORS_HEADERS,
          )
        }

        if (name === 'create_custom_deadline') {
          const title = typeof args.title === 'string' ? args.title : ''
          const dueAtIso = typeof args.dueAtIso === 'string' ? args.dueAtIso : ''
          if (!title.trim() || !dueAtIso.trim()) {
            return jsonResponse(
              jsonRpcError(id, -32602, 'title and dueAtIso are required'),
              400,
              MCP_CORS_HEADERS,
            )
          }
          const validKinds = ['assignment', 'exam', 'lab', 'reading', 'quiz', 'other'] as const
          const kind = validKinds.includes(args.kind as (typeof validKinds)[number])
            ? (args.kind as (typeof validKinds)[number])
            : 'other'
          const validPriorities = ['low', 'medium', 'high'] as const
          const priority = validPriorities.includes(args.priority as (typeof validPriorities)[number])
            ? (args.priority as (typeof validPriorities)[number])
            : 'medium'

          const result = await ctx.runMutation(internal.mcp.toolCreateCustomDeadline, {
            title,
            dueAtIso,
            moduleCode: typeof args.moduleCode === 'string' ? args.moduleCode : undefined,
            kind,
            priority,
            description: typeof args.description === 'string' ? args.description : undefined,
          })
          return jsonResponse(
            jsonRpcResult(id, {
              isError: !result.ok,
              content: [
                {
                  type: 'text',
                  text: result.ok
                    ? `Created custom deadline "${result.title}" due ${result.dueAtIso} in Juniper Planner.`
                    : `Failed to create deadline: ${result.error}`,
                },
              ],
              structuredContent: result,
            }),
            200,
            MCP_CORS_HEADERS,
          )
        }

        return jsonResponse(
          jsonRpcError(id, -32601, `Unknown tool: ${name}`),
          404,
          MCP_CORS_HEADERS,
        )
      } catch (err) {
        return jsonResponse(
          jsonRpcError(id, -32000, err instanceof Error ? err.message : String(err)),
          500,
          MCP_CORS_HEADERS,
        )
      }
    }

    return jsonResponse(
      jsonRpcError(id, -32601, `Method not found: ${method}`),
      404,
      MCP_CORS_HEADERS,
    )
  }),
})

export default http
