import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { formatTimestamp } from '../../src/lib/format'
import type { SyncPayload } from './types'

export interface UploadConfig {
  convexSiteUrl?: string
  syncToken?: string
  dataDir: string
  dryRun?: boolean
  source: 'playwright' | 'kernel-cloud' | 'local-import' | 'ical' | 'manual'
  log: (msg: string) => void
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72)
}

/**
 * Writes a clean, deterministic local mirror in `./data/` so local AI agents
 * (Claude Code, Codex, etc.) can read transcripts and deadlines directly on disk.
 */
export async function writeLocalMirror(
  dataDir: string,
  payload: SyncPayload,
  log: (msg: string) => void,
): Promise<void> {
  await fs.mkdir(dataDir, { recursive: true })

  for (const lecture of payload.lectures) {
    const dir = path.join(dataDir, 'modules', lecture.moduleCode, 'lectures')
    await fs.mkdir(dir, { recursive: true })
    const datePrefix = new Date(lecture.lectureDate).toISOString().slice(0, 10)
    const file = path.join(dir, `${datePrefix}-${slugify(lecture.title)}.md`)
    const mdLines = [
      `# ${lecture.moduleCode} — ${lecture.title}`,
      `- Date: ${datePrefix}`,
      lecture.panoptoUrl ? `- Panopto: ${lecture.panoptoUrl}` : '',
      '',
      '## Transcript',
      '',
      ...(lecture.transcriptSegments.length > 0
        ? lecture.transcriptSegments.map(
            (s) =>
              `**[${formatTimestamp(s.startSeconds)}]**${s.speaker ? ` *${s.speaker}:*` : ''} ${s.text}`,
          )
        : [lecture.transcriptText || '_No transcript captured yet._']),
      '',
    ].filter((l) => l !== undefined)
    await fs.writeFile(file, mdLines.join('\n'), 'utf8')
  }

  await fs.writeFile(
    path.join(dataDir, 'deadlines.json'),
    JSON.stringify(payload.deadlines, null, 2),
    'utf8',
  )
  await fs.writeFile(
    path.join(dataDir, 'modules.json'),
    JSON.stringify(payload.modules, null, 2),
    'utf8',
  )
  await fs.writeFile(
    path.join(dataDir, 'announcements.json'),
    JSON.stringify(payload.announcements, null, 2),
    'utf8',
  )
  await fs.writeFile(
    path.join(dataDir, 'grades.json'),
    JSON.stringify(payload.grades ?? [], null, 2),
    'utf8',
  )

  log(`Wrote local agent-ready mirror to ${dataDir}`)
}

export class ConvexSyncClient {
  private baseUrl: string
  private headers: Record<string, string>

  constructor(convexSiteUrl: string, syncToken?: string) {
    this.baseUrl = convexSiteUrl.replace(/\/$/, '')
    this.headers = { 'Content-Type': 'application/json' }
    if (syncToken) {
      this.headers.Authorization = `Bearer ${syncToken}`
    }
  }

  private async postJson<T>(endpoint: string, body: unknown): Promise<T> {
    const res = await fetch(`${this.baseUrl}${endpoint}`, {
      method: 'POST',
      headers: this.headers,
      body: JSON.stringify(body),
    })
    if (!res.ok) {
      const text = await res.text()
      throw new Error(`Convex HTTP ${endpoint} failed (${res.status}): ${text}`)
    }
    return (await res.json()) as T
  }

  async startRun(
    source: 'playwright' | 'kernel-cloud' | 'local-import' | 'ical' | 'manual',
    message?: string,
  ): Promise<string> {
    const res = await this.postJson<{ runId: string }>('/api/sync/start', {
      source,
      message,
    })
    return res.runId
  }

  async checkHashes(hashes: string[]): Promise<Record<string, string>> {
    if (hashes.length === 0) return {}
    const res = await this.postJson<{ existing: Record<string, string> }>(
      '/api/sync/check-hashes',
      { hashes },
    )
    return res.existing
  }

  async uploadFile(filePath: string, mimeType = 'application/octet-stream'): Promise<string> {
    const { uploadUrl } = await this.postJson<{ uploadUrl: string }>(
      '/api/sync/upload-url',
      {},
    )
    const bytes = await fs.readFile(filePath)
    const uploadRes = await fetch(uploadUrl, {
      method: 'POST',
      headers: { 'Content-Type': mimeType },
      body: bytes,
    })
    if (!uploadRes.ok) {
      throw new Error(`Convex storage upload failed (${uploadRes.status})`)
    }
    const { storageId } = (await uploadRes.json()) as { storageId: string }
    return storageId
  }

  async upsertBatch(payload: Omit<SyncPayload, 'discoveredPanoptoIds'>) {
    return await this.postJson<{
      ok: boolean
      stats: {
        modules: number
        lectures: number
        transcripts: number
        materials: number
        deadlines: number
        announcements: number
        grades?: number
      }
    }>('/api/sync/batch', payload)
  }

