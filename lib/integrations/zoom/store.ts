import 'server-only'
import { randomUUID } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { newSearchOAuthState, parseSearchOAuthState } from '@/lib/ai/discovery-oauth-state'
import { openZoomTokens, sealZoomTokens } from './seal'
import { refreshZoomTokens, type ZoomTokens } from './oauth'

// ZOOM CONNECTION STORAGE (BOOK-024). One row per person in profile_zoom_connections. The table has no
// RLS policies at all: every read and write here is the service role, and every caller has already
// proved who the person is (the settings actions read the session; the booking path acts for the host
// the booking was given to). Tokens are sealed before they are written and opened only here. Nothing
// sealed ever leaves this module. Every function fails safe: null or false on any error.

export type ZoomConnectionState = 'pending' | 'connected' | 'broken'

export interface ZoomConnectionView {
  state: ZoomConnectionState
  email: string | null
  lastError: string | null
}

type Row = {
  id: string
  profile_id: string
  state: ZoomConnectionState
  zoom_email: string | null
  nonce_hash: string | null
  tokens_ciphertext: string | null
  last_error: string | null
}
type Res<T> = { data: T | null; error: unknown }
interface Query<T> extends PromiseLike<Res<T>> {
  select(columns: string): Query<T>
  eq(column: string, value: unknown): Query<T>
  gt(column: string, value: string): Query<T>
  maybeSingle(): Promise<Res<T extends (infer U)[] ? U : T>>
}
type Table = {
  select(columns: string): Query<Row[]>
  upsert(value: Record<string, unknown>, options: { onConflict: string }): Query<Row[]>
  update(value: Record<string, unknown>): Query<Row[]>
  delete(): Query<Row[]>
}

const COLS = 'id,profile_id,state,zoom_email,nonce_hash,tokens_ciphertext,last_error'

function connections(): Table {
  return (createAdminClient() as unknown as { from(t: string): Table }).from('profile_zoom_connections')
}

function tokensFrom(raw: unknown): ZoomTokens | null {
  if (!raw || typeof raw !== 'object') return null
  const v = raw as Record<string, unknown>
  if (typeof v.accessToken !== 'string' || typeof v.refreshToken !== 'string' || typeof v.expiresAt !== 'string') return null
  return { accessToken: v.accessToken, refreshToken: v.refreshToken, expiresAt: v.expiresAt }
}

export async function readZoomConnection(profileId: string): Promise<ZoomConnectionView | null> {
  try {
    const { data, error } = await connections().select(COLS).eq('profile_id', profileId).maybeSingle()
    if (error || !data) return null
    return { state: data.state, email: data.zoom_email, lastError: data.last_error }
  } catch {
    return null
  }
}

/** Start a connect. A new generation (new id) replaces any earlier row for this person. */
export async function beginZoomConnection(profileId: string): Promise<{ state: string } | null> {
  try {
    const id = randomUUID()
    const oauth = newSearchOAuthState(id)
    const now = new Date()
    const { error } = await connections().upsert(
      {
        id,
        profile_id: profileId,
        state: 'pending',
        zoom_user_id: null,
        zoom_email: null,
        nonce_hash: oauth.nonceHash,
        nonce_expires_at: new Date(now.getTime() + 600_000).toISOString(),
        tokens_ciphertext: null,
        last_error: null,
        connected_at: null,
        updated_at: now.toISOString(),
      },
      { onConflict: 'profile_id' },
    )
    return error ? null : { state: oauth.state }
  } catch {
    return null
  }
}

/** The pending connect a callback answers, only when it belongs to `profileId` and has not expired. */
export async function findPendingZoomConnection(
  profileId: string,
  state: string,
): Promise<{ id: string; nonceHash: string } | null> {
  try {
    const parsed = parseSearchOAuthState(state)
    if (!parsed) return null
    const { data, error } = await connections()
      .select(COLS)
      .eq('id', parsed.connectionId)
      .eq('profile_id', profileId)
      .eq('state', 'pending')
      .eq('nonce_hash', parsed.nonceHash)
      .gt('nonce_expires_at', new Date().toISOString())
      .maybeSingle()
    return error || !data ? null : { id: data.id, nonceHash: parsed.nonceHash }
  } catch {
    return null
  }
}

/** Seal and store tokens. Compare-and-swap on the pending nonce, so a replayed callback writes nothing. */
export async function completeZoomConnection(
  pending: { id: string; nonceHash: string },
  profileId: string,
  tokens: ZoomTokens,
  who: { id: string; email: string | null },
): Promise<boolean> {
  try {
    const sealed = sealZoomTokens({ profileId, connectionId: pending.id }, tokens)
    if (!sealed) return false
    const now = new Date().toISOString()
    const { data, error } = await connections()
      .update({
        state: 'connected',
        tokens_ciphertext: sealed,
        nonce_hash: null,
        nonce_expires_at: null,
        zoom_user_id: who.id,
        zoom_email: who.email,
        last_error: null,
        connected_at: now,
        updated_at: now,
      })
      .eq('id', pending.id)
      .eq('profile_id', profileId)
      .eq('state', 'pending')
      .eq('nonce_hash', pending.nonceHash)
      .select('id')
    return !error && !!data?.length
  } catch {
    return false
  }
}

export async function deleteZoomConnection(profileId: string): Promise<boolean> {
  try {
    const { error } = await connections().delete().eq('profile_id', profileId)
    return !error
  } catch {
    return false
  }
}

/** Mark a connection broken (Zoom refused it). Bookings fall back to the service's link until the host
 *  connects again, and the settings say so. */
export async function markZoomBroken(profileId: string, reason: string): Promise<void> {
  try {
    await connections()
      .update({ state: 'broken', tokens_ciphertext: null, last_error: reason.slice(0, 300), updated_at: new Date().toISOString() })
      .eq('profile_id', profileId)
      .eq('state', 'connected')
  } catch {
    /* the next call tries again */
  }
}

/**
 * A usable access token for this person's Zoom, or null (not connected, broken, or Zoom unreachable).
 * Refreshes when the token is about to expire and stores Zoom's NEW refresh token at once (Zoom rotates
 * it). A refused refresh marks the connection broken; a passing failure leaves it as it is.
 */
export async function zoomAccessTokenFor(profileId: string): Promise<string | null> {
  try {
    const { data, error } = await connections().select(COLS).eq('profile_id', profileId).eq('state', 'connected').maybeSingle()
    if (error || !data) return null
    const binding = { profileId, connectionId: data.id }
    const tokens = tokensFrom(openZoomTokens(binding, data.tokens_ciphertext))
    if (!tokens) {
      await markZoomBroken(profileId, 'The saved Zoom sign-in could not be read. Connect Zoom again.')
      return null
    }
    const outcome = await refreshZoomTokens(tokens)
    if (outcome.kind === 'refused') {
      await markZoomBroken(profileId, 'Zoom stopped accepting this connection. Connect Zoom again.')
      return null
    }
    if (outcome.kind === 'retry') return null
    if (outcome.tokens !== tokens) {
      const sealed = sealZoomTokens(binding, outcome.tokens)
      if (!sealed) return null
      const saved = await connections()
        .update({ tokens_ciphertext: sealed, updated_at: new Date().toISOString() })
        .eq('id', data.id)
        .eq('state', 'connected')
        .select('id')
      if (saved.error || !saved.data?.length) return null
    }
    return outcome.tokens.accessToken
  } catch {
    return null
  }
}
