export const OPENAI_API_BASE = 'https://api.openai.com/v1'

export function isOpenAiConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY.trim().length > 0)
}

export function getOpenAiApiKey(): string {
  const key = process.env.OPENAI_API_KEY?.trim()
  if (!key) {
    throw new Error(
      'OPENAI_API_KEY is not set in Convex environment. Run: npx convex env set OPENAI_API_KEY "sk-..."',
    )
  }
  return key
}

export function getOpenAiModels() {
  return {
    workhorse: process.env.OPENAI_MODEL?.trim() || 'gpt-6.2-sol',
    fast: process.env.OPENAI_FAST_MODEL?.trim() || 'gpt-6-luna',
    reasoning: process.env.OPENAI_REASONING_MODEL?.trim() || 'gpt-6.2-astra',
    realtime: process.env.OPENAI_REALTIME_MODEL?.trim() || 'gpt-realtime-2.1',
    realtimeVoice: process.env.OPENAI_REALTIME_VOICE?.trim() || 'marin',
  }
}

export async function openaiJson<T>(
  path: string,
  init: {
    method?: string
    body?: unknown
    headers?: Record<string, string>
  } = {},
): Promise<T> {
  const apiKey = getOpenAiApiKey()
  const res = await fetch(`${OPENAI_API_BASE}${path}`, {
    method: init.method ?? 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  })

  const rawText = await res.text()
  let parsed: unknown = null
  try {
    parsed = rawText ? JSON.parse(rawText) : null
  } catch {
    parsed = { raw: rawText }
  }

  if (!res.ok) {
    const errMsg =
      typeof parsed === 'object' &&
      parsed !== null &&
      'error' in parsed &&
      typeof (parsed as { error?: { message?: unknown } }).error?.message === 'string'
        ? (parsed as { error: { message: string } }).error.message
        : rawText || `HTTP ${res.status}`
    throw new Error(`OpenAI API ${init.method ?? 'POST'} ${path} failed (${res.status}): ${errMsg}`)
  }

  return parsed as T
}

export interface ResponsesApiOutputItem {
  type: string
  role?: string
  content?: Array<{
    type: string
    text?: string
    annotations?: Array<{
      type: string
      file_id?: string
      filename?: string
      index?: number
    }>
  }>
  results?: Array<{
    file_id?: string
    filename?: string
    score?: number
    text?: string
  }>
}

export interface ResponsesApiResult {
  id: string
  model: string
  output_text?: string
  output?: ResponsesApiOutputItem[]
  usage?: {
    input_tokens?: number
    output_tokens?: number
    total_tokens?: number
  }
}

export function extractResponseText(resp: ResponsesApiResult): string {
  if (typeof resp.output_text === 'string' && resp.output_text.trim().length > 0) {
    return resp.output_text.trim()
  }
  const chunks: string[] = []
  for (const item of resp.output ?? []) {
    if (item.type === 'message' && Array.isArray(item.content)) {
      for (const part of item.content) {
        if ((part.type === 'output_text' || part.type === 'text') && typeof part.text === 'string') {
          chunks.push(part.text)
        }
      }
    }
  }
  return chunks.join('\n').trim()
}

export function extractFileCitations(
  resp: ResponsesApiResult,
): Array<{ fileId: string; filename: string }> {
  const seen = new Set<string>()
  const citations: Array<{ fileId: string; filename: string }> = []

  for (const item of resp.output ?? []) {
    if (item.type === 'message' && Array.isArray(item.content)) {
      for (const part of item.content) {
        for (const ann of part.annotations ?? []) {
          if (ann.type === 'file_citation' && ann.file_id && !seen.has(ann.file_id)) {
            seen.add(ann.file_id)
            citations.push({
              fileId: ann.file_id,
              filename: ann.filename ?? ann.file_id,
            })
          }
        }
      }
    }
    if (item.type === 'file_search_call' && Array.isArray(item.results)) {
      for (const r of item.results) {
        if (r.file_id && !seen.has(r.file_id)) {
          seen.add(r.file_id)
          citations.push({
            fileId: r.file_id,
            filename: r.filename ?? r.file_id,
          })
        }
      }
    }
  }

  return citations
}

export async function uploadOpenAiFile(args: {
  filename: string
  content: BlobPart
  mimeType: string
  purpose?: 'assistants' | 'user_data'
}): Promise<{ id: string; filename: string }> {
  const apiKey = getOpenAiApiKey()
  const form = new FormData()
  const blob = new Blob([args.content], { type: args.mimeType })
  form.append('file', blob, args.filename)
  form.append('purpose', args.purpose ?? 'assistants')

  const res = await fetch(`${OPENAI_API_BASE}/files`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  })
  const text = await res.text()
  if (!res.ok) {
    throw new Error(`OpenAI file upload failed (${res.status}): ${text}`)
  }
  return JSON.parse(text) as { id: string; filename: string }
}

export async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload))
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}
