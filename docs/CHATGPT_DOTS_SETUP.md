# Connecting Juniper to ChatGPT Dots (MCP + Apps SDK + MCP Events)

This guide walks through wiring your self-hosted Juniper instance into **ChatGPT Dots** (and standard ChatGPT conversations) so your Dot can proactively monitor your degree, render inline Juniper UI widgets, and write study notes & revision checkpoints directly back into Juniper.

---

## 1. Verify Your Juniper MCP Endpoint

Every Convex deployment automatically exposes Juniper's Streamable HTTP MCP server at:

```text
https://<your-deployment>.convex.site/mcp
```

You can verify it is live from your terminal:

```bash
export SITE_URL="https://<your-deployment>.convex.site"

# 1. Discovery metadata
curl -s "$SITE_URL/mcp" | jq .

# 2. OAuth 2.1 Protected Resource Metadata (RFC 9728)
curl -s "$SITE_URL/.well-known/oauth-protected-resource" | jq .

# 3. MCP Initialize handshake
curl -s -X POST "$SITE_URL/mcp" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}' | jq .
```

---

## 2. Choose Your Authentication Mode

Juniper supports **Mixed Authentication** on `/mcp`:
- Protocol discovery calls (`initialize`, `tools/list`, `resources/list`, `resources/read`, `events/list`) always succeed so ChatGPT can inspect schemas and widget templates.
- Data tools (`tools/call`) and event subscriptions (`events/subscribe`, `events/poll`, `events/unsubscribe`) check `JUNIPER_MCP_TOKEN` (falling back to `JUNIPER_SYNC_TOKEN`) if configured.

### Option A — Token Auth (Fastest for Personal Self-Hosting)
Set a random token in Convex:
```bash
TOKEN=$(openssl rand -hex 24)
npx convex env set JUNIPER_MCP_TOKEN "$TOKEN"
echo "MCP URL: https://<your-deployment>.convex.site/mcp?token=$TOKEN"
```
You can pass the token either as `?token=<TOKEN>` in the MCP URL or via `Authorization: Bearer <TOKEN>`.

### Option B — OAuth 2.1 / OIDC Discovery (Auth0, Clerk, WorkOS)
If you want full OAuth 2.1 consent inside ChatGPT:
```bash
npx convex env set JUNIPER_OAUTH_ISSUER "https://your-tenant.auth0.com"
```
Juniper will automatically advertise your issuer at `/.well-known/oauth-protected-resource` and return a `WWW-Authenticate: Bearer resource_metadata="..."` challenge on `401`.

---

## 3. Add Juniper as a Custom MCP Server in ChatGPT

1. Open **ChatGPT** (web or desktop) and navigate to **Settings → Apps & Connectors**.
2. Enable **Developer Mode** (if not already enabled).
3. Click **Add Custom MCP Server** (or **Create App**).
4. Enter:
   - **Name:** `Juniper`
   - **MCP Server URL:** `https://<your-deployment>.convex.site/mcp?token=<JUNIPER_MCP_TOKEN>`
   - **Authentication:** *No Auth* (if using `?token=`) or *Bearer / OAuth*
5. Save and verify that all **8 tools**, **3 Skybridge widgets**, and **4 MCP Events** appear.

---

## 4. Create Your Always-On "Juniper Study Dot"

Open **ChatGPT Dots**, create a new Dot (e.g., **Juniper Study Coach**), enable the **Juniper** connector (plus Google Calendar / Notion / Slack if desired), and paste this system prompt (also available with your exact URL via the **Copy Juniper Dot Prompt** button on `/c/sync`):

```text
You are my proactive University academic assistant connected to Juniper via MCP.

Responsibilities:
1. Subscribe to Juniper MCP events (juniper.lecture.synced, juniper.announcement.posted, juniper.deadline.due_soon, juniper.grade.released) whenever supported, or check Juniper daily at 08:00.
2. When a new lecture syncs:
   - Fetch the transcript via get_lecture_transcript.
   - Extract key concepts, formulas, coursework tips, and exact [MM:SS] exam hints.
   - Call save_study_note (mode: "append") to write a concise Dot Briefing directly back into that lecture in Juniper.
3. When a deadline is within 48 hours or a new urgent Minerva announcement lands:
   - Check get_upcoming_deadlines and search_lectures for the most relevant past lectures.
   - Notify me proactively with a prioritized action plan and, if helpful, schedule concrete revision checkpoints via create_custom_deadline.
4. Keep every answer grounded in actual Juniper transcripts, slides, grades, and dates — always cite module codes and timestamps.
```

---

## 5. Apps SDK Inline Widgets (`text/html+skybridge`)

Three Juniper read tools include `_meta["openai/outputTemplate"]` pointing to Skybridge HTML resources so ChatGPT & Dots render crisp Material Design 3 cards inline:

| Tool | Widget Resource URI | What It Renders |
| :--- | :--- | :--- |
| `get_upcoming_deadlines` | `ui://widget/juniper-deadlines.html` | Upcoming deadlines with urgency chips (`overdue`, `<72h`, days left) |
| `get_grades_summary` | `ui://widget/juniper-grades.html` | Overall UK degree classification band + per-module averages |
| `list_modules` | `ui://widget/juniper-overview.html` | Active module cards with transcript, slide, and deadline counts |

---

## 6. Proactive MCP Events (SEP-3415)

Juniper advertises `experimental["io.modelcontextprotocol/events"]` with `webhook` and `poll` delivery modes:

| Event Name | Trigger |
| :--- | :--- |
| `juniper.lecture.synced` | Fired automatically inside `upsertBatch` whenever a new Panopto lecture + transcript syncs |
| `juniper.announcement.posted` | Fired automatically when a new Minerva announcement is synced |
| `juniper.grade.released` | Fired automatically when a newly graded Minerva mark appears |
| `juniper.deadline.due_soon` | Fired daily at 08:00 UTC by Convex cron for open deadlines within 48 hours |

### Webhook Signatures
If a subscriber supplies a signing secret during `events/subscribe` (or you set `JUNIPER_MCP_WEBHOOK_SECRET` in Convex), outbound webhooks include:
- `X-Juniper-Event`
- `X-Juniper-Event-Id`
- `X-Juniper-Subscription-Id`
- `X-MCP-Signature: sha256=<hmac-sha256-hex>`

### Testing Events Live (Demo Mode)
Open **Sync & Dots (`/c/sync`)** in Juniper:
1. Add a Webhook or Poll subscription (or let your Dot call `events/subscribe`).
2. Click any button under **Emit Live MCP Event to Subscribed Dots** (`lecture.synced`, `announcement.posted`, `deadline.due_soon`, `grade.released`).
3. Watch the event appear in the **Recent MCP Event Log** and wake up your subscriber immediately.
