import { cronJobs } from 'convex/server'
import { internal } from './_generated/api'

const crons = cronJobs()

// Automatically spin up a headless Kernel cloud browser daily at 07:30 UTC
// using the saved `juniper-leeds` profile, scrape Minerva + Panopto, upload to
// Convex, save refreshed cookies back to the profile, and terminate the session.
crons.daily(
  'daily-kernel-minerva-sync',
  { hourUTC: 7, minuteUTC: 30 },
  internal.kernel.scheduledCloudSync,
)

// Check for open deadlines entering the 48-hour urgency window and emit
// `juniper.deadline.due_soon` MCP Events to subscribed ChatGPT Dots.
crons.daily(
  'daily-dots-deadline-alerts',
  { hourUTC: 8, minuteUTC: 0 },
  internal.mcp.checkDueSoonDeadlines,
)

export default crons
