# Self-Hosting & Production Deployment Guide

This guide covers running Juniper as your private, always-on academic workspace — on **Vercel + Convex**, with automated daily syncing from either a **Raspberry Pi / Orange Pi / Linux VPS**, **macOS laptop**, or **Kernel Cloud Browser**.

---

## 1. Production Backend (Convex)

1. Push your Convex schema, crons, HTTP routes, and OpenAI actions to production:
   ```bash
   npx convex deploy
   ```
   Note your production URLs from the output:
   - `VITE_CONVEX_URL` → `https://<prod-slug>.convex.cloud`
   - `VITE_CONVEX_SITE_URL` / `CONVEX_SITE_URL` → `https://<prod-slug>.convex.site`

2. Set your production secrets **in Convex** (never in Vercel frontend vars):
   ```bash
   # Lock the web UI behind a personal password
   npx convex env set --prod JUNIPER_PASSWORD "your-strong-password"

   # Shared token for the sync worker and /api/context
   npx convex env set --prod JUNIPER_SYNC_TOKEN "$(openssl rand -hex 24)"

   # OpenAI Platform stack (Responses API, Vector Stores, Realtime Viva, @openai/agents)
   npx convex env set --prod OPENAI_API_KEY "sk-your-openai-key"

   # ChatGPT Dots Remote MCP token
   npx convex env set --prod JUNIPER_MCP_TOKEN "$(openssl rand -hex 24)"
   ```

---

## 2. Frontend Deployment (Vercel)

1. Fork or push this repo to your GitHub account.
2. Go to **[vercel.com/new](https://vercel.com/new)** and import the repository.
3. Framework preset is auto-detected via `vercel.json` / Nitro (`npm run build`).
4. Add only **public** `VITE_*` environment variables in Vercel Project Settings:
   - `VITE_CONVEX_URL=https://<prod-slug>.convex.cloud`
   - `VITE_CONVEX_SITE_URL=https://<prod-slug>.convex.site`
   - *(Optional)* `VITE_UNIVERSITY_NAME=University of Leeds`
   - *(Optional)* `VITE_UNIVERSITY_SHORT=Leeds · Minerva`
5. Deploy! Visit `/` for the public open-source showcase & setup page, and `/c` to sign in to your password-protected personal workspace with `JUNIPER_PASSWORD`.

---

## 3. Automated Daily Sync Options

### Option A — Raspberry Pi / Orange Pi / Linux VPS (Recommended, Free)
Any ARM64/x64 Linux box with Chromium installed (`/usr/bin/chromium`) and SSH access (e.g. over Tailscale):

1. Ensure `.env.local` on your laptop contains your production `CONVEX_SITE_URL` and `JUNIPER_SYNC_TOKEN`.
2. Deploy the lightweight sync worker + daily `07:30` cron job:
   ```bash
   JUNIPER_SSH_HOST=ubuntu@100.x.y.z npm run pi:deploy
   ```
3. Complete your initial university SSO + MFA login via the interactive browser portal (only accessible over your Tailscale/LAN IP):
   ```bash
   JUNIPER_SSH_HOST=ubuntu@100.x.y.z npm run pi:login
   ```
4. Trigger an immediate sync and inspect logs:
   ```bash
   JUNIPER_SSH_HOST=ubuntu@100.x.y.z npm run pi:sync
   JUNIPER_SSH_HOST=ubuntu@100.x.y.z npm run pi:logs
   ```

### Option B — Serverless Kernel Cloud Browser (No Hardware Required)
If you don't own a Raspberry Pi or VPS:
1. Get an API key from [kernel.sh](https://onkernel.com).
2. Set it in Convex:
   ```bash
   npx convex env set --prod KERNEL_API_KEY "your_kernel_api_key"
   ```
3. Open Juniper → **Sync & Dots (`/c/sync`)**, click **Open Cloud Browser**, sign in to Minerva & Panopto inside the live view, and click **Save profile**.
4. Toggle **Daily 07:30 UTC** on — Convex's cron job ([`convex/crons.ts`](../convex/crons.ts)) will run daily automatically.

### Option C — macOS Laptop (`launchd`)
```bash
npm run sync:login
npm run sync:schedule   # installs daily 07:30 macOS launchd job
```

---

## 4. Using Juniper at Another University

Juniper works out of the box with **any university running Blackboard Ultra + Panopto** (and via `npm run sync:import` for any university using `.vtt`/`.srt`/`.pdf`/`.ics` exports):

1. Update `.env.local` (and Convex env vars if using Kernel Cloud):
   ```env
   MINERVA_BASE_URL=https://blackboard.youruni.ac.uk
   PANOPTO_BASE_URL=https://youruni.cloud.panopto.eu
   VITE_UNIVERSITY_NAME=University of Example
   VITE_UNIVERSITY_SHORT=Example · Blackboard
   ```
2. If your university uses a different module code format than `ABCD1234`, extend `inferModuleCode` in [`src/lib/parsers.ts`](../src/lib/parsers.ts) and add a test case in [`src/lib/parsers.test.ts`](../src/lib/parsers.test.ts).
