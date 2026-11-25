import fs from 'node:fs/promises'
import path from 'node:path'
import {
  classifyMaterialKind,
  inferModuleCode,
  parseIcalDeadlines,
  parseTranscript,
} from '../../src/lib/parsers'
import type { SyncPayload } from './types'

const TRANSCRIPT_EXTS = new Set(['.vtt', '.srt', '.txt'])
const MATERIAL_EXTS = new Set([
  '.pdf',
  '.ppt',
  '.pptx',
  '.key',
  '.doc',
  '.docx',
  '.md',
  '.zip',
  '.ipynb',
])

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.md': 'text/markdown',
  '.zip': 'application/zip',
  '.ipynb': 'application/json',
}

async function walkFiles(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true })
  const out: string[] = []
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...(await walkFiles(full)))
    } else if (entry.isFile()) {
      out.push(full)
    }
  }
  return out
}

function parseDateFromName(name: string, fallbackMs: number): number {
  const match = name.match(/(20\d{2})[-_](\d{2})[-_](\d{2})/)
  if (match) {
    const ts = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 10, 0)
    if (!Number.isNaN(ts)) return ts
  }
  return fallbackMs
}

function humanizeFileTitle(fileName: string): string {
  return fileName
    .replace(/\.[^.]+$/, '')
    .replace(/^(20\d{2}[-_]\d{2}[-_]\d{2})[-_\s]*/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Scans a local directory of downloaded Panopto transcripts (.vtt/.srt/.txt),
 * lecture slides (.pdf/.pptx), and Minerva iCal (.ics) exports into a SyncPayload.
 *
 * Expected layout (flexible):
 *   my-folder/
 *     COMP3811/
 *       2026-10-14-lecture-03-brdf.vtt
 *       Week03_Slides.pdf
 *     minerva-calendar.ics
 */
export async function scanLocalDirectory(
  rootDir: string,
  log: (msg: string) => void,
): Promise<SyncPayload> {
  const absRoot = path.resolve(rootDir)
  const files = await walkFiles(absRoot)
  log(`Scanning ${files.length} files in ${absRoot}`)

  const payload: SyncPayload = {
    modules: [],
    lectures: [],
    materials: [],
    deadlines: [],
    announcements: [],
    grades: [],
    discoveredPanoptoIds: [],
  }

  const seenModules = new Set<string>()
  const ensureModule = (code: string) => {
    if (seenModules.has(code)) return
    seenModules.add(code)
    payload.modules.push({
      code,
      name: code,
      term: '2026/27',
      externalId: `local_mod_${code}`,
    })
  }

  for (const filePath of files) {
    const ext = path.extname(filePath).toLowerCase()
    const rel = path.relative(absRoot, filePath)
    const fileName = path.basename(filePath)
    const stat = await fs.stat(filePath)

    if (ext === '.ics') {
      const ics = await fs.readFile(filePath, 'utf8')
      const parsed = parseIcalDeadlines(ics)
      for (const d of parsed) {
        if (d.moduleCode) ensureModule(d.moduleCode)
        payload.deadlines.push(d)
      }
      log(`Parsed ${parsed.length} deadlines from ${rel}`)
      continue
    }

    const topFolder = rel.split(path.sep)[0] ?? ''
    const moduleCode =
      inferModuleCode(rel) ??
      (topFolder && topFolder !== fileName
        ? topFolder.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
        : 'GENERAL')

    ensureModule(moduleCode)

    if (TRANSCRIPT_EXTS.has(ext)) {
      const raw = await fs.readFile(filePath, 'utf8')
      const parsed = parseTranscript(raw, fileName)
      const title = humanizeFileTitle(fileName) || fileName
      const weekMatch = rel.match(/\b(?:week|w|lecture|lec)\s*0?(\d{1,2})\b/i)
      payload.lectures.push({
        moduleCode,
        title,
        lectureDate: parseDateFromName(fileName, stat.mtimeMs),
        weekNumber: weekMatch ? Number(weekMatch[1]) : undefined,
        externalId: `local_lec_${moduleCode}_${fileName}`,
        transcriptText: parsed.plainText,
        transcriptSegments: parsed.segments,
        transcriptFormat: parsed.format,
        topics: [],
      })
      log(`Parsed transcript [${moduleCode}] ${title} (${parsed.segments.length} cues)`)
      continue
    }

    if (MATERIAL_EXTS.has(ext)) {
      const title = humanizeFileTitle(fileName) || fileName
      const weekMatch = rel.match(/\b(?:week|w)\s*0?(\d{1,2})\b/i)
      payload.materials.push({
        moduleCode,
        title,
        kind: classifyMaterialKind(fileName, title),
        fileName,
        mimeType: MIME_BY_EXT[ext] ?? 'application/octet-stream',
        fileSizeBytes: stat.size,
        localFilePath: filePath,
        externalId: `local_mat_${moduleCode}_${fileName}`,
        weekNumber: weekMatch ? Number(weekMatch[1]) : undefined,
      })
      log(`Queued material [${moduleCode}] ${fileName}`)
    }
  }

  return payload
}
