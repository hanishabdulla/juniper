export const MCP_PROTOCOL_VERSION = '2025-11-25'
export const MCP_SERVER_INFO = {
  name: 'juniper-academic-mcp',
  version: '1.0.0',
}

export interface JsonRpcRequest {
  jsonrpc?: string
  id?: string | number | null
  method: string
  params?: Record<string, unknown>
}

export interface JsonRpcResponse {
  jsonrpc: '2.0'
  id: string | number | null
  result?: unknown
  error?: {
    code: number
    message: string
    data?: unknown
  }
}

export function jsonRpcResult(id: string | number | null, result: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, result }
}

export function jsonRpcError(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown,
): JsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    error: data !== undefined ? { code, message, data } : { code, message },
  }
}

export const JUNIPER_MCP_TOOLS = [
  {
    name: 'list_modules',
    title: 'List Active Modules',
    description:
      'List all active university modules in Juniper along with transcript counts, slide counts, open deadlines, and weighted grade averages.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: {
      'openai/outputTemplate': 'ui://widget/juniper-overview.html',
      'openai/toolInvocation/invoking': 'Loading modules from Juniper…',
      'openai/toolInvocation/invoked': 'Loaded Juniper modules',
    },
  },
  {
    name: 'get_upcoming_deadlines',
    title: 'Get Upcoming Deadlines',
    description:
      'Return upcoming and overdue coursework, lab, quiz, and exam deadlines from Juniper with Minerva gradebook auto-completion status.',
    inputSchema: {
      type: 'object',
      properties: {
        moduleCode: {
          type: 'string',
          description: 'Optional module code filter, e.g. COMP3811',
        },
        daysAhead: {
          type: 'number',
          description: 'Optional horizon in days (default 30)',
        },
        includeCompleted: {
          type: 'boolean',
          description: 'Whether to include submitted/graded deadlines (default false)',
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: {
      'openai/outputTemplate': 'ui://widget/juniper-deadlines.html',
      'openai/toolInvocation/invoking': 'Checking Juniper deadlines…',
      'openai/toolInvocation/invoked': 'Fetched upcoming deadlines',
    },
  },
  {
    name: 'get_grades_summary',
    title: 'Get Grades Summary',
    description:
      'Return UK degree classification band, overall weighted average, per-module marks, and recent Minerva marker feedback.',
    inputSchema: {
      type: 'object',
      properties: {
        moduleCode: {
          type: 'string',
          description: 'Optional module code filter',
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: {
      'openai/outputTemplate': 'ui://widget/juniper-grades.html',
      'openai/toolInvocation/invoking': 'Reading Minerva gradebook from Juniper…',
      'openai/toolInvocation/invoked': 'Loaded gradebook summary',
    },
  },
  {
    name: 'search_lectures',
    title: 'Search Lecture Transcripts',
    description:
      'Full-text search across all Panopto lecture transcripts and titles in Juniper. Returns matched timestamps, snippets, AI exam hints, and Panopto URLs.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search phrase or concept (e.g. "complementary slackness", "GGX", "Raft")',
        },
        moduleCode: {
          type: 'string',
          description: 'Optional module code filter',
        },
        limit: {
          type: 'number',
          description: 'Max results to return (default 8)',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: {
      'openai/toolInvocation/invoking': 'Searching Panopto transcripts in Juniper…',
      'openai/toolInvocation/invoked': 'Matched lecture transcripts',
    },
  },
  {
    name: 'get_lecture_transcript',
    title: 'Get Lecture Transcript & Notes',
    description:
      'Retrieve the full timestamped transcript, AI summary, exam hints, personal study notes, and linked slides for a specific lecture.',
    inputSchema: {
      type: 'object',
      properties: {
        lectureId: {
          type: 'string',
          description: 'Convex lecture ID (if known)',
        },
        titleQuery: {
          type: 'string',
          description: 'Fallback partial title search if lectureId is not known',
        },
        moduleCode: {
          type: 'string',
          description: 'Optional module code to narrow titleQuery',
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: {
      'openai/toolInvocation/invoking': 'Opening lecture transcript…',
      'openai/toolInvocation/invoked': 'Loaded lecture transcript',
    },
  },
  {
    name: 'list_announcements',
    title: 'List Minerva Announcements',
    description:
      'Fetch recent Minerva announcements across modules (optionally filtered to unread notices or a specific module).',
    inputSchema: {
      type: 'object',
      properties: {
        moduleCode: {
          type: 'string',
          description: 'Optional module code filter',
        },
        unreadOnly: {
          type: 'boolean',
          description: 'Only return unread announcements (default false)',
        },
        limit: {
          type: 'number',
          description: 'Max notices to return (default 10)',
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'save_study_note',
    title: 'Save Study Note to Lecture',
    description:
      'Write or append synthesized revision notes, exam hints, or Dot briefings directly into a lecture in Juniper so they appear immediately in the web app.',
    inputSchema: {
      type: 'object',
      properties: {
        lectureId: {
          type: 'string',
          description: 'Convex lecture ID (or omit and pass titleQuery)',
        },
        titleQuery: {
          type: 'string',
          description: 'Lecture title substring if lectureId is omitted',
        },
        note: {
          type: 'string',
          description: 'Markdown or plain-text study note content',
        },
        mode: {
          type: 'string',
          enum: ['append', 'replace'],
          description: 'Append to existing notes (default) or replace them',
        },
      },
      required: ['note'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    _meta: {
      'openai/toolInvocation/invoking': 'Saving study note to Juniper…',
      'openai/toolInvocation/invoked': 'Saved study note to Juniper',
    },
  },
  {
    name: 'create_custom_deadline',
    title: 'Create Revision Milestone / Deadline',
    description:
      'Schedule a custom revision milestone, study block, or deadline inside Juniper Planner so it syncs with the student’s schedule.',
    inputSchema: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          description: 'Short deadline or revision milestone title',
        },
        dueAtIso: {
          type: 'string',
          description: 'ISO-8601 due date/time (e.g. 2026-12-09T17:00:00Z)',
        },
        moduleCode: {
          type: 'string',
          description: 'Optional module code to link (e.g. COMP3611)',
        },
        kind: {
          type: 'string',
          enum: ['assignment', 'exam', 'lab', 'reading', 'quiz', 'other'],
          description: 'Deadline category (default other)',
        },
        priority: {
          type: 'string',
          enum: ['low', 'medium', 'high'],
          description: 'Priority level (default medium)',
        },
        description: {
          type: 'string',
          description: 'Optional revision checklist or context',
        },
      },
      required: ['title', 'dueAtIso'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    _meta: {
      'openai/toolInvocation/invoking': 'Adding milestone to Juniper Planner…',
      'openai/toolInvocation/invoked': 'Scheduled milestone in Juniper Planner',
    },
  },
] as const

export const JUNIPER_MCP_EVENTS = [
  {
    name: 'juniper.lecture.synced',
    description:
      'Fired when a new Panopto lecture recording and transcript sync into Juniper. Ideal for waking a ChatGPT Dot to extract exam hints and write revision notes.',
    deliveryModes: ['webhook', 'poll'],
    inputSchema: {
      type: 'object',
      properties: {
        moduleCode: {
          type: 'string',
          description: 'Optional module code filter (e.g. COMP3611)',
        },
      },
      additionalProperties: false,
    },
    payloadSchema: {
      type: 'object',
      properties: {
        lectureId: { type: 'string' },
        moduleCode: { type: 'string' },
        title: { type: 'string' },
        wordCount: { type: 'number' },
        panoptoUrl: { type: 'string' },
      },
      required: ['lectureId', 'moduleCode', 'title'],
    },
  },
  {
    name: 'juniper.announcement.posted',
    description:
      'Fired when a new Minerva module announcement is synced (e.g., exam room changes, coursework Q&A sessions, rubric updates).',
    deliveryModes: ['webhook', 'poll'],
    inputSchema: {
      type: 'object',
      properties: {
        moduleCode: { type: 'string' },
      },
      additionalProperties: false,
    },
    payloadSchema: {
      type: 'object',
      properties: {
        announcementId: { type: 'string' },
        moduleCode: { type: 'string' },
        title: { type: 'string' },
        body: { type: 'string' },
      },
      required: ['title', 'body'],
    },
  },
  {
    name: 'juniper.deadline.due_soon',
    description:
      'Fired when an open coursework, lab, or exam deadline enters the 48-hour urgency window.',
    deliveryModes: ['webhook', 'poll'],
    inputSchema: {
      type: 'object',
      properties: {
        moduleCode: { type: 'string' },
      },
      additionalProperties: false,
    },
    payloadSchema: {
      type: 'object',
      properties: {
        deadlineId: { type: 'string' },
        moduleCode: { type: 'string' },
        title: { type: 'string' },
        dueAtIso: { type: 'string' },
        hoursRemaining: { type: 'number' },
        weightPercent: { type: 'number' },
      },
      required: ['title', 'dueAtIso'],
    },
  },
  {
    name: 'juniper.grade.released',
    description:
      'Fired when a new Minerva assessment mark or feedback is published to the gradebook.',
    deliveryModes: ['webhook', 'poll'],
    inputSchema: {
      type: 'object',
      properties: {
        moduleCode: { type: 'string' },
      },
      additionalProperties: false,
    },
    payloadSchema: {
      type: 'object',
      properties: {
        moduleCode: { type: 'string' },
        title: { type: 'string' },
        displayGrade: { type: 'string' },
        percentage: { type: 'number' },
        feedback: { type: 'string' },
      },
      required: ['moduleCode', 'title'],
    },
  },
] as const

export const JUNIPER_WIDGET_RESOURCES = [
  {
    uri: 'ui://widget/juniper-deadlines.html',
    name: 'Juniper Upcoming Deadlines Widget',
    description: 'Interactive Material Design 3 deadlines card rendered inside ChatGPT & Dots.',
    mimeType: 'text/html+skybridge',
  },
  {
    uri: 'ui://widget/juniper-grades.html',
    name: 'Juniper Gradebook Summary Widget',
    description: 'UK degree band & module average widget rendered inside ChatGPT & Dots.',
    mimeType: 'text/html+skybridge',
  },
  {
    uri: 'ui://widget/juniper-overview.html',
    name: 'Juniper Modules Pulse Widget',
    description: 'Active modules overview widget rendered inside ChatGPT & Dots.',
    mimeType: 'text/html+skybridge',
  },
] as const

function wrapWidgetHtml(title: string, bodyHtml: string, scriptBody: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${title}</title>
<style>
  :root {
    --bg: #f7fbf6;
    --card: #ffffff;
    --ink: #181d1a;
    --muted: #4c5750;
    --primary: #1f6a4f;
    --primary-bg: #a9f2d0;
    --warn-bg: #ffdea6;
    --warn-ink: #271900;
    --err-bg: #ffdad6;
    --err-ink: #410002;
    --pill: #e5eae3;
    --border: rgba(24,29,26,0.08);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #0d110f;
      --card: #161b18;
      --ink: #e8efeb;
      --muted: #a3afa9;
      --primary: #69d3a4;
      --primary-bg: rgba(105,211,164,0.16);
      --warn-bg: rgba(250,192,83,0.18);
      --warn-ink: #fcd999;
      --err-bg: rgba(254,139,131,0.18);
      --err-ink: #ffc6c0;
      --pill: #202623;
      --border: rgba(232,239,235,0.08);
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 14px;
    background: var(--bg);
    color: var(--ink);
    font: 13.5px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  .shell {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 20px;
    padding: 16px;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
    font-size: 14px;
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 999px;
    background: var(--primary);
  }
  .badge {
    font: 500 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--primary-bg);
    color: var(--ink);
  }
  .list { display: grid; gap: 8px; }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 12px;
    border-radius: 14px;
    background: var(--bg);
    border: 1px solid var(--border);
  }
  .title { font-weight: 600; }
  .sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
  .chip {
    font: 600 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
    padding: 4px 9px;
    border-radius: 999px;
    background: var(--pill);
    white-space: nowrap;
  }
  .chip.urgent { background: var(--warn-bg); color: var(--warn-ink); }
  .chip.overdue { background: var(--err-bg); color: var(--err-ink); }
  .chip.good { background: var(--primary-bg); }
  .empty { color: var(--muted); font-size: 12.5px; padding: 8px 0; }
</style>
</head>
<body>
${bodyHtml}
<script type="module">
const getData = () => {
  const out = window.openai?.toolOutput;
  return out?.structuredContent ?? out ?? null;
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
${scriptBody}
render(getData());
window.addEventListener('openai:set_globals', () => render(getData()));
</script>
</body>
</html>`
}

export function renderWidgetHtml(uri: string): string | null {
  if (uri === 'ui://widget/juniper-deadlines.html') {
    return wrapWidgetHtml(
      'Juniper Deadlines',
      `<div class="shell">
        <div class="head">
          <span class="brand"><span class="dot"></span>Juniper · Upcoming Deadlines</span>
          <span class="badge" id="count">Loading…</span>
        </div>
        <div class="list" id="rows"></div>
      </div>`,
      `function render(data) {
        const items = data?.deadlines ?? [];
        document.getElementById('count').textContent = items.length + ' open';
        const rows = document.getElementById('rows');
        if (!items.length) {
          rows.innerHTML = '<div class="empty">All caught up — no open deadlines in this window.</div>';
          return;
        }
        rows.innerHTML = items.slice(0, 8).map((d) => {
          const hrs = d.hoursRemaining ?? 999;
          const cls = hrs < 0 ? 'overdue' : hrs <= 72 ? 'urgent' : '';
          const dueLabel = hrs < 0 ? Math.abs(Math.round(hrs)) + 'h overdue' : hrs < 48 ? Math.round(hrs) + 'h left' : Math.round(hrs / 24) + 'd left';
          return '<div class="row"><div><div class="title">' + esc(d.title) + '</div><div class="sub">' + esc(d.moduleCode || 'GENERAL') + ' · ' + esc(d.kind) + (d.weightPercent ? ' · ' + d.weightPercent + '%' : '') + '</div></div><span class="chip ' + cls + '">' + esc(dueLabel) + '</span></div>';
        }).join('');
      }`,
    )
  }

  if (uri === 'ui://widget/juniper-grades.html') {
    return wrapWidgetHtml(
      'Juniper Grades',
      `<div class="shell">
        <div class="head">
          <span class="brand"><span class="dot"></span>Juniper · Gradebook</span>
          <span class="badge" id="overall">Loading…</span>
        </div>
        <div class="list" id="rows"></div>
      </div>`,
      `function render(data) {
        const overall = data?.overallAverage != null ? data.overallAverage.toFixed(1) + '% · ' + (data.overallBand || '') : 'No marks yet';
        document.getElementById('overall').textContent = overall;
        const mods = data?.moduleSummaries ?? [];
        const rows = document.getElementById('rows');
        if (!mods.length) {
          rows.innerHTML = '<div class="empty">No graded items synced yet.</div>';
          return;
        }
        rows.innerHTML = mods.map((m) => {
          const pct = m.averagePercent != null ? m.averagePercent.toFixed(1) + '%' : '—';
          const cls = m.averagePercent >= 70 ? 'good' : '';
          return '<div class="row"><div><div class="title">' + esc(m.code) + ' — ' + esc(m.name) + '</div><div class="sub">' + esc(m.gradedCount) + ' graded' + (m.band ? ' · ' + esc(m.band) : '') + '</div></div><span class="chip ' + cls + '">' + esc(pct) + '</span></div>';
        }).join('');
      }`,
    )
  }

  if (uri === 'ui://widget/juniper-overview.html') {
    return wrapWidgetHtml(
      'Juniper Modules',
      `<div class="shell">
        <div class="head">
          <span class="brand"><span class="dot"></span>Juniper · Active Modules</span>
          <span class="badge" id="count">Loading…</span>
        </div>
        <div class="list" id="rows"></div>
      </div>`,
      `function render(data) {
        const mods = data?.modules ?? [];
        document.getElementById('count').textContent = mods.length + ' modules';
        const rows = document.getElementById('rows');
        if (!mods.length) {
          rows.innerHTML = '<div class="empty">No modules synced yet.</div>';
          return;
        }
        rows.innerHTML = mods.map((m) => {
          return '<div class="row"><div><div class="title">' + esc(m.code) + ' — ' + esc(m.name) + '</div><div class="sub">' + esc(m.transcriptCount) + ' transcripts · ' + esc(m.materialCount) + ' files · ' + esc(m.openDeadlineCount) + ' open deadlines</div></div><span class="chip">' + esc(m.term) + '</span></div>';
        }).join('');
      }`,
    )
  }

  return null
}

export function buildJuniperDotPrompt(mcpUrl: string): string {
  return `You are my proactive University academic assistant connected to Juniper via MCP (${mcpUrl}).

Responsibilities:
1. Subscribe to Juniper MCP events (juniper.lecture.synced, juniper.announcement.posted, juniper.deadline.due_soon, juniper.grade.released) whenever supported, or check Juniper daily at 08:00.
2. When a new lecture syncs:
   - Fetch the transcript via get_lecture_transcript.
   - Extract key concepts, formulas, coursework tips, and exact [MM:SS] exam hints.
   - Call save_study_note (mode: "append") to write a concise Dot Briefing directly back into that lecture in Juniper.
3. When a deadline is within 48 hours or a new urgent Minerva announcement lands:
   - Check get_upcoming_deadlines and search_lectures for the most relevant past lectures.
   - Notify me proactively with a prioritized action plan and, if helpful, schedule concrete revision checkpoints via create_custom_deadline.
4. Keep every answer grounded in actual Juniper transcripts, slides, grades, and dates — always cite module codes and timestamps.`
}
