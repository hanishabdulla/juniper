import { convexQuery } from '@convex-dev/react-query'
import { useQuery } from '@tanstack/react-query'
import { Link, useRouterState } from '@tanstack/react-router'
import {
  BookOpen,
  CalendarClock,
  FolderSearch,
  GraduationCap,
  Home,
  LogOut,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Sprout,
  Sun,
  X,
} from 'lucide-react'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { api } from '@convex/_generated/api'
import { useAuth } from '~/components/AuthGate'
import { AddDeadlineModal, CreateModuleModal } from '~/components/Modals'
import { useTheme } from '~/components/ThemeProvider'
import { formatDateTimeShort } from '~/lib/format'

export function AppShell({ children }: { children: ReactNode }) {
  const { sessionToken, passwordRequired, logout } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [newModuleOpen, setNewModuleOpen] = useState(false)
  const [newDeadlineOpen, setNewDeadlineOpen] = useState(false)
  const pathname = useRouterState({ select: (s) => s.location.pathname })

  const { data: modules } = useQuery(
    convexQuery(api.modules.list, { sessionToken }),
  )
  const { data: runs } = useQuery(
    convexQuery(api.sync.listRuns, { sessionToken, limit: 1 }),
  )
  const lastRun = runs?.[0]

  const navItems: Array<{
    to: '/c' | '/c/planner' | '/c/grades' | '/c/library' | '/c/sync'
    label: string
    shortLabel: string
    icon: typeof Home
    exact?: boolean
  }> = [
    { to: '/c', label: 'Home', shortLabel: 'Home', icon: Home, exact: true },
    { to: '/c/planner', label: 'Planner', shortLabel: 'Planner', icon: CalendarClock },
    { to: '/c/grades', label: 'Grades', shortLabel: 'Grades', icon: GraduationCap },
    { to: '/c/library', label: 'Library', shortLabel: 'Library', icon: FolderSearch },
    { to: '/c/sync', label: 'Sync & Dots', shortLabel: 'Dots', icon: RefreshCw },
  ]

  const drawerContent = (
    <div className="flex flex-col h-full px-3 py-4">
      {/* App brand header */}
      <div className="px-3 pb-4 flex items-center justify-between">
        <Link to="/c" className="flex items-center gap-3 group">
          <div className="w-10 h-10 rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center transition-transform group-hover:scale-105">
            <Sprout className="w-5 h-5" />
          </div>
          <div>
            <div className="font-display text-[22px] leading-none font-semibold tracking-tight text-[var(--md-on-surface)]">
              Juniper
            </div>
            <div className="text-[11px] font-mono text-[var(--md-on-surface-variant)] mt-1">
              {(import.meta.env.VITE_UNIVERSITY_SHORT as string | undefined) || 'Leeds · Minerva'}
            </div>
          </div>
        </Link>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleTheme}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container-high)] transition-colors"
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? (
              <Sun className="w-[18px] h-[18px]" />
            ) : (
              <Moon className="w-[18px] h-[18px]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="lg:hidden w-9 h-9 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container-high)]"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* M3 Extended FAB */}
      <div className="px-2 pb-5">
        <button
          type="button"
          onClick={() => {
            setDrawerOpen(false)
            setNewDeadlineOpen(true)
          }}
          className="md-fab w-full h-14 px-5 inline-flex items-center gap-3 text-sm"
        >
          <Plus className="w-5 h-5" />
          <span>New deadline</span>
        </button>
      </div>

      {/* Primary Destinations (M3 Navigation Drawer Pill Items) */}
      <nav className="space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon
          const active = item.exact
            ? pathname === item.to
            : pathname.startsWith(item.to)
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setDrawerOpen(false)}
              className={`flex items-center gap-3.5 h-12 px-4 rounded-full text-sm transition-colors ${
                active
                  ? 'bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] font-semibold'
                  : 'text-[var(--md-on-surface-variant)] font-medium hover:bg-[var(--md-surface-container-high)]/70 hover:text-[var(--md-on-surface)]'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" strokeWidth={active ? 2.25 : 1.9} />
              <span>{item.label}</span>
            </Link>
          )
        })}
      </nav>

      {/* Divider */}
      <div className="my-4 mx-4 h-px bg-[var(--md-outline-variant)]/60" />

      {/* Modules Section */}
      <div className="flex-1 overflow-y-auto">
        <div className="px-4 mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wide text-[var(--md-on-surface-variant)]">
            Modules
          </span>
          <button
            type="button"
            onClick={() => setNewModuleOpen(true)}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] hover:bg-[var(--md-secondary-container)] hover:text-[var(--md-on-secondary-container)] transition-colors"
            title="Add module"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {modules && modules.length > 0 ? (
          <div className="space-y-1">
            {modules.map((mod) => {
              const active = pathname === `/c/modules/${mod._id}`
              return (
                <Link
                  key={mod._id}
                  to="/c/modules/$moduleId"
                  params={{ moduleId: mod._id }}
                  onClick={() => setDrawerOpen(false)}
                  className={`flex items-center justify-between gap-2 h-11 px-4 rounded-full text-[13.5px] transition-colors ${
                    active
                      ? 'bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] font-semibold'
                      : 'text-[var(--md-on-surface-variant)] font-medium hover:bg-[var(--md-surface-container-high)]/70 hover:text-[var(--md-on-surface)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="j-mod-dot w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ '--mod': mod.color } as CSSProperties}
                    />
                    <span className="truncate">
                      <span className="font-mono text-xs mr-1.5">{mod.code}</span>
                      <span className="opacity-80">{mod.name}</span>
                    </span>
                  </div>
                  {mod.openDeadlineCount > 0 && (
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-[var(--md-surface-container-highest)] text-[var(--md-on-surface-variant)] shrink-0">
                      {mod.openDeadlineCount}
                    </span>
                  )}
                </Link>
              )
            })}
          </div>
        ) : (
          <div className="px-4 py-3 text-xs text-[var(--md-on-surface-variant)] flex items-center gap-2">
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>No modules yet</span>
          </div>
        )}
      </div>

      {/* Sync Status Pill Card + Lock Button */}
      <div className="pt-3 flex items-center gap-2">
        <Link
          to="/c/sync"
          onClick={() => setDrawerOpen(false)}
          className="flex-1 min-w-0 flex items-center justify-between px-4 py-3 rounded-[20px] bg-[var(--md-surface-container)] hover:bg-[var(--md-surface-container-high)] transition-colors"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--md-on-surface)]">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  !lastRun
                    ? 'bg-[var(--md-outline)]'
                    : lastRun.status === 'success'
                      ? 'bg-[var(--md-primary)]'
                      : lastRun.status === 'auth_required'
                        ? 'bg-[var(--md-warning)]'
                        : lastRun.status === 'running'
                          ? 'bg-[var(--md-tertiary)] animate-pulse'
                          : 'bg-[var(--md-error)]'
                }`}
              />
              <span>
                {!lastRun
                  ? 'Sync not run'
                  : lastRun.status === 'success'
                    ? 'Minerva synced'
                    : lastRun.status === 'auth_required'
                      ? 'Sign-in needed'
                      : lastRun.status === 'running'
                        ? 'Syncing…'
                        : 'Sync failed'}
              </span>
            </div>
            <div className="text-[11px] font-mono text-[var(--md-on-surface-variant)] mt-0.5 truncate">
              {lastRun ? formatDateTimeShort(lastRun.startedAt) : 'Daily sync · 07:30'}
            </div>
          </div>
          <RefreshCw className="w-4 h-4 text-[var(--md-on-surface-variant)] shrink-0" />
        </Link>
        {passwordRequired && (
          <button
            type="button"
            onClick={() => void logout()}
            title="Lock Juniper"
            aria-label="Lock Juniper"
            className="w-11 h-11 rounded-[18px] bg-[var(--md-surface-container)] hover:bg-[var(--md-error-container)] text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-error-container)] flex items-center justify-center shrink-0 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  )

  return (
    <div className="min-h-screen flex bg-[var(--md-surface)]">
      {/* Desktop M3 Permanent Navigation Drawer */}
      <aside className="j-rail hidden lg:block w-[280px] shrink-0 bg-[var(--md-surface-container-low)] sticky top-0 h-screen">
        {drawerContent}
      </aside>

      {/* Mobile M3 Modal Navigation Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[var(--j-scrim)] backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="j-rail relative w-[300px] max-w-[85vw] bg-[var(--md-surface-container-low)] h-full rounded-r-[28px] shadow-[var(--md-elev-3)] z-10">
            {drawerContent}
          </aside>
        </div>
      )}

      {/* Main Content Surface */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile M3 Top App Bar */}
        <header className="lg:hidden sticky top-0 z-30 h-16 flex items-center justify-between px-4 bg-[var(--md-surface)]/95 backdrop-blur-md dark:border-b dark:border-[var(--j-hairline)]">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)]"
            aria-label="Open navigation"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-display text-xl font-medium text-[var(--md-on-surface)]">
            Juniper
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container-high)]"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? (
                <Sun className="w-5 h-5" />
              ) : (
                <Moon className="w-5 h-5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setNewDeadlineOpen(true)}
              className="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]"
              aria-label="New deadline"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1160px] mx-auto px-4 sm:px-8 pt-4 sm:pt-8 pb-28 lg:pb-12">
          {children}
        </main>

        {/* Mobile M3 Bottom Navigation Bar */}
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-20 bg-[var(--md-surface-container)] dark:bg-[var(--md-surface-dim)] dark:border-t dark:border-[var(--j-hairline)] px-1 grid grid-cols-5 items-center">
          {navItems.map((item) => {
            const Icon = item.icon
            const active = item.exact
              ? pathname === item.to
              : pathname.startsWith(item.to)
            return (
              <Link
                key={item.to}
                to={item.to}
                className="flex flex-col items-center justify-center gap-1"
              >
                <span
                  className={`w-16 h-8 rounded-full flex items-center justify-center transition-colors ${
                    active
                      ? 'bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)]'
                      : 'text-[var(--md-on-surface-variant)]'
                  }`}
                >
                  <Icon className="w-5 h-5" strokeWidth={active ? 2.3 : 1.9} />
                </span>
                <span
                  className={`text-[11px] ${
                    active
                      ? 'font-semibold text-[var(--md-on-surface)]'
                      : 'font-medium text-[var(--md-on-surface-variant)]'
                  }`}
                >
                  {item.shortLabel}
                </span>
              </Link>
            )
          })}
        </nav>
      </div>

      {newModuleOpen && (
        <CreateModuleModal onClose={() => setNewModuleOpen(false)} />
      )}
      {newDeadlineOpen && (
        <AddDeadlineModal
          modules={modules ?? []}
          onClose={() => setNewDeadlineOpen(false)}
        />
      )}
    </div>
  )
}
