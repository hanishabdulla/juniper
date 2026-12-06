import { convexQuery } from '@convex-dev/react-query'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useMutation } from 'convex/react'
import { ArrowLeft, Eye, EyeOff, Lock, Moon, Sprout, Sun } from 'lucide-react'
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { api } from '@convex/_generated/api'
import { useTheme } from '~/components/ThemeProvider'

const STORAGE_KEY = 'juniper_session_token'

interface AuthContextValue {
  sessionToken: string | undefined
  passwordRequired: boolean
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue>({
  sessionToken: undefined,
  passwordRequired: false,
  logout: async () => {},
})

export function useAuth() {
  return useContext(AuthContext)
}

export function useSessionToken(): string | undefined {
  return useContext(AuthContext).sessionToken
}

export function AuthGate({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const { theme, toggleTheme } = useTheme()
  const [hydrated, setHydrated] = useState(false)
  const [token, setToken] = useState<string | undefined>(undefined)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const loginMutation = useMutation(api.auth.login)
  const logoutMutation = useMutation(api.auth.logout)

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY) || undefined
      setToken(saved)
    } catch {
      // ignore storage errors
    }
    setHydrated(true)
  }, [])

  const { data: status, isPending } = useQuery({
    ...convexQuery(api.auth.status, { sessionToken: token }),
    enabled: hydrated,
  })

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!password) return
    setSubmitting(true)
    setError(null)
    try {
      const res = await loginMutation({ password })
      if (!res.ok) {
        setError(res.error || 'Incorrect password')
        return
      }
      const nextToken = res.token || undefined
      setToken(nextToken)
      setPassword('')
      try {
        if (nextToken) {
          window.localStorage.setItem(STORAGE_KEY, nextToken)
        }
      } catch {
        // ignore
      }
      await queryClient.invalidateQueries()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleLogout() {
    const current = token
    setToken(undefined)
    try {
      window.localStorage.removeItem(STORAGE_KEY)
    } catch {
      // ignore
    }
    if (current) {
      await logoutMutation({ sessionToken: current }).catch(() => undefined)
    }
    queryClient.clear()
  }

  if (!hydrated || isPending) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--md-surface)] p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center animate-pulse">
            <Sprout className="w-6 h-6" />
          </div>
          <div className="text-xs font-mono text-[var(--md-on-surface-variant)]">
            Checking session…
          </div>
        </div>
      </div>
    )
  }

  if (status?.passwordRequired && !status.authenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--md-surface)] p-5 relative">
        <button
          type="button"
          onClick={toggleTheme}
          className="fixed top-4 right-4 w-10 h-10 rounded-full flex items-center justify-center bg-[var(--md-surface-container)] text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container-high)] transition-colors"
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>
        <div className="j-surface-edge w-full max-w-md rounded-[28px] bg-[var(--md-surface-container-low)] p-7 sm:p-8 shadow-sm dark:shadow-[var(--md-elev-2)] space-y-6">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center shrink-0">
              <Sprout className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-semibold text-[var(--md-on-surface)] leading-tight">
                Unlock Juniper
              </h1>
              <p className="text-xs text-[var(--md-on-surface-variant)] mt-0.5">
                Personal University of Leeds workspace
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="juniper-password"
                className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[var(--md-on-surface-variant)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="juniper-password"
                  type={showPassword ? 'text' : 'password'}
                  autoFocus
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your Juniper password"
                  className="md-input w-full h-12 pl-11 pr-11 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container-high)] absolute right-1.5 top-1/2 -translate-y-1/2"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div className="px-4 py-2.5 rounded-2xl bg-[var(--md-error-container)] text-[var(--md-on-error-container)] text-xs font-medium">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !password}
              className="md-btn-filled w-full h-12 text-sm disabled:opacity-50"
            >
              {submitting ? 'Unlocking…' : 'Unlock'}
            </button>
          </form>

          <div className="flex items-center justify-between text-[11px] text-[var(--md-on-surface-variant)] pt-1">
            <Link
              to="/"
              className="inline-flex items-center gap-1 text-[var(--md-primary)] hover:underline font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Project overview</span>
            </Link>
            <span>Sessions stay signed in for 30 days.</span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <AuthContext.Provider
      value={{
        sessionToken: token,
        passwordRequired: Boolean(status?.passwordRequired),
        logout: handleLogout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
