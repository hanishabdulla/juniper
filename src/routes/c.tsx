import { Outlet, createFileRoute, useRouteContext } from '@tanstack/react-router'
import { AppShell } from '~/components/AppShell'
import { AuthGate } from '~/components/AuthGate'

export const Route = createFileRoute('/c')({
  component: WorkspaceLayout,
})

function WorkspaceLayout() {
  const { convexClient } = useRouteContext({ from: '__root__' })

  if (!convexClient) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="md-card-elevated max-w-lg w-full p-8 space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-medium tracking-wide text-[var(--md-on-primary-container)] bg-[var(--md-primary-container)] px-3 py-1 rounded-full">
            Juniper Setup
          </div>
          <h1 className="font-display text-3xl font-medium">
            Connect your Convex backend
          </h1>
          <p className="text-sm text-[var(--md-on-surface-variant)] leading-relaxed">
            <code>VITE_CONVEX_URL</code> is not set yet. Run the command below in your project
            folder to start Convex and generate <code>.env.local</code>:
          </p>
          <pre className="j-code bg-[var(--md-inverse-surface)] text-[var(--md-inverse-on-surface)] font-mono text-xs p-4 rounded-2xl overflow-x-auto">
            npx convex dev
          </pre>
        </div>
      </div>
    )
  }

  return (
    <AuthGate>
      <AppShell>
        <Outlet />
      </AppShell>
    </AuthGate>
  )
}
