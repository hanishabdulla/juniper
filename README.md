# Juniper

**An open-source, self-hosted AI academic OS for University of Leeds (and any Blackboard Ultra + Panopto university) — built for ChatGPT Dots, OpenAI Responses API, Realtime API, and `@openai/agents`.**

**Live Showcase & Docs:** [`juniper.cydev.cfd`](https://juniper.cydev.cfd) · **Personal Workspace Route:** `/c` (password-locked via Convex)

[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![TanStack Start](https://img.shields.io/badge/TanStack_Start-React_19-0F172A)](https://tanstack.com/start)
[![Convex](https://img.shields.io/badge/Backend-Convex-EE342F)](https://convex.dev)
[![OpenAI](https://img.shields.io/badge/OpenAI-Dots_%7C_Responses_%7C_Realtime_%7C_Agents-10A37F)](https://platform.openai.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-1F6A4F.svg)](./LICENSE)

---

## Why Juniper?

University students juggle five disconnected tools every day: **Minerva (Blackboard Ultra)** for slides, announcements, and grades; **Panopto** for hour-long lecture recordings; calendar feeds for deadlines; scattered note apps; and AI chat windows where you have to manually copy-paste PDFs and transcripts every time you study.

**Juniper** replaces that friction with a single **self-hosted Material Design 3 workspace** (botanical light + *Conifer at night* dark theme) that deterministically syncs your enrolled modules, slides, gradebook marks, deadlines, announcements, and timestamped UK Panopto transcripts into Convex — and turns your degree into a live, event-driven cognitive layer for **ChatGPT Dots** and the **OpenAI Platform**.

---

## Architecture — 4-Layer OpenAI Stack

```mermaid
flowchart LR
  subgraph LMS["University Portals (Read-Only Personal Sync)"]
    M["Minerva (Blackboard Ultra)<br/>Modules, Slides, Grades, Deadlines, Notices"]
    P["Panopto<br/>Timestamped UK Lecture Captions"]
  end

  subgraph SYNC["Self-Hosted Sync Worker"]
    W["Local Playwright / macOS launchd<br/>or Linux Pi / VPS or Kernel Cloud"]
  end

  subgraph CONVEX["Your Private Convex Deployment"]
    DB[("Convex DB + File Storage<br/>Full-Text Search & Grade Auto-Status")]
    UI["Juniper Web App<br/>TanStack Start + Material Design 3"]
  end

  subgraph OPENAI["4-Layer OpenAI Platform Integration"]
    L1["Layer 1: ChatGPT Dots<br/>Remote MCP (/mcp) + Skybridge Widgets<br/>+ SEP-3415 MCP Events"]
    L2["Layer 2: Responses API + File Search<br/>Auto Summaries, Exam Hints & Ask Juniper"]
    L3["Layer 3: Realtime API (WebRTC)<br/>Live Spoken Viva & Oral Exam Coach"]
    L4["Layer 4: @openai/agents<br/>3-Agent Revision Schedule Architect"]
  end

  M --> W
  P --> W
  W -->|"Batch Upsert + SHA-256 Dedupe"| DB
  DB <--> UI
  DB -->|"MCP Events + Read/Write Tools"| L1
  L1 -->|"save_study_note / create_custom_deadline"| DB
  DB <-->|"Structured Outputs + Vector Store"| L2
  DB <-->|"Ephemeral Client Secrets + Tool Calls"| L3
  DB <-->|"Triage -> Gap -> Schedule Pipeline"| L4
```

### What Each OpenAI Layer Does

| Layer | OpenAI Technology | Where It Lives | What You Can Do |
| :--- | :--- | :--- | :--- |
| **1. ChatGPT Dots** | **Remote MCP Server** (`Streamable HTTP`), **Apps SDK Widgets** (`text/html+skybridge`), **MCP Events (SEP-3415)** | [`convex/http.ts`](./convex/http.ts), [`convex/mcp.ts`](./convex/mcp.ts), [`convex/mcpProtocol.ts`](./convex/mcpProtocol.ts), [`src/routes/c.sync.tsx`](./src/routes/c.sync.tsx) | Connect your always-on **ChatGPT Dot** directly to Juniper (`/mcp`). Read modules, transcripts, grades, & deadlines with inline M3 widgets; let your Dot write study notes (`save_study_note`) and revision milestones (`create_custom_deadline`) back into Juniper; wake your Dot automatically when new lectures, notices, grades, or 48h deadlines arrive. |
| **2. Grounded Study Intelligence** | **Responses API** (`gpt-6.2-sol`, `gpt-6-luna`), **Structured Outputs** (`json_schema`, `strict: true`), **Vector Stores + `file_search`** | [`convex/openai.ts`](./convex/openai.ts), [`src/components/AskJuniperPanel.tsx`](./src/components/AskJuniperPanel.tsx), [`src/routes/c.library.tsx`](./src/routes/c.library.tsx), [`src/routes/c.lectures.$lectureId.tsx`](./src/routes/c.lectures.$lectureId.tsx) | Automatically generates lecture summaries, topic tags, and **timestamped exam/coursework hints** after every sync. Index all transcripts + PDFs into an OpenAI Vector Store and use **Ask Juniper** to get answers with clickable `[MM:SS]` Panopto citations. |
| **3. Live Voice Viva Coach** | **Realtime API** (`gpt-realtime-2.1`) over **WebRTC** (`/v1/realtime/client_secrets` + `/v1/realtime/calls`) | [`convex/realtime.ts`](./convex/realtime.ts), [`src/components/VivaCoachModal.tsx`](./src/components/VivaCoachModal.tsx) | Click **Practice Viva** on any lecture or module for an interruptible spoken oral exam grounded in what your lecturer actually taught. Struggled concepts are logged live via `log_weak_topic` tool calling and can be appended straight to your lecture notes. |
| **4. Multi-Agent Revision Architect** | **OpenAI Agents SDK** (`@openai/agents` + `zod`) | [`convex/agents.ts`](./convex/agents.ts), [`convex/revisionPlans.ts`](./convex/revisionPlans.ts), [`src/components/RevisionPlannerCard.tsx`](./src/components/RevisionPlannerCard.tsx) | Runs a 3-agent pipeline (**DeadlineTriageAgent → LectureGapAgent → RevisionArchitectAgent**) over your real deadlines, grade averages, and lecture transcripts to generate a chronological study schedule — with one-click commit into Juniper Planner. |

---

## Quick Start & Self-Hosting Guide

Juniper is **single-user and self-hosted by design**: your university SSO cookies, transcripts, slides, and OpenAI key stay strictly inside **your own** machine and **your own** Convex project.

Choose how far you want to go:
- **[Path A — Try Locally in 2 Minutes (Demo Mode)](#path-a--try-locally-in-2-minutes-demo-mode)** *(no university login or OpenAI key needed)*
- **[Path B — Sync Your Own University Account (Laptop, Free)](#path-b--sync-your-own-university-account-laptop-free)** *(University of Leeds out of the box, or any Blackboard Ultra + Panopto uni)*
- **[Path C — Enable OpenAI Layers & Connect ChatGPT Dots](#path-c--enable-openai-layers--connect-chatgpt-dots)** *(full guide in [`docs/CHATGPT_DOTS_SETUP.md`](./docs/CHATGPT_DOTS_SETUP.md))*
- **[Path D — Always-On Cloud Hosting (Vercel + Convex + Pi / Kernel)](#path-d--always-on-cloud-hosting-vercel--convex--pi--kernel)** *(full guide in [`docs/SELF_HOSTING.md`](./docs/SELF_HOSTING.md))*

### Prerequisites
- **Node.js 22+** (`node -v`) and **npm**
- A free **[Convex](https://convex.dev)** account
- *(Optional for Layers 2–4)* An **[OpenAI API key](https://platform.openai.com/api-keys)**
- *(Optional for Layer 1)* **ChatGPT** with **Dots** & **Developer Mode** enabled

---

### Path A — Try Locally in 2 Minutes (Demo Mode)

```bash
# 1. Clone and install dependencies
git clone https://github.com/hanishabdulla/juniper.git
cd juniper
npm install

# 2. Initialize your personal Convex deployment (creates .env.local automatically)
npx convex dev --once

# 3. Start the web app (http://localhost:3000) + live Convex backend
npm run dev
```

Open **`http://localhost:3000`** for the public project overview, or **`http://localhost:3000/c`** and click **Load demo data** to populate realistic University of Leeds modules, timestamped Panopto transcripts, slides, announcements, and deadlines.

---

### Path B — Sync Your Own University Account (Laptop, Free)

1. *(Optional — skip if you are at University of Leeds, which is pre-configured by default)* Add your university's URLs to `.env.local`:
   ```env
   MINERVA_BASE_URL=https://minerva.leeds.ac.uk
   PANOPTO_BASE_URL=https://leeds.cloud.panopto.eu
   VITE_UNIVERSITY_NAME=University of Leeds
   VITE_UNIVERSITY_SHORT=Leeds · Minerva
   ```
   > Check [`VITE_CONVEX_URL` and `CONVEX_SITE_URL` in `.env.example`](./.env.example). Make sure `CONVEX_SITE_URL` matches your deployment slug ending in `.convex.site` (e.g. `https://your-slug.convex.site`).

2. **Install Playwright Chromium** (first time only):
   ```bash
   npx playwright install chromium
   ```

3. **Sign in once** (opens a real Chrome window for SSO + Microsoft MFA and caches your session locally in `~/.juniper/browser-profile`):
   ```bash
   npm run sync:login
   ```

4. **Run your first sync** (scrapes active modules, slides, grades, deadlines, announcements, and UK English Panopto transcripts into Convex):
   ```bash
   npm run sync
   ```

5. **Optional automation or non-Blackboard import:**
   - **macOS daily 07:30 background sync (`launchd`):**
     ```bash
     npm run sync:schedule
     ```
   - **Any university (manual folder import of `.vtt` / `.srt` / `.pdf` / `.ics`):**
     ```bash
     npm run sync:import -- ./path/to/modules
     ```

---

### Path C — Enable OpenAI Layers & Connect ChatGPT Dots

#### 1. Add OpenAI & MCP Secrets to Convex
All server-side secrets live in **Convex environment variables** (never exposed to the browser):

```bash
# Required for Layers 2, 3, and 4 (Responses API, Vector Stores, Realtime Viva, @openai/agents)
npx convex env set OPENAI_API_KEY "sk-your-openai-api-key"

# Recommended: protects your /mcp endpoint for ChatGPT Dots
npx convex env set JUNIPER_MCP_TOKEN "$(openssl rand -hex 24)"
```

*(Optional: override default models anytime with `OPENAI_MODEL`, `OPENAI_FAST_MODEL`, `OPENAI_REASONING_MODEL`, `OPENAI_REALTIME_MODEL`, or `OPENAI_REALTIME_VOICE` — see [Environment Variables](#environment-variables-reference).)*

#### 2. Connect Juniper to Your ChatGPT Dot
1. Open Juniper → **Sync & Dots (`/c/sync`)** and copy your **Streamable HTTP MCP URL**:
   ```text
   https://<your-deployment>.convex.site/mcp?token=<JUNIPER_MCP_TOKEN>
   ```
2. In **ChatGPT**, go to **Settings → Apps & Connectors**, enable **Developer Mode**, click **Add Custom MCP Server**, and paste your `/mcp` URL.
3. Create a new **ChatGPT Dot** (e.g., *"Juniper Leeds Study Coach"*), attach your Juniper MCP server, and paste the ready-to-use **Juniper Dot Prompt** from the **Copy Juniper Dot Prompt** button on `/c/sync`.
4. Test it live: click any **Emit Live MCP Event** button on `/c/sync`, or ask your Dot *"Check my upcoming deadlines in Juniper and add a revision note to my latest lecture."*

> Read the complete walkthrough (Apps SDK Skybridge widgets, OAuth 2.1 vs Bearer/query auth, SEP-3415 webhook signing, and `curl` verification) in **[`docs/CHATGPT_DOTS_SETUP.md`](./docs/CHATGPT_DOTS_SETUP.md)**.

#### 3. Use Layers 2, 3 & 4 in the Web App
- **Library (`/c/library`):** Click **Index for File Search** to upload transcripts & PDFs to your OpenAI Vector Store, then ask questions in **Ask Juniper**.
- **Any Lecture (`/c/lectures/:id`):** Click **AI Enrich** for structured summaries + timestamped exam hints, or **Practice Viva** for a live WebRTC voice oral exam.
- **Planner (`/c/planner`):** Click **Generate plan** in the **Multi-Agent Revision Architect** (`@openai/agents`) and **Add sessions to Planner**.

---

### Path D — Always-On Cloud Hosting (Vercel + Convex + Pi / Kernel)

Deploy Juniper to your own URL with a password lock screen and daily automated sync:

```bash
# 1. Deploy Convex production backend
npx convex deploy

# 2. Configure production secrets in Convex
npx convex env set --prod JUNIPER_PASSWORD "choose-a-strong-password"
npx convex env set --prod JUNIPER_SYNC_TOKEN "$(openssl rand -hex 24)"
npx convex env set --prod OPENAI_API_KEY "sk-your-openai-api-key"
npx convex env set --prod JUNIPER_MCP_TOKEN "$(openssl rand -hex 24)"
```

Then deploy the frontend on **[Vercel](https://vercel.com/new)** with `VITE_CONVEX_URL` and `VITE_CONVEX_SITE_URL` from your production Convex deployment, and pick either:
- **Self-Hosted Raspberry Pi / Orange Pi / Linux VPS** (`JUNIPER_SSH_HOST=user@your-host npm run pi:deploy`), or
- **Serverless Kernel Cloud Browser** (`npx convex env set --prod KERNEL_API_KEY "..."`).

> See the full step-by-step deployment guide (including non-Leeds university presets) in **[`docs/SELF_HOSTING.md`](./docs/SELF_HOSTING.md)**.

---

## MCP Server Reference (`/mcp`)

Juniper implements **Model Context Protocol (Streamable HTTP)** + **OpenAI Apps SDK Widgets** + **SEP-3415 MCP Events**:

| Endpoint | Purpose |
| :--- | :--- |
| `GET /mcp` | Server discovery (advertises tools, widgets, and event types) |
| `POST /mcp` | JSON-RPC 2.0 handler (`initialize`, `tools/list`, `tools/call`, `resources/list`, `resources/read`, `events/list`, `events/subscribe`, `events/unsubscribe`, `events/poll`) |
| `GET /.well-known/oauth-protected-resource` | RFC 9728 OAuth 2.1 protected resource metadata for ChatGPT connectors |
| `GET /api/context` | Raw Markdown or JSON academic context dump (`?module=COMP3611&format=json`) |

### Exposed Tools
1. `list_modules` → renders `ui://widget/juniper-overview.html`
2. `get_upcoming_deadlines` → renders `ui://widget/juniper-deadlines.html`
3. `get_grades_summary` → renders `ui://widget/juniper-grades.html`
4. `search_lectures` — transcript & title search with matched `[MM:SS]` timestamps
5. `get_lecture_transcript` — full timestamped transcript, AI exam hints, and notes
6. `list_announcements` — Minerva notices (filterable by module / unread)
7. `save_study_note` — **write-back** tool so your Dot saves notes straight into Juniper
8. `create_custom_deadline` — **write-back** tool so your Dot schedules revision blocks in Juniper Planner

### Quick `curl` Smoke Test
```bash
export SITE_URL="https://<your-deployment>.convex.site"

curl -s "$SITE_URL/mcp"
curl -s -X POST "$SITE_URL/mcp" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

---

## Environment Variables Reference

| Variable | Where Set | Required? | Description |
| :--- | :--- | :--- | :--- |
| `VITE_CONVEX_URL` | `.env.local` & Vercel | Yes | Convex Cloud deployment URL (`*.convex.cloud`) |
| `VITE_CONVEX_SITE_URL` | `.env.local` & Vercel | Recommended | Convex HTTP Actions URL (`*.convex.site`) shown in Sync & Dots Hub |
| `CONVEX_SITE_URL` | `.env.local` (Sync CLI) | For sync | Same `*.convex.site` URL used by `npm run sync` |
| `JUNIPER_PASSWORD` | **Convex env only** | Optional | Enables the M3 password lock screen (never set in Vercel) |
| `JUNIPER_SYNC_TOKEN` | Convex env + `.env.local` | Recommended | Shared bearer token protecting `/api/sync/*` and `/api/context` |
| `OPENAI_API_KEY` | **Convex env only** | For Layers 2–4 | Enables Responses API, Vector Stores, Realtime Viva, and `@openai/agents` |
| `JUNIPER_MCP_TOKEN` | **Convex env only** | Recommended | Protects `/mcp` tool calls & event subscriptions (`Bearer` or `?token=`) |
| `JUNIPER_MCP_WEBHOOK_SECRET` | **Convex env only** | Optional | HMAC-SHA256 secret (`X-MCP-Signature`) for outbound MCP Event webhooks |
| `JUNIPER_OAUTH_ISSUER` | **Convex env only** | Optional | OIDC issuer URL advertised at `/.well-known/oauth-protected-resource` |
| `OPENAI_MODEL` / `OPENAI_FAST_MODEL` / `OPENAI_REALTIME_MODEL` | **Convex env only** | Optional | Override default models (`gpt-6.2-sol`, `gpt-6-luna`, `gpt-realtime-2.1`) |
| `MINERVA_BASE_URL` / `PANOPTO_BASE_URL` | `.env.local` & Convex | Optional | University LMS & Panopto URLs (default: University of Leeds) |
| `KERNEL_API_KEY` | **Convex env only** | Optional | Enables serverless Kernel Cloud Browser sync fallback |

---

## Development & Testing

```bash
npm run dev         # Run Vite (port 3000) + Convex dev side-by-side
npm run typecheck   # Strict TypeScript check (`tsc --noEmit`)
npm test            # Vitest suite (Minerva/Panopto parsers + MCP/OpenAI layer tests)
npm run build       # Full production client + SSR + Nitro build
```

## Troubleshooting

- **"OPENAI_API_KEY is not set in Convex environment":** Run `npx convex env set OPENAI_API_KEY "sk-..."` (for production add `--prod`). Do not put it only in `.env.local` — Convex actions read from Convex env vars.
- **OpenAI model not enabled on your org tier:** Override models in Convex without editing code, e.g. `npx convex env set OPENAI_MODEL "gpt-5.2"` or `npx convex env set OPENAI_REALTIME_MODEL "gpt-realtime"`.
- **University SSO / MFA expired during sync:** Run `npm run sync:login` (or `JUNIPER_SSH_HOST=... npm run pi:login`) to refresh your Microsoft/university cookies.
- **ChatGPT Dot gets `401 Unauthorized`:** Either include `?token=<JUNIPER_MCP_TOKEN>` in the custom MCP server URL or configure `Authorization: Bearer <JUNIPER_MCP_TOKEN>`.

## Privacy & Academic Use

Juniper is built strictly as a **personal, single-user self-hosted study tool** for organizing your own enrolled course materials. Do not operate it as a shared multi-tenant scraper or redistribute copyrighted lecture slides or recordings publicly.

## Contributing & License

Contributions and new university presets are welcome — see [CONTRIBUTING.md](./CONTRIBUTING.md).
Released under the **MIT License** — see [LICENSE](./LICENSE).
