import { ConvexQueryClient } from '@convex-dev/react-query'
import { QueryClient } from '@tanstack/react-query'
import { createRouter } from '@tanstack/react-router'
import { ConvexReactClient } from 'convex/react'
import { routeTree } from './routeTree.gen'

export interface RouterContext {
  queryClient: QueryClient
  convexClient: ConvexReactClient | null
  convexUrl: string | null
}

export function getRouter() {
  const convexUrl = (import.meta.env.VITE_CONVEX_URL as string | undefined) || null

  let convexClient: ConvexReactClient | null = null
  let queryClient: QueryClient

  if (convexUrl) {
    convexClient = new ConvexReactClient(convexUrl)
    const convexQueryClient = new ConvexQueryClient(convexClient)
    queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          queryKeyHashFn: convexQueryClient.hashFn(),
          queryFn: convexQueryClient.queryFn(),
          staleTime: Infinity,
          gcTime: 1000 * 60 * 5,
        },
      },
    })
    convexQueryClient.connect(queryClient)
  } else {
    queryClient = new QueryClient()
  }

  const router = createRouter({
    routeTree,
    context: {
      queryClient,
      convexClient,
      convexUrl,
    },
    defaultPreload: 'intent',
    scrollRestoration: true,
  })

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
