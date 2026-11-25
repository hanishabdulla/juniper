# Juniper

A University of Leeds academic planner, gradebook, and lecture archive built with **TanStack Start**, **TanStack Router + Query**, **Convex**, and **Material Design 3**, paired with a deterministic **Minerva (Blackboard Ultra)** + **Panopto** sync pipeline.

## Features

- **Material Design 3 UI**: Botanical tonal surface palette, permanent Navigation Drawer + Extended FAB on desktop, Bottom Navigation Bar on mobile, full-pill search bars, and segmented filters.
- **Panopto Lecture Transcript Reader**: Timestamped UK English (`language=1`) transcripts parsed from Panopto SRT/VTT/TXT captions, live in-transcript search, Timestamped vs. Clean Prose views, and personal study notes.
- **Slides & Course Materials**: Recursive Minerva Ultra content scraper with SHA-256 content-hash deduplication into Convex File Storage.
- **Minerva Gradebook (`/grades`)**: Clean M3 table of coursework, portfolio, and quiz marks synced directly from Minerva.
- **Planner & Deadlines (`/planner`)**: Coursework and assessment schedule synced from Minerva calendar items and optional `.ics` feeds.
- **Full-Text Library Search (`/library`)**: Convex search indexes across all lecture transcripts and slide titles.
- **AI Agent Context API**: Copy per-module or full workspace Markdown in the UI, or fetch live context via `GET <CONVEX_SITE_URL>/api/context`.

## Quick Start

```bash
npm install
npm run dev
```

## Syncing from an Always-On Linux Host (e.g. Orange Pi over Tailscale)

```bash
# Deploy Node 22 + sync runner + daily 07:30 cron job
npm run pi:deploy

# Start the Tailscale interactive Chrome login portal for Leeds SSO + MFA
npm run pi:login

# Trigger an immediate Minerva + Panopto sync into Convex
npm run pi:sync

# Check cron logs
npm run pi:logs
```

## Local Sync & Folder Import

```bash
# Sign in locally (headed Chromium)
npm run sync:login

# Run local sync
npm run sync

# Or import a local folder of .vtt/.srt/.pdf/.ics files
npm run sync:import -- ./path/to/modules
```
