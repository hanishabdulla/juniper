import type { TranscriptSegment } from '../../src/lib/parsers'

export interface SyncModuleInput {
  code: string
  name: string
  term: string
  instructor?: string
  credits?: number
  description?: string
  externalId?: string
  minervaUrl?: string
  panoptoFolderUrl?: string
}

export interface SyncLectureInput {
  moduleCode: string
  title: string
  lectureDate: number
  durationSeconds?: number
  weekNumber?: number
  externalId?: string
  panoptoUrl?: string
  transcriptText: string
  transcriptSegments: TranscriptSegment[]
  transcriptFormat?: string
  summary?: string
  topics?: string[]
}

export interface SyncMaterialInput {
  moduleCode: string
  lectureExternalId?: string
  title: string
  kind: 'slides' | 'reading' | 'lab' | 'handout' | 'other'
  fileName: string
  mimeType?: string
  fileSizeBytes?: number
  localFilePath?: string
  contentHash?: string
  storageId?: string
  sourceUrl?: string
  externalId?: string
  extractedText?: string
  weekNumber?: number
}

export interface SyncDeadlineInput {
  moduleCode?: string
  title: string
  kind: 'assignment' | 'exam' | 'lab' | 'reading' | 'quiz' | 'other'
  dueAt: number
  priority?: 'low' | 'medium' | 'high'
  weightPercent?: number
  description?: string
  sourceUrl?: string
  externalId?: string
}

export interface SyncAnnouncementInput {
  moduleCode?: string
  title: string
  body: string
  postedAt: number
  externalId?: string
  sourceUrl?: string
}

export interface SyncGradeInput {
  moduleCode: string
  title: string
  category?: string
  score?: number
  possible?: number
  percentage?: number
  displayGrade?: string
  status: string
  isCalculated: boolean
  dueAt?: number
  gradedAt?: number
  feedback?: string
  externalId?: string
}

export interface SyncPayload {
  modules: SyncModuleInput[]
  lectures: SyncLectureInput[]
  materials: SyncMaterialInput[]
  deadlines: SyncDeadlineInput[]
  announcements: SyncAnnouncementInput[]
  grades: SyncGradeInput[]
  discoveredPanoptoIds: Array<{ sessionId: string; moduleCode: string; title?: string }>
}

export class AuthExpiredError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AuthExpiredError'
  }
}
