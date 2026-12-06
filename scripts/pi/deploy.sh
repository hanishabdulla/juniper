#!/usr/bin/env bash
set -euo pipefail

PI_HOST="${JUNIPER_SSH_HOST:-${JUNIPER_PI_HOST:-}}"
if [ -z "$PI_HOST" ]; then
  echo "Error: set JUNIPER_SSH_HOST (e.g. JUNIPER_SSH_HOST=ubuntu@100.x.y.z npm run pi:deploy)" >&2
  exit 1
fi
LOGIN_HOST="${JUNIPER_LOGIN_HOST:-${PI_HOST#*@}}"
REMOTE_DIR="${JUNIPER_REMOTE_DIR:-\$HOME/juniper-sync}"
PROJECT_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

echo "==> Deploying Juniper sync worker to ${PI_HOST}:${REMOTE_DIR}"

# 1. Install Node.js 22 (linux-arm64) in ~/local/node without sudo if missing
ssh -o BatchMode=yes "$PI_HOST" '
set -e
mkdir -p "$HOME/local" "$HOME/juniper-sync/scripts/sync" "$HOME/juniper-sync/src/lib" "$HOME/.juniper"
if [ ! -x "$HOME/local/node/bin/node" ]; then
  echo "Installing Node.js v22.14.0 (linux-arm64) into ~/local/node..."
  curl -fsSL "https://nodejs.org/dist/v22.14.0/node-v22.14.0-linux-arm64.tar.xz" -o /tmp/node22.tar.xz
  rm -rf "$HOME/local/node"
  mkdir -p "$HOME/local/node"
  tar -xJf /tmp/node22.tar.xz -C "$HOME/local/node" --strip-components=1
  rm -f /tmp/node22.tar.xz
fi
"$HOME/local/node/bin/node" -v
'

# 2. Copy minimal sync runner files
REMOTE_EXPANDED=$(ssh -o BatchMode=yes "$PI_HOST" "echo ${REMOTE_DIR}")

scp -q \
  "$PROJECT_ROOT/src/lib/parsers.ts" \
  "$PROJECT_ROOT/src/lib/format.ts" \
  "${PI_HOST}:${REMOTE_EXPANDED}/src/lib/"

scp -q \
  "$PROJECT_ROOT/scripts/sync/types.ts" \
  "$PROJECT_ROOT/scripts/sync/auth.ts" \
  "$PROJECT_ROOT/scripts/sync/minerva.ts" \
  "$PROJECT_ROOT/scripts/sync/panopto.ts" \
  "$PROJECT_ROOT/scripts/sync/uploader.ts" \
  "$PROJECT_ROOT/scripts/sync/local-import.ts" \
  "$PROJECT_ROOT/scripts/sync/schedule.ts" \
  "$PROJECT_ROOT/scripts/sync/cli.ts" \
  "$PROJECT_ROOT/scripts/sync/remote-login.ts" \
  "${PI_HOST}:${REMOTE_EXPANDED}/scripts/sync/"

# 3. Write minimal package.json, .env.local, and install deps (skipping Playwright browser download; uses /usr/bin/chromium)
CONVEX_SITE_URL=$(grep -E '^(VITE_CONVEX_SITE_URL|CONVEX_SITE_URL)=' "$PROJECT_ROOT/.env.local" | tail -n 1 | cut -d= -f2- | tr -d '[:space:]')
SYNC_TOKEN=$(grep -E '^JUNIPER_SYNC_TOKEN=' "$PROJECT_ROOT/.env.local" 2>/dev/null | tail -n 1 | cut -d= -f2- | tr -d '[:space:]' || true)
ICAL_URL=$(grep -E '^MINERVA_ICAL_URL=' "$PROJECT_ROOT/.env.local" 2>/dev/null | tail -n 1 | cut -d= -f2- | tr -d '[:space:]' || true)

ssh -o BatchMode=yes "$PI_HOST" "cat > ${REMOTE_DIR}/package.json" <<'EOF'
{
  "name": "juniper-pi-sync",
  "private": true,
  "type": "module",
  "scripts": {
    "sync": "tsx scripts/sync/cli.ts --sync",
    "login": "tsx scripts/sync/remote-login.ts"
  },
  "dependencies": {
    "dotenv": "^16.5.0",
    "playwright": "^1.52.0",
    "tsx": "^4.19.4"
  }
}
EOF

ssh -o BatchMode=yes "$PI_HOST" "cat > ${REMOTE_EXPANDED}/.env.local" <<EOF
CONVEX_SITE_URL=${CONVEX_SITE_URL}
JUNIPER_SYNC_TOKEN=${SYNC_TOKEN}
MINERVA_ICAL_URL=${ICAL_URL}
JUNIPER_CHROME_EXECUTABLE=/usr/bin/chromium
JUNIPER_LOGIN_HOST=${LOGIN_HOST}
JUNIPER_LOGIN_PORT=7788
EOF

ssh -o BatchMode=yes "$PI_HOST" '
set -e
export PATH="$HOME/local/node/bin:$PATH"
cd "$HOME/juniper-sync"
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --no-audit --no-fund

# Install daily 07:30 cron job (idempotent)
CRON_CMD="30 7 * * * cd $HOME/juniper-sync && PATH=$HOME/local/node/bin:/usr/bin:/bin $HOME/local/node/bin/npm run sync >> $HOME/juniper-sync/sync.log 2>&1"
(crontab -l 2>/dev/null | grep -v "juniper-sync" || true; echo "$CRON_CMD") | crontab -
echo "Installed daily 07:30 crontab:"
crontab -l | grep juniper-sync
'

echo "==> Deployment to ${PI_HOST} complete!"
