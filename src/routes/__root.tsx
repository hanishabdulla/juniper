import { QueryClientProvider } from '@tanstack/react-query'
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
} from '@tanstack/react-router'
import { ConvexProvider } from 'convex/react'
import { THEME_INIT_SCRIPT, ThemeProvider } from '~/components/ThemeProvider'
import type { RouterContext } from '~/router'
import appCss from '~/styles/app.css?url'

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { name: 'theme-color', content: '#F7FBF6' },
      { title: 'Juniper — Self-Hosted AI Academic OS for University of Leeds' },
      {
        name: 'description',
        content:
          'Open-source academic workspace syncing Minerva & Panopto into Convex with ChatGPT Dots Remote MCP & Events, OpenAI Responses + File Search, Realtime Viva Coach, and @openai/agents.',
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
        href: 'https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400..600;1,6..72,400..500&family=Roboto+Flex:opsz,wght,GRAD@8..144,400..700,-200..150&family=Roboto+Mono:wght@400;500&display=swap',
      },
    ],
  }),
  component: RootDocument,
})

function RootDocument() {
  const { queryClient, convexClient } = Route.useRouteContext()

  const content = convexClient ? (
    <ConvexProvider client={convexClient}>
      <QueryClientProvider client={queryClient}>
        <Outlet />
      </QueryClientProvider>
    </ConvexProvider>
  ) : (
    <QueryClientProvider client={queryClient}>
      <Outlet />
    </QueryClientProvider>
  )

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="bg-[var(--md-surface)] text-[var(--md-on-surface)]">
        <ThemeProvider>{content}</ThemeProvider>
        <Scripts />
      </body>
    </html>
  )
}
