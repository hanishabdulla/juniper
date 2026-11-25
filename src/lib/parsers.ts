export interface TranscriptSegment {
  startSeconds: number
  endSeconds?: number
  speaker?: string
  text: string
}

export interface ParsedTranscript {
  plainText: string
  segments: TranscriptSegment[]
  format: 'vtt' | 'srt' | 'panopto-txt' | 'plain'
}

export interface ParsedDeadline {
  moduleCode?: string
  title: string
  kind: 'assignment' | 'exam' | 'lab' | 'reading' | 'quiz' | 'other'
  dueAt: number
  description?: string
  externalId?: string
}

const LEEDS_MODULE_RE = /(?:^|[^A-Z0-9])([A-Z]{4}\d{4}[A-Z]?)(?=$|[^A-Z0-9])/

export function inferModuleCode(text: string): string | undefined {
  const match = text.toUpperCase().match(LEEDS_MODULE_RE)
  return match?.[1]
}

export function classifyMaterialKind(
  fileName: string,
  title = '',
): 'slides' | 'reading' | 'lab' | 'handout' | 'other' {
  const lowerName = fileName.trim().toLowerCase()
  const hay = `${lowerName} ${title}`.toLowerCase()
  if (
    /\.(pptx?|key|odp)$/.test(lowerName) ||
    /(?:^|[^a-z])(slides?|lecture\s*\d+|deck)(?=$|[^a-z])/.test(hay)
  ) {
    return 'slides'
  }
  if (/(?:^|[^a-z])(lab\d*|worksheet|exercise|problem\s*sheet|coursework|cw\d+|spec(?:ification)?)(?=$|[^a-z])/.test(hay)) {
    return 'lab'
  }
  if (/(?:^|[^a-z])(paper|reading|chapter|article|journal|textbook|book)(?=$|[^a-z])/.test(hay)) {
    return 'reading'
  }
  if (/(?:^|[^a-z])(handout|rubric|syllabus|guide|template|notes|handbook)(?=$|[^a-z])/.test(hay)) {
    return 'handout'
  }
  return 'other'
}

export function classifyDeadlineKind(
  title: string,
  description = '',
): ParsedDeadline['kind'] {
  const hay = `${title} ${description}`.toLowerCase()
  if (/\bexam|test|midterm|viva\b/.test(hay)) return 'exam'
  if (/\bquiz|mcq\b/.test(hay)) return 'quiz'
  if (/\blab|practical|worksheet|problem\s*sheet\b/.test(hay)) return 'lab'
  if (/\breading|paper|chapter\b/.test(hay)) return 'reading'
  if (/\bcoursework|cw\d+|assignment|report|essay|dissertation|submission|project|deliverable\b/.test(hay)) {
    return 'assignment'
  }
  return 'other'
}

export function parseTimestampToSeconds(raw: string): number {
  const clean = raw.trim().replace(',', '.')
  const parts = clean.split(':').map((p) => Number.parseFloat(p))
  if (parts.some((n) => Number.isNaN(n))) return 0
  if (parts.length === 3) {
    return Math.round((parts[0] * 3600 + parts[1] * 60 + parts[2]) * 10) / 10
  }
  if (parts.length === 2) {
    return Math.round((parts[0] * 60 + parts[1]) * 10) / 10
  }
  return parts[0] ?? 0
}

