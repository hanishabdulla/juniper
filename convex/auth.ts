import { ConvexError, v } from 'convex/values'
import { internal } from './_generated/api'
import {
  type ActionCtx,
  type MutationCtx,
  type QueryCtx,
  internalQuery,
  mutation,
  query,
} from './_generated/server'

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function generateRandomToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function constantTimeEquals(a: string, b: string): boolean {
  const aBytes = new TextEncoder().encode(a)
  const bBytes = new TextEncoder().encode(b)
  const maxLen = Math.max(aBytes.length, bBytes.length)
  let diff = aBytes.length ^ bBytes.length
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0)
  }
  return diff === 0
}

export function isPasswordConfigured(): boolean {
  return Boolean(process.env.JUNIPER_PASSWORD && process.env.JUNIPER_PASSWORD.length > 0)
}

export async function isValidSession(
  ctx: QueryCtx | MutationCtx,
  sessionToken?: string,
): Promise<boolean> {
  if (!isPasswordConfigured()) return true
  if (!sessionToken || sessionToken.length < 16) return false
  const tokenHash = await sha256Hex(sessionToken)
  const session = await ctx.db
    .query('sessions')
    .withIndex('by_token_hash', (q) => q.eq('tokenHash', tokenHash))
    .first()
  if (!session) return false
  return session.expiresAt > Date.now()
}

export async function requireAuth(
  ctx: QueryCtx | MutationCtx,
  sessionToken?: string,
): Promise<void> {
  const ok = await isValidSession(ctx, sessionToken)
  if (!ok) {
    throw new ConvexError('UNAUTHORIZED')
  }
}

export const verifySessionInternal = internalQuery({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    return await isValidSession(ctx, args.sessionToken)
  },
})

export async function requireAuthAction(
  ctx: ActionCtx,
  sessionToken?: string,
): Promise<void> {
  if (!isPasswordConfigured()) return
  const ok: boolean = await ctx.runQuery(internal.auth.verifySessionInternal, {
    sessionToken,
  })
  if (!ok) {
    throw new ConvexError('UNAUTHORIZED')
  }
}

export const status = query({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const passwordRequired = isPasswordConfigured()
    if (!passwordRequired) {
      return { passwordRequired: false, authenticated: true }
    }
    const authenticated = await isValidSession(ctx, args.sessionToken)
    return { passwordRequired: true, authenticated }
  },
})

export const login = mutation({
  args: { password: v.string() },
  handler: async (ctx, args) => {
    const configured = process.env.JUNIPER_PASSWORD
    if (!configured) {
      return { ok: true as const, token: '' }
    }
    if (!constantTimeEquals(args.password, configured)) {
      return { ok: false as const, error: 'Incorrect password' }
    }

    const token = generateRandomToken()
    const tokenHash = await sha256Hex(token)
    const now = Date.now()
    await ctx.db.insert('sessions', {
      tokenHash,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    })

    return { ok: true as const, token }
  },
})

export const logout = mutation({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    if (!args.sessionToken) return
    const tokenHash = await sha256Hex(args.sessionToken)
    const existing = await ctx.db
      .query('sessions')
      .withIndex('by_token_hash', (q) => q.eq('tokenHash', tokenHash))
      .first()
    if (existing) {
      await ctx.db.delete(existing._id)
    }
  },
})
