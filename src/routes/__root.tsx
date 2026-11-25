import { QueryClientProvider } from '@tanstack/react-query'
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
} from '@tanstack/react-router'
import { ConvexProvider } from 'convex/react'
import { AppShell } from '~/components/AppShell'
import { AuthGate } from '~/components/AuthGate'
import { THEME_INIT_SCRIPT, ThemeProvider } from '~/components/ThemeProvider'
import type { RouterContext } from '~/router'
import appCss from '~/styles/app.css?url'

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { name: 'theme-color', content: '#F7FBF6' },
      { title: 'Juniper — University Planner & Lecture Archive' },
      {
        name: 'description',
        content:
          'University of Leeds academic planner, Panopto lecture transcripts, Minerva slides, and agent-ready study context.',
      },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
      {
        rel: 'preconnect',
        href: 'https://fonts.gstatic.com',
        crossOrigin: 'anonymous',
      },
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Roboto+Flex:opsz,wght,GRAD@8..144,400..700,-200..150&family=Roboto+Mono:wght@400;500&display=swap',
      },
    ],
  }),
  component: RootDocument,
})

function RootDocument() {
  const { queryClient, convexClient } = Route.useRouteContext()

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="bg-[var(--md-surface)] text-[var(--md-on-surface)]">
        <ThemeProvider>
          {convexClient ? (
            <ConvexProvider client={convexClient}>
              <QueryClientProvider client={queryClient}>
                <AuthGate>
                  <AppShell>
                    <Outlet />
                  </AppShell>
                </AuthGate>
              </QueryClientProvider>
            </ConvexProvider>
          ) : (
            <MissingConvexNotice />
          )}
        </ThemeProvider>
        <Scripts />
      </body>
    </html>
  )
}

function MissingConvexNotice() {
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
          <code>VITE_CONVEX_URL</code> is not set yet. Run the command below in{' '}
          <code className="font-mono text-xs bg-[var(--md-surface-container-high)] px-2 py-0.5 rounded-md">
            ~/code/juniper
          </code>{' '}
          to start Convex and generate <code>.env.local</code>:
        </p>
        <pre className="j-code bg-[var(--md-inverse-surface)] text-[var(--md-inverse-on-surface)] font-mono text-xs p-4 rounded-2xl overflow-x-auto">
          npx convex dev
        </pre>
      </div>
    </div>
  )
}
