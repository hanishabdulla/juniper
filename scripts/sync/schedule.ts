import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const LABEL = 'com.juniper.sync'

export async function installLaunchdSchedule(options: {
  projectRoot: string
  hour: number
  minute: number
  loadNow?: boolean
}): Promise<{ plistPath: string; loaded: boolean }> {
  const home = os.homedir()
  const agentsDir = path.join(home, 'Library', 'LaunchAgents')
  const logsDir = path.join(home, '.juniper', 'logs')
  await fs.mkdir(agentsDir, { recursive: true })
  await fs.mkdir(logsDir, { recursive: true })

  const nodeBin = process.execPath
  const npmBin = path.join(path.dirname(nodeBin), 'npm')
  const plistPath = path.join(agentsDir, `${LABEL}.plist`)

  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${npmBin}</string>
    <string>run</string>
    <string>sync</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${options.projectRoot}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>${path.dirname(nodeBin)}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
  </dict>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Hour</key>
    <integer>${options.hour}</integer>
    <key>Minute</key>
    <integer>${options.minute}</integer>
  </dict>
  <key>StandardOutPath</key>
  <string>${path.join(logsDir, 'sync.out.log')}</string>
  <key>StandardErrorPath</key>
  <string>${path.join(logsDir, 'sync.err.log')}</string>
  <key>RunAtLoad</key>
  <false/>
</dict>
</plist>
`

  await fs.writeFile(plistPath, plist, 'utf8')

  let loaded = false
  if (options.loadNow && process.platform === 'darwin') {
    try {
      execFileSync('launchctl', ['unload', plistPath], { stdio: 'ignore' })
    } catch {
      // ignore if not previously loaded
    }
    execFileSync('launchctl', ['load', plistPath], { stdio: 'inherit' })
    loaded = true
  }

  return { plistPath, loaded }
}
