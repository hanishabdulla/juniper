import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'

export const transcriptSegmentValidator = v.object({
  startSeconds: v.number(),
  endSeconds: v.optional(v.number()),
  speaker: v.optional(v.string()),
  text: v.string(),
})

export const materialKindValidator = v.union(
  v.literal('slides'),
  v.literal('reading'),
  v.literal('lab'),
  v.literal('handout'),
  v.literal('other'),
)

export const deadlineKindValidator = v.union(
  v.literal('assignment'),
  v.literal('exam'),
  v.literal('lab'),
  v.literal('reading'),
  v.literal('quiz'),
  v.literal('other'),
)

export const deadlineStatusValidator = v.union(
  v.literal('todo'),
  v.literal('in_progress'),
  v.literal('done'),
)

export const priorityValidator = v.union(
  v.literal('low'),
  v.literal('medium'),
  v.literal('high'),
)

export const examHintValidator = v.object({
  timestampSeconds: v.optional(v.number()),
  hint: v.string(),
  category: v.string(), // exam | coursework | formula | pitfall | reading
})

export default defineSchema({
  modules: defineTable({
    code: v.string(),
    name: v.string(),
    term: v.string(),
    instructor: v.optional(v.string()),
    color: v.string(),
    credits: v.optional(v.number()),
    description: v.optional(v.string()),
    externalId: v.optional(v.string()),
    minervaUrl: v.optional(v.string()),
    panoptoFolderUrl: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index('by_code', ['code'])
    .index('by_external_id', ['externalId']),

  lectures: defineTable({
    moduleId: v.id('modules'),
    title: v.string(),
    lectureDate: v.number(), // epoch ms
    durationSeconds: v.optional(v.number()),
    weekNumber: v.optional(v.number()),
    externalId: v.optional(v.string()), // Panopto session ID
    panoptoUrl: v.optional(v.string()),
    transcriptText: v.string(),
    transcriptSegments: v.array(transcriptSegmentValidator),
    transcriptFormat: v.optional(v.string()), // vtt | srt | txt | manual
    summary: v.optional(v.string()),
    topics: v.array(v.string()),
    examHints: v.optional(v.array(examHintValidator)),
    aiEnrichedAt: v.optional(v.number()),
    openaiFileId: v.optional(v.string()),
    notes: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index('by_module', ['moduleId', 'lectureDate'])
    .index('by_date', ['lectureDate'])
    .index('by_external_id', ['externalId'])
    .searchIndex('search_transcripts', {
      searchField: 'transcriptText',
      filterFields: ['moduleId'],
    })
    .searchIndex('search_titles', {
      searchField: 'title',
      filterFields: ['moduleId'],
    }),

  materials: defineTable({
    moduleId: v.id('modules'),
    lectureId: v.optional(v.id('lectures')),
    title: v.string(),
    kind: materialKindValidator,
    fileName: v.string(),
    mimeType: v.optional(v.string()),
    fileSizeBytes: v.optional(v.number()),
    storageId: v.optional(v.id('_storage')),
    sourceUrl: v.optional(v.string()),
    externalId: v.optional(v.string()),
    contentHash: v.optional(v.string()),
    extractedText: v.optional(v.string()),
    openaiFileId: v.optional(v.string()),
    weekNumber: v.optional(v.number()),
    uploadedAt: v.number(),
  })
    .index('by_module', ['moduleId', 'uploadedAt'])
    .index('by_lecture', ['lectureId'])
    .index('by_external_id', ['externalId'])
    .index('by_hash', ['contentHash'])
    .searchIndex('search_materials', {
      searchField: 'title',
      filterFields: ['moduleId', 'kind'],
    }),

  deadlines: defineTable({
    moduleId: v.optional(v.id('modules')),
    title: v.string(),
    kind: deadlineKindValidator,
    dueAt: v.number(), // epoch ms
    status: deadlineStatusValidator,
    priority: priorityValidator,
    weightPercent: v.optional(v.number()),
    description: v.optional(v.string()),
    sourceUrl: v.optional(v.string()),
    externalId: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index('by_due', ['dueAt'])
    .index('by_module', ['moduleId', 'dueAt'])
    .index('by_status', ['status', 'dueAt'])
    .index('by_external_id', ['externalId']),

  announcements: defineTable({
    moduleId: v.optional(v.id('modules')),
    title: v.string(),
    body: v.string(),
    postedAt: v.number(),
    externalId: v.optional(v.string()),
    sourceUrl: v.optional(v.string()),
    isRead: v.boolean(),
  })
    .index('by_posted', ['postedAt'])
    .index('by_module', ['moduleId', 'postedAt'])
    .index('by_external_id', ['externalId']),

  grades: defineTable({
    moduleId: v.id('modules'),
    title: v.string(),
    category: v.optional(v.string()),
    score: v.optional(v.number()),
    possible: v.optional(v.number()),
    percentage: v.optional(v.number()),
    displayGrade: v.optional(v.string()),
    status: v.string(), // graded | submitted | ungraded | exempt
    isCalculated: v.boolean(),
    dueAt: v.optional(v.number()),
    gradedAt: v.optional(v.number()),
    feedback: v.optional(v.string()),
    externalId: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index('by_module', ['moduleId', 'updatedAt'])
    .index('by_external_id', ['externalId']),

  syncRuns: defineTable({
    startedAt: v.number(),
    finishedAt: v.optional(v.number()),
    status: v.union(
      v.literal('running'),
      v.literal('success'),
      v.literal('auth_required'),
      v.literal('failed'),
    ),
    source: v.union(
      v.literal('playwright'),
      v.literal('kernel-cloud'),
      v.literal('local-import'),
      v.literal('ical'),
      v.literal('manual'),
    ),
    stats: v.object({
      modules: v.number(),
      lectures: v.number(),
      transcripts: v.number(),
      materials: v.number(),
      deadlines: v.number(),
      announcements: v.number(),
      grades: v.optional(v.number()),
    }),
    message: v.optional(v.string()),
    logs: v.array(v.string()),
  }).index('by_started', ['startedAt']),

  kernelWorker: defineTable({
    profileName: v.string(),
    activeSessionId: v.optional(v.string()),
    liveViewUrl: v.optional(v.string()),
    state: v.string(),
    autoSyncEnabled: v.boolean(),
    syncHourUtc: v.number(),
    lastLoginAt: v.optional(v.number()),
    lastSyncedAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
    updatedAt: v.number(),
  }),

  sessions: defineTable({
    tokenHash: v.string(),
    createdAt: v.number(),
    expiresAt: v.number(),
  }).index('by_token_hash', ['tokenHash']),

  mcpEventSubscriptions: defineTable({
    subscriptionId: v.string(),
    eventName: v.string(),
    deliveryMode: v.union(v.literal('webhook'), v.literal('poll')),
    callbackUrl: v.optional(v.string()),
    signingSecret: v.optional(v.string()),
    filterModuleCode: v.optional(v.string()),
    label: v.optional(v.string()),
    active: v.boolean(),
    createdAt: v.number(),
    lastDeliveredAt: v.optional(v.number()),
  })
    .index('by_subscription_id', ['subscriptionId'])
    .index('by_event_name', ['eventName']),

  mcpEvents: defineTable({
    eventId: v.string(),
    eventName: v.string(),
    moduleCode: v.optional(v.string()),
    summary: v.string(),
    payloadJson: v.string(),
    createdAt: v.number(),
    deliveries: v.array(
      v.object({
        subscriptionId: v.string(),
        status: v.string(), // delivered | failed | queued_poll
        statusCode: v.optional(v.number()),
        deliveredAt: v.number(),
        error: v.optional(v.string()),
      }),
    ),
  })
    .index('by_event_id', ['eventId'])
    .index('by_created', ['createdAt']),

  openaiState: defineTable({
    key: v.string(),
    vectorStoreId: v.optional(v.string()),
    vectorStoreName: v.optional(v.string()),
    indexedLectureCount: v.number(),
    indexedMaterialCount: v.number(),
    lastIndexedAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
    updatedAt: v.number(),
  }).index('by_key', ['key']),

  revisionPlans: defineTable({
    title: v.string(),
    focusModuleCode: v.optional(v.string()),
    daysAhead: v.number(),
    summary: v.string(),
    agentTrace: v.array(
      v.object({
        agent: v.string(),
        role: v.string(),
        outputSummary: v.string(),
      }),
    ),
    sessions: v.array(
      v.object({
        dayLabel: v.string(),
        moduleCode: v.string(),
        title: v.string(),
        durationMinutes: v.number(),
        focus: v.string(),
        linkedLectureTitle: v.optional(v.string()),
        priority: priorityValidator,
      }),
    ),
    createdAt: v.number(),
  }).index('by_created', ['createdAt']),

  vivaSessions: defineTable({
    lectureId: v.optional(v.id('lectures')),
    moduleId: v.optional(v.id('modules')),
    title: v.string(),
    startedAt: v.number(),
    endedAt: v.optional(v.number()),
    transcript: v.array(
      v.object({
        role: v.union(v.literal('user'), v.literal('assistant')),
        text: v.string(),
        at: v.number(),
      }),
    ),
    weakTopics: v.array(v.string()),
    scoreNote: v.optional(v.string()),
  })
    .index('by_started', ['startedAt'])
    .index('by_lecture', ['lectureId']),
})
