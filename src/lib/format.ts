export function formatTimestamp(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '—'
  const mins = Math.round(seconds / 60)
  if (mins < 60) return `${mins}m`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m > 0 ? `${h}h ${m}m` : `${h}h`
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function formatDateShort(epochMs: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(epochMs))
}

export function formatDateTimeShort(epochMs: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(epochMs))
}

export function formatRelativeDue(epochMs: number): {
  label: string
  tone: 'overdue' | 'urgent' | 'soon' | 'calm'
} {
  const diffMs = epochMs - Date.now()
  const diffDays = Math.ceil(diffMs / (24 * 60 * 60 * 1000))

  if (diffMs < 0) {
    const overdueDays = Math.max(1, Math.floor(Math.abs(diffMs) / (24 * 60 * 60 * 1000)))
    return {
      label: overdueDays === 1 ? 'Overdue 1d' : `Overdue ${overdueDays}d`,
      tone: 'overdue',
    }
  }
  if (diffDays <= 1) {
    return { label: diffDays === 0 ? 'Due today' : 'Due tomorrow', tone: 'urgent' }
  }
  if (diffDays <= 5) {
    return { label: `In ${diffDays} days`, tone: 'soon' }
  }
  return { label: formatDateShort(epochMs), tone: 'calm' }
}
