import { convexQuery } from '@convex-dev/react-query'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { Check } from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { api } from '@convex/_generated/api'
import { useSessionToken } from '~/components/AuthGate'

export const Route = createFileRoute('/grades')({
  component: GradesPage,
})

function percentBadgeStyle(pct?: number): string {
  if (pct === undefined) {
    return 'bg-[var(--md-surface-container-high)] text-[var(--md-on-surface-variant)]'
  }
  if (pct >= 70) {
    return 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] font-semibold'
  }
  if (pct >= 60) {
    return 'bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)] font-semibold'
  }
  if (pct >= 50) {
    return 'bg-[var(--md-warning-container)] text-[var(--md-on-warning-container)] font-semibold'
  }
  return 'bg-[var(--md-error-container)] text-[var(--md-on-error-container)] font-semibold'
}

function GradesPage() {
  const sessionToken = useSessionToken()
  const { data, isPending } = useQuery(
    convexQuery(api.grades.list, { sessionToken }),
  )

  const [filter, setFilter] = useState<'graded' | 'all' | 'pending'>('graded')
  const [moduleFilter, setModuleFilter] = useState<string>('all')

  const filteredItems = useMemo(() => {
    return (data?.items ?? []).filter((g) => {
      if (g.isCalculated) return false
      if (filter === 'graded' && g.status !== 'graded') return false
      if (filter === 'pending' && g.status === 'graded') return false
      if (moduleFilter !== 'all' && g.moduleId !== moduleFilter) return false
      return true
    })
  }, [data, filter, moduleFilter])

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center px-3 py-1 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] text-xs font-medium mb-2.5">
            Minerva Gradebook
          </div>
          <h1 className="font-display text-4xl font-semibold">
            Grades
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="md-segmented">
            {(
              [
                ['graded', 'Graded'],
                ['all', 'All'],
                ['pending', 'Pending'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                data-active={filter === id}
                onClick={() => setFilter(id)}
              >
                {filter === id && <Check className="w-3.5 h-3.5" />}
                <span>{label}</span>
              </button>
            ))}
          </div>

          <select
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            className="md-input h-10 px-4 text-xs font-medium rounded-full"
          >
            <option value="all">All modules</option>
            {(data?.moduleSummaries ?? [])
              .filter((m) => m.totalCount > 0)
              .map((m) => (
                <option key={m.moduleId} value={m.moduleId}>
                  {m.code} — {m.name}
                </option>
              ))}
          </select>
        </div>
      </div>

      {isPending ? (
        <div className="h-64 rounded-[24px] animate-pulse bg-[var(--md-surface-container)]" />
      ) : filteredItems.length === 0 ? (
        <div className="md-card p-12 text-center space-y-2">
          <div className="font-display text-xl font-semibold">No grades in this view</div>
          <p className="text-xs text-[var(--md-on-surface-variant)]">
            Run <code className="font-mono">npm run pi:sync</code> to pull your latest Minerva gradebook marks.
          </p>
        </div>
      ) : (
        <div className="md-card-elevated overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[var(--md-surface-container-low)] text-xs font-semibold text-[var(--md-on-surface-variant)] border-b border-[var(--md-outline-variant)]/50">
                  <th className="py-3.5 pl-5 pr-3">Module</th>
                  <th className="py-3.5 px-3">Assessment</th>
                  <th className="py-3.5 px-3 hidden sm:table-cell">Category</th>
                  <th className="py-3.5 px-3 hidden md:table-cell">Status</th>
                  <th className="py-3.5 px-3 text-right">Mark</th>
                  <th className="py-3.5 pl-3 pr-5 text-right">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--md-outline-variant)]/40 text-sm">
                {filteredItems.map((g) => (
                  <tr
                    key={g._id}
                    className="j-table-row transition-colors"
                  >
                    <td className="py-3.5 pl-5 pr-3 whitespace-nowrap align-middle">
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold px-2.5 py-1 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)]">
                        <span
                          className="j-mod-dot w-1.5 h-1.5 rounded-full"
                          style={{ '--mod': g.moduleColor } as CSSProperties}
                        />
                        {g.moduleCode}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 align-middle">
                      <div className="font-medium text-[var(--md-on-surface)]">
                        {g.title}
                      </div>
                      {g.feedback && (
                        <div className="text-xs text-[var(--md-on-surface-variant)] mt-0.5 line-clamp-2">
                          {g.feedback}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap align-middle hidden sm:table-cell">
                      {g.category ? (
                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface-variant)]">
                          {g.category}
                        </span>
                      ) : (
                        <span className="text-xs text-[var(--md-on-surface-variant)]">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap align-middle hidden md:table-cell">
                      <span className="text-xs font-mono uppercase text-[var(--md-on-surface-variant)]">
                        {g.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap text-right font-mono font-semibold text-[var(--md-on-surface)] align-middle">
                      {g.displayGrade ?? '—'}
                    </td>
                    <td className="py-3.5 pl-3 pr-5 whitespace-nowrap text-right align-middle">
                      {g.percentage !== undefined ? (
                        <span
                          className={`inline-block font-mono text-xs px-2.5 py-0.5 rounded-full ${percentBadgeStyle(g.percentage)}`}
                        >
                          {g.percentage.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="font-mono text-xs text-[var(--md-on-surface-variant)]">
                          —
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
