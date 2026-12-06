import { describe, expect, it } from 'vitest'
import {
  JUNIPER_MCP_EVENTS,
  JUNIPER_MCP_TOOLS,
  JUNIPER_WIDGET_RESOURCES,
  buildJuniperDotPrompt,
  jsonRpcError,
  jsonRpcResult,
  renderWidgetHtml,
} from '../../convex/mcpProtocol'
import {
  extractFileCitations,
  extractResponseText,
  hmacSha256Hex,
} from '../../convex/openaiClient'

describe('Layer 1: ChatGPT Dots MCP Protocol & Apps SDK Widgets', () => {
  it('registers all 8 read/write MCP tools and valid outputTemplate widget URIs', () => {
    const names = JUNIPER_MCP_TOOLS.map((t) => t.name)
    expect(names).toEqual([
      'list_modules',
      'get_upcoming_deadlines',
      'get_grades_summary',
      'search_lectures',
      'get_lecture_transcript',
      'list_announcements',
      'save_study_note',
      'create_custom_deadline',
    ])

    const resourceUris = new Set<string>(JUNIPER_WIDGET_RESOURCES.map((r) => r.uri))
    for (const tool of JUNIPER_MCP_TOOLS) {
      const meta = '_meta' in tool ? (tool._meta as Record<string, string>) : undefined
      if (meta?.['openai/outputTemplate']) {
        expect(resourceUris.has(meta['openai/outputTemplate'])).toBe(true)
      }
    }
  })

  it('renders Skybridge HTML widgets with window.openai hydration hooks', () => {
    for (const res of JUNIPER_WIDGET_RESOURCES) {
      expect(res.mimeType).toBe('text/html+skybridge')
      const html = renderWidgetHtml(res.uri)
      expect(html).not.toBeNull()
      expect(html).toContain('window.openai?.toolOutput')
      expect(html).toContain("window.addEventListener('openai:set_globals'")
    }
    expect(renderWidgetHtml('ui://widget/does-not-exist.html')).toBeNull()
  })

  it('exposes SEP-3415 MCP Event types for proactive ChatGPT Dots', () => {
    const names = JUNIPER_MCP_EVENTS.map((e) => e.name)
    expect(names).toContain('juniper.lecture.synced')
    expect(names).toContain('juniper.announcement.posted')
    expect(names).toContain('juniper.deadline.due_soon')
    expect(names).toContain('juniper.grade.released')
    for (const ev of JUNIPER_MCP_EVENTS) {
      expect(ev.deliveryModes).toContain('webhook')
      expect(ev.deliveryModes).toContain('poll')
    }
  })

  it('generates a ready-to-paste Juniper Dot prompt containing the live MCP URL', () => {
    const url = 'https://demo.convex.site/mcp'
    const prompt = buildJuniperDotPrompt(url)
    expect(prompt).toContain(url)
    expect(prompt).toContain('save_study_note')
    expect(prompt).toContain('create_custom_deadline')
    expect(prompt).toContain('juniper.lecture.synced')
  })

  it('formats valid JSON-RPC 2.0 responses and errors', () => {
    expect(jsonRpcResult(1, { ok: true })).toEqual({
      jsonrpc: '2.0',
      id: 1,
      result: { ok: true },
    })
    expect(jsonRpcError('abc', -32601, 'Not found')).toEqual({
      jsonrpc: '2.0',
      id: 'abc',
      error: { code: -32601, message: 'Not found' },
    })
  })
})

describe('Layer 2 & Events: OpenAI Responses Client Helpers', () => {
  it('extracts text from top-level output_text or nested message parts', () => {
    expect(
      extractResponseText({ id: 'resp_1', model: 'gpt-6.2-sol', output_text: '  Hello  ' }),
    ).toBe('Hello')

    expect(
      extractResponseText({
        id: 'resp_2',
        model: 'gpt-6.2-sol',
        output: [
          {
            type: 'message',
            role: 'assistant',
            content: [{ type: 'output_text', text: 'Nested answer' }],
          },
        ],
      }),
    ).toBe('Nested answer')
  })

  it('extracts and deduplicates file_search citations', () => {
    const cites = extractFileCitations({
      id: 'resp_3',
      model: 'gpt-6.2-sol',
      output: [
        {
          type: 'file_search_call',
          results: [
            { file_id: 'file_1', filename: 'COMP3611_W08.md' },
            { file_id: 'file_2', filename: 'COMP3811_PBR.pdf' },
          ],
        },
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text: 'Answer',
              annotations: [
                { type: 'file_citation', file_id: 'file_1', filename: 'COMP3611_W08.md' },
              ],
            },
          ],
        },
      ],
    })
    expect(cites).toEqual([
      { fileId: 'file_1', filename: 'COMP3611_W08.md' },
      { fileId: 'file_2', filename: 'COMP3811_PBR.pdf' },
    ])
  })

  it('computes deterministic HMAC-SHA256 webhook signatures for MCP Events', async () => {
    const sig1 = await hmacSha256Hex('top-secret', '{"event":"juniper.lecture.synced"}')
    const sig2 = await hmacSha256Hex('top-secret', '{"event":"juniper.lecture.synced"}')
    const sig3 = await hmacSha256Hex('other-secret', '{"event":"juniper.lecture.synced"}')
    expect(sig1).toHaveLength(64)
    expect(sig1).toBe(sig2)
    expect(sig1).not.toBe(sig3)
  })
})
