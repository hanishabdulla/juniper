import type { Doc } from './_generated/dataModel'

export type AutoDeadlineState =
  | 'graded'
  | 'submitted'
  | 'exempt'
  | 'past_due'
  | 'upcoming'

export interface ResolvedDeadlineMeta {
  status: 'todo' | 'done'
  autoState: AutoDeadlineState
  gradeDisplay?: string
  gradePercentage?: number
  isManual: boolean
}

function extractGradeColumnId(externalId?: string): string | null {
  if (!externalId) return null
  const match = externalId.match(/^minerva_grade_(_[^_]+_\d+)_(.+)$/)
  return match?.[2] ?? null
}

function extractCalendarColumnId(externalId?: string): string | null {
  if (!externalId || !externalId.startsWith('minerva_cal_')) return null
  return externalId.slice('minerva_cal_'.length) || null
}

function normalizeAssessmentTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\b[a-z]{4}\s*\d{4}\b/g, ' ')
    .replace(/[\[\(\-–—]*\s*late\s*\/\s*resubmissions?\s*[\]\)]*/g, ' ')
    .replace(/[\[\(\-–—]*\s*on[\s-]*time\s*[\]\)]*/g, ' ')
    .replace(/[^a-z0-9.]+/g, ' ')
    .trim()
}

function isLateShadowTitle(title: string): boolean {
  return /\blate\s*\/\s*resubmission/i.test(title)
}

export function buildGradeLookup(grades: Array<Doc<'grades'>>) {
  const byColumnId = new Map<string, Doc<'grades'>>()
  const byModuleAndTitle = new Map<string, Doc<'grades'>>()

  for (const g of grades) {
    if (g.isCalculated) continue
    const colId = extractGradeColumnId(g.externalId)
    if (colId) {
      byColumnId.set(colId, g)
    }
    const norm = normalizeAssessmentTitle(g.title)
    if (norm) {
      const key = `${g.moduleId}::${norm}`
      const prev = byModuleAndTitle.get(key)
      // Prefer graded/submitted entries over ungraded ones on title collisions
      if (
        !prev ||
        (prev.status === 'ungraded' && g.status !== 'ungraded')
      ) {
        byModuleAndTitle.set(key, g)
      }
    }
  }

  return { byColumnId, byModuleAndTitle }
}

export function resolveDeadlineMeta(
  deadline: Doc<'deadlines'>,
  lookup: ReturnType<typeof buildGradeLookup>,
  now: number,
): ResolvedDeadlineMeta {
  const isManual = !deadline.externalId
  const isLateShadow = isLateShadowTitle(deadline.title)

  let matchedGrade: Doc<'grades'> | undefined
  const colId = extractCalendarColumnId(deadline.externalId)
  if (colId) {
    matchedGrade = lookup.byColumnId.get(colId)
  }

  if (!matchedGrade && deadline.moduleId) {
    const norm = normalizeAssessmentTitle(deadline.title)
    if (norm) {
      const candidate = lookup.byModuleAndTitle.get(`${deadline.moduleId}::${norm}`)
      if (candidate) {
        if (isLateShadow) {
          // Only auto-complete a LATE/RESUBMISSIONS shadow deadline if the on-time
          // submission was submitted, exempt, or graded with a non-zero mark
          const completedOnTime =
            candidate.status === 'submitted' ||
            candidate.status === 'exempt' ||
            (candidate.status === 'graded' &&
              (candidate.score === undefined || candidate.score > 0))
          if (completedOnTime) {
            matchedGrade = candidate
          }
        } else {
          matchedGrade = candidate
        }
      }
    }
  }

  if (matchedGrade) {
    if (matchedGrade.status === 'graded') {
      return {
        status: 'done',
        autoState: 'graded',
        gradeDisplay: matchedGrade.displayGrade,
        gradePercentage: matchedGrade.percentage,
        isManual,
      }
    }
    if (matchedGrade.status === 'submitted') {
      return {
        status: 'done',
        autoState: 'submitted',
        isManual,
      }
    }
    if (matchedGrade.status === 'exempt') {
      return {
        status: 'done',
        autoState: 'exempt',
        isManual,
      }
    }
  }

  return {
    status: 'todo',
    autoState: deadline.dueAt < now ? 'past_due' : 'upcoming',
    isManual,
  }
}
