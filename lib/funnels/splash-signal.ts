// THE SPLASH FUNNEL SIGNALS (SCAN-1574): /join?seq=<slug> feature funnels report "entered" and "captured" so the
// sequence stats can read entered -> captured -> signed up (ADR-617). Both were sent only to /api/track, which drops
// every signed-out post by design, and a splash visitor is signed out by definition: not one row reached the
// engagement ledger. A signed-out visitor now posts them to the quick builders' anonymous door
// (app/api/feature-builder/signal) under the same rules as lib/feature-builder/signal.ts: a per-tab key, a closed
// body, an exactly-once key per tab, event and sequence. The sequence slug is an operator's stored key, never
// anything a visitor typed.
//
// PURE and client-safe: the funnel builds a payload with it and the route checks the same payload.

import { isVisitorKey } from '@/lib/create-space/signal'

export const SPLASH_SIGNALS = ['onboarding.funnel_entered', 'onboarding.funnel_captured'] as const
export type SplashSignal = (typeof SPLASH_SIGNALS)[number]

const SEQ_RE = /^[a-z0-9][a-z0-9-]{0,59}$/

interface SplashSignalBody {
  v: string
  event: SplashSignal
  props: { seq: string; style: 'feature' }
}

/** Read a posted body. Null when any part is not what it must be. Total. */
export function parseSplashSignalBody(raw: unknown): SplashSignalBody | null {
  if (!raw || typeof raw !== 'object') return null
  const b = raw as Record<string, unknown>
  if (!isVisitorKey(b.v) || typeof b.event !== 'string' || !(SPLASH_SIGNALS as readonly string[]).includes(b.event)) return null
  const p = (b.props && typeof b.props === 'object' ? b.props : {}) as Record<string, unknown>
  if (typeof p.seq !== 'string' || !SEQ_RE.test(p.seq) || p.style !== 'feature') return null
  return { v: b.v, event: b.event as SplashSignal, props: { seq: p.seq, style: 'feature' } }
}

/** The exactly-once key: one per tab, event and sequence. */
export function splashSignalKey(body: SplashSignalBody): string {
  return `splash:${body.v}:${body.event}:${body.props.seq}`
}