function stripCaptionTags(text: string): { speaker?: string; text: string } {
  let speaker: string | undefined
  const voiceMatch = text.match(/<v\s+([^>]+)>/i)
  if (voiceMatch?.[1]) {
    speaker = voiceMatch[1].trim()
  }
  let cleaned = text
    .replace(/<\/?[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  if (!speaker) {
    const colonMatch = cleaned.match(/^([A-Z][A-Za-z.\s]{1,32}):\s+(.+)$/)
    if (colonMatch) {
      speaker = colonMatch[1].trim()
      cleaned = colonMatch[2].trim()
    }
  }
  return { speaker, text: cleaned }
}

/**
 * Deterministic parser for Panopto WebVTT (.vtt), SubRip (.srt),
 * Panopto plain-text timestamp downloads (.txt), and plain prose transcripts.
 */
export function parseTranscript(raw: string, fileName = ''): ParsedTranscript {
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim()
  if (!normalized) {
    return { plainText: '', segments: [], format: 'plain' }
  }

  const isVtt =
    /^WEBVTT/i.test(normalized) || fileName.toLowerCase().endsWith('.vtt')
  const hasCueArrows =
    /\d{1,2}:\d{2}(?::\d{2})?[.,]\d{2,3}\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?[.,]\d{2,3}/.test(
      normalized,
    )

  if (isVtt || hasCueArrows) {
    const blocks = normalized.split(/\n{2,}/)
    const segments: TranscriptSegment[] = []

    for (const block of blocks) {
      const lines = block
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
      if (lines.length === 0) continue
      if (/^(WEBVTT|NOTE|STYLE|REGION)/i.test(lines[0])) continue

      const arrowIdx = lines.findIndex((l) => l.includes('-->'))
      if (arrowIdx === -1) continue

      const timeLine = lines[arrowIdx]
      const timeMatch = timeLine.match(
        /(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})/,
      )
      if (!timeMatch) continue

      const startSeconds = parseTimestampToSeconds(timeMatch[1])
      const endSeconds = parseTimestampToSeconds(timeMatch[2])
      const body = lines.slice(arrowIdx + 1).join(' ')
      const { speaker, text } = stripCaptionTags(body)
      if (!text) continue

      // Merge tiny adjacent duplicate captions common in Panopto auto-captions
      const prev = segments[segments.length - 1]
      if (prev && prev.text === text) continue

      segments.push({
        startSeconds,
        endSeconds,
        speaker,
        text,
      })
    }

    const plainText = segments.map((s) => s.text).join(' ')
    return {
      plainText,
      segments,
      format: isVtt ? 'vtt' : 'srt',
    }
  }

  // Panopto plain-text download format:
  // Either "0:04:12\nSpoken text..." or "[00:04:12] Spoken text..."
  const lines = normalized.split('\n')
  const tsOnlyRe = /^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?$/
  const tsInlineRe = /^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s+(.+)$/

  const txtSegments: TranscriptSegment[] = []
  let currentStart: number | null = null
  let currentLines: string[] = []

  const flushTxt = () => {
    if (currentStart !== null && currentLines.length > 0) {
      const { speaker, text } = stripCaptionTags(currentLines.join(' '))
      if (text) {
        txtSegments.push({ startSeconds: currentStart, speaker, text })
      }
    }
    currentLines = []
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue
    const onlyMatch = line.match(tsOnlyRe)
    if (onlyMatch) {
      flushTxt()
      currentStart = parseTimestampToSeconds(onlyMatch[1])
      continue
    }
    const inlineMatch = line.match(tsInlineRe)
    if (inlineMatch) {
      flushTxt()
      currentStart = parseTimestampToSeconds(inlineMatch[1])
      currentLines.push(inlineMatch[2])
      continue
    }
    if (currentStart !== null) {
      currentLines.push(line)
    }
  }
  flushTxt()

  if (txtSegments.length > 0) {
    return {
      plainText: txtSegments.map((s) => s.text).join(' '),
      segments: txtSegments,
      format: 'panopto-txt',
    }
  }

  // Plain prose fallback: split paragraphs into synthetic segments
  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  return {
    plainText: paragraphs.join('\n\n'),
    segments: paragraphs.map((text, idx) => ({
      startSeconds: idx * 60,
      text,
    })),
    format: 'plain',
  }
}

function parseIcalDate(rawValue: string): number | null {
  const val = rawValue.trim()
  // YYYYMMDDTHHMMSSZ or YYYYMMDDTHHMMSS
  const dtMatch = val.match(
    /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/,
  )
  if (dtMatch) {
    const [, y, mo, d, h, mi, s, z] = dtMatch
    if (z === 'Z') {
      return Date.UTC(
        Number(y),
        Number(mo) - 1,
        Number(d),
        Number(h),
        Number(mi),
        Number(s),
      )
    }
    return new Date(
      Number(y),
      Number(mo) - 1,
      Number(d),
      Number(h),
      Number(mi),
      Number(s),
    ).getTime()
  }

  // Date-only YYYYMMDD
  const dateOnly = val.match(/^(\d{4})(\d{2})(\d{2})$/)
  if (dateOnly) {
    const [, y, mo, d] = dateOnly
    return new Date(Number(y), Number(mo) - 1, Number(d), 23, 59, 0).getTime()
  }

  const fallback = Date.parse(val)
  return Number.isNaN(fallback) ? null : fallback
}

function unescapeIcalText(val: string): string {
  return val
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim()
}

/**
 * Deterministic RFC 5545 iCalendar (.ics) parser for Minerva Blackboard calendar feeds.
 */
export function parseIcalDeadlines(icsText: string): ParsedDeadline[] {
  // Unfold folded lines (CRLF/LF followed by single space or tab)
  const unfolded = icsText
    .replace(/\r\n/g, '\n')
    .replace(/\n[ \t]/g, '')

  const lines = unfolded.split('\n')
  const items: ParsedDeadline[] = []
  let inEvent = false
  let fields: Record<string, string> = {}

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (line === 'BEGIN:VEVENT' || line === 'BEGIN:VTODO') {
      inEvent = true
      fields = {}
      continue
    }
    if (line === 'END:VEVENT' || line === 'END:VTODO') {
      inEvent = false
      const summary = fields.SUMMARY ? unescapeIcalText(fields.SUMMARY) : ''
      const rawDate = fields.DUE ?? fields.DTEND ?? fields.DTSTART
      const dueAt = rawDate ? parseIcalDate(rawDate) : null
      if (summary && dueAt) {
        const description = fields.DESCRIPTION
          ? unescapeIcalText(fields.DESCRIPTION)
          : undefined
        const moduleCode =
          inferModuleCode(summary) ??
          (description ? inferModuleCode(description) : undefined) ??
          (fields.CATEGORIES ? inferModuleCode(fields.CATEGORIES) : undefined)
        items.push({
          moduleCode,
          title: summary,
          kind: classifyDeadlineKind(summary, description),
          dueAt,
          description,
          externalId: fields.UID ? `ical_${fields.UID}` : undefined,
        })
      }
      continue
    }
    if (!inEvent) continue
    const sep = line.indexOf(':')
    if (sep === -1) continue
    const keyPart = line.slice(0, sep).split(';')[0].toUpperCase()
    const value = line.slice(sep + 1)
    fields[keyPart] = value
  }

  return items.sort((a, b) => a.dueAt - b.dueAt)
}