  async finishRun(args: {
    runId: string
    status: 'success' | 'auth_required' | 'failed'
    stats: {
      modules: number
      lectures: number
      transcripts: number
      materials: number
      deadlines: number
      announcements: number
      grades?: number
    }
    message?: string
    logs: string[]
  }): Promise<void> {
    await this.postJson('/api/sync/finish', args)
  }
}

export async function pushSyncPayload(
  payload: SyncPayload,
  config: UploadConfig,
  runLogs: string[],
): Promise<void> {
  await writeLocalMirror(config.dataDir, payload, config.log)

  if (config.dryRun) {
    config.log('Dry-run enabled — skipping upload to Convex.')
    return
  }

  if (!config.convexSiteUrl) {
    config.log(
      'CONVEX_SITE_URL not configured in .env.local — saved local mirror only. Set CONVEX_SITE_URL to upload to Juniper.',
    )
    return
  }

  const client = new ConvexSyncClient(config.convexSiteUrl, config.syncToken)
  const runId = await client.startRun(config.source, 'Deterministic sync in progress')

  try {
    // 1. Deduplicate slide/PDF files by SHA-256 hash before uploading to Convex Storage
    for (const mat of payload.materials) {
      if (mat.localFilePath && !mat.contentHash) {
        const buf = await fs.readFile(mat.localFilePath)
        mat.contentHash = crypto.createHash('sha256').update(buf).digest('hex')
        mat.fileSizeBytes = buf.byteLength
      }
    }

    const hashes = payload.materials
      .map((m) => m.contentHash)
      .filter((h): h is string => Boolean(h))

    const existingStorageByHash = await client.checkHashes(hashes)

    let uploadedCount = 0
    for (const mat of payload.materials) {
      if (!mat.localFilePath) continue
      if (mat.contentHash && existingStorageByHash[mat.contentHash]) {
        mat.storageId = existingStorageByHash[mat.contentHash]
        continue
      }
      mat.storageId = await client.uploadFile(
        mat.localFilePath,
        mat.mimeType ?? 'application/octet-stream',
      )
      uploadedCount++
      config.log(`Uploaded file to Convex Storage: ${mat.fileName}`)
    }

    if (uploadedCount > 0) {
      config.log(`Uploaded ${uploadedCount} new slide/material files`)
    }

    // 2. Strip localFilePath and push structured batches to Convex in safe chunk sizes
    //    (prevents hitting Convex per-mutation payload/write limits on 50+ full transcripts)
    const cleanMaterials = payload.materials.map(({ localFilePath: _drop, ...rest }) => rest)
    const totalStats = {
      modules: 0,
      lectures: 0,
      transcripts: 0,
      materials: 0,
      deadlines: 0,
      announcements: 0,
      grades: 0,
    }

    const addStats = (s: {
      modules: number
      lectures: number
      transcripts: number
      materials: number
      deadlines: number
      announcements: number
      grades?: number
    }) => {
      totalStats.modules += s.modules
      totalStats.lectures += s.lectures
      totalStats.transcripts += s.transcripts
      totalStats.materials += s.materials
      totalStats.deadlines += s.deadlines
      totalStats.announcements += s.announcements
      totalStats.grades += s.grades ?? 0
    }

    if (
      payload.modules.length > 0 ||
      payload.deadlines.length > 0 ||
      payload.announcements.length > 0 ||
      payload.grades.length > 0
    ) {
      const { stats } = await client.upsertBatch({
        modules: payload.modules,
        lectures: [],
        materials: [],
        deadlines: payload.deadlines,
        announcements: payload.announcements,
        grades: payload.grades,
      })
      addStats(stats)
    }

    const LECTURE_CHUNK = 5
    for (let i = 0; i < payload.lectures.length; i += LECTURE_CHUNK) {
      const chunk = payload.lectures.slice(i, i + LECTURE_CHUNK)
      const { stats } = await client.upsertBatch({
        modules: [],
        lectures: chunk,
        materials: [],
        deadlines: [],
        announcements: [],
        grades: [],
      })
      addStats(stats)
    }

    const MATERIAL_CHUNK = 25
    for (let i = 0; i < cleanMaterials.length; i += MATERIAL_CHUNK) {
      const chunk = cleanMaterials.slice(i, i + MATERIAL_CHUNK)
      const { stats } = await client.upsertBatch({
        modules: [],
        lectures: [],
        materials: chunk,
        deadlines: [],
        announcements: [],
        grades: [],
      })
      addStats(stats)
    }

    await client.finishRun({
      runId,
      status: 'success',
      stats: totalStats,
      message: `Synced ${totalStats.modules} modules, ${totalStats.transcripts} transcripts, ${totalStats.materials} materials, ${totalStats.deadlines} deadlines, ${totalStats.grades} grades`,
      logs: runLogs,
    })

    config.log(
      `Convex upload complete: ${totalStats.modules} modules, ${totalStats.lectures} lectures (${totalStats.transcripts} transcripts), ${totalStats.materials} materials, ${totalStats.deadlines} deadlines, ${totalStats.announcements} announcements, ${totalStats.grades} grades.`,
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    await client
      .finishRun({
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
        message,
        logs: [...runLogs, `[ERROR] ${message}`],
      })
      .catch(() => undefined)
    throw err
  }
}
