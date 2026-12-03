// The Marketing tab's views (LIVE-3056). A plain module, not the client workspace, because the server page reads
// `?view=` with it: a function exported from a 'use client' file cannot be called on the server.

export type MarketingView = 'sent' | 'waiting' | 'drafts' | 'funnels'
const VIEWS: readonly MarketingView[] = ['sent', 'waiting', 'drafts', 'funnels']
export const isMarketingView = (v: unknown): v is MarketingView => typeof v === 'string' && (VIEWS as readonly string[]).includes(v)
