// THE QUICK BUILDER SIGNALS (SCAN-1368): what the four signed-out builders (/free-spotlight, /create-a-space,
// /launch-your-website, /email-marketing) record about themselves, so their funnel can be read the way Create a
// Space's is. Same rules as lib/create-space/signal.ts: first-party only, anonymous (a per-tab key, never a cookie),
// a closed set of props checked here before anything is written, and an exactly-once key per tab, event and feature.
// The finish is recorded on the server (app/finish/[feature]/route.ts and finishSignedIn), where it has an actor.
//
// PURE and client-safe: the studio builds a payload with it and app/api/feature-builder/signal checks the same payload.

import { isFeatureId, type FeatureId } from './catalog'
import { isVisitorKey } from '@/lib/create-space/signal'

export const FEATURE_SIGNALS = ['featurebuilder.started', 'featurebuilder.claimed'] as const
export type FeatureSignal = (typeof FEATURE_SIGNALS)[number]

/** Where the browser sends a signal. */
export const FEATURE_SIGNAL_URL = '/api/feature-builder/signal'

type Props = { feature: FeatureId; method?: 'email' | 'google' }

interface FeatureSignalBody {
  v: string
  event: FeatureSignal
  props: Props
}

/** Read a posted body. Null when any part is not what it must be. Total. */
export function parseFeatureSignalBody(raw: unknown): FeatureSignalBody | null {
  if (!raw || typeof raw !== 'object') return null
  const b = raw as Record<string, unknown>
  if (!isVisitorKey(b.v) || typeof b.event !== 'string' || !(FEATURE_SIGNALS as readonly string[]).includes(b.event)) return null
  const event = b.event as FeatureSignal
  const p = (b.props && typeof b.props === 'object' ? b.props : {}) as Record<string, unknown>
  if (!isFeatureId(p.feature)) return null
  if (event === 'featurebuilder.claimed') {
    if (p.method !== 'email' && p.method !== 'google') return null
    return { v: b.v, event, props: { feature: p.feature, method: p.method } }
  }
  return { v: b.v, event, props: { feature: p.feature } }
}

/** The exactly-once key: one per tab, event and feature. */
export function featureSignalKey(body: FeatureSignalBody): string {
  return `feature_builder:${body.v}:${body.event}:${body.props.feature}`
}
