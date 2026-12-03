// The Marketing console's list views (LIVE-3056). Kept out of the client workspace module so the server page can read
// `?view=` with it: a function exported from a 'use client' file cannot be called on the server (LIVE-3057).
export type MarketingView = 'sent' | 'waiting' | 'drafts' | 'funnels'
const VIEWS: readonly MarketingView[] = ['sent', 'waiting', 'drafts', 'funnels']
export const isMarketingView = (v: unknown): v is MarketingView => typeof v === 'string' && (VIEWS as readonly string[]).includes(v)
