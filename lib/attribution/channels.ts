// Acquisition channels — the governed taxonomy of HOW a member/lead first reached
// us (ADR-095). Client-safe and pure (its one import is the pure Funnel registry),
// so middleware, server actions, and admin UI can all share one source of truth.

// Each channel maps 1:1 to a registry tag `source_<channel>` (lib/traits/registry.ts),
// stamped on the member at signup so the founding cohort stays segmentable by origin
// forever — the same pattern as the beta_* cohort tags. The richer first/last-touch
// detail (utm, referrer, landing) rides profiles.meta.acquisition / contacts.meta.

import { isFunnelSplashPath } from '@/lib/funnels/definitions'

export const ACQUISITION_CHANNELS = [
  'donor',        // gave money / sponsorship / partnership (flow not built yet — plumbing only)
  'referral',     // a person sent them — invite link or a member's referral/QR code
  'qr_scan',      // scanned a QR code (marketing or personal)
  'event_guest',  // arrived from an event page / guest touchpoint
  'video',        // a video on-ramp (YouTube etc. — the early-adopter sequence's path)
  'social',       // social platforms (IG, TikTok, X, Facebook, LinkedIn, Reddit…)
  'ai_answer',    // an AI answer engine sent them (ChatGPT, Perplexity, Gemini, Copilot, Claude...)
  'paid_search',  // clicked a search ad (Google Ads gclid/gbraid/wbraid, or cpc/ppc from a search engine)
  'search',       // search engines (organic)
  'email',        // an email / newsletter link
  'organic',      // an external site referrer that isn't search/social
  'direct',       // typed the URL / no referrer, no campaign
] as const

export type AcquisitionChannel = (typeof ACQUISITION_CHANNELS)[number]

/** Human label for admin + analytics. */
export const CHANNEL_LABEL: Record<AcquisitionChannel, string> = {
  donor: 'Donor',
  referral: 'Referral',
  qr_scan: 'QR scan',
  event_guest: 'Event guest',
  video: 'Video',
  social: 'Social',
  ai_answer: 'AI answer',
  paid_search: 'Paid search',
  search: 'Search',
  email: 'Email',
  organic: 'Organic',
  direct: 'Direct',
}

/** The governed registry tag key for a channel (e.g. 'qr_scan' → 'source_qr_scan'). */
export function channelTag(channel: AcquisitionChannel): string {
  return `source_${channel}`
}

export function isChannel(value: string): value is AcquisitionChannel {
  return (ACQUISITION_CHANNELS as readonly string[]).includes(value)
}

// ── Host → channel hints (used to classify a referrer URL) ───────────────────
// Checked BEFORE the search hosts (SCAN-671): gemini.google.com and copilot.microsoft.com would
// otherwise read as plain search, and chatgpt.com, perplexity.ai and claude.ai as 'organic', so the
// channel robots.ts calls primary (AI citation, CONTENT-VOICE §8) was invisible in attribution.
const AI_HOSTS = [
  'chatgpt.com', 'chat.openai.com', 'perplexity.ai', 'gemini.google.com', 'copilot.microsoft.com',
  'claude.ai', 'you.com', 'phind.com', 'meta.ai',
]
const SEARCH_HOSTS = ['google.', 'bing.', 'duckduckgo.', 'yahoo.', 'ecosia.', 'baidu.', 'yandex.']
const SOCIAL_HOSTS = [
  'instagram.', 'tiktok.', 'twitter.', 'x.com', 't.co', 'facebook.', 'fb.com', 'fb.me',
  'linkedin.', 'lnkd.in', 'reddit.', 'threads.', 'youtube.', 'youtu.be', 'pinterest.', 'snapchat.',
]
const VIDEO_HOSTS = ['youtube.', 'youtu.be']

const SEARCH_SOURCES = ['google', 'bing', 'duckduckgo', 'yahoo', 'ecosia', 'baidu', 'yandex']
const PAID_MEDIUMS = ['cpc', 'ppc', 'paid', 'paid_search', 'paid-search', 'sem']

function hostMatches(host: string, needles: string[]): boolean {
  return needles.some((n) => host.includes(n))
}

/**
 * Derive the canonical channel from a first-touch record (landing path + utm +
 * referrer). Pure + deterministic so middleware and the server agree. Priority:
 * explicit entry route > utm > referrer host > direct.
 */
export function deriveChannel(touch: {
  landing?: string | null
  ref?: string | null
  utm?: { source?: string | null; medium?: string | null } | null
  /** Google Ads click id. Auto-tagging adds it with no utm, and the referrer is plain google.com. */
  gclid?: string | null
}): AcquisitionChannel {
  const landing = (touch.landing ?? '').toLowerCase()
  // Entry route is the strongest signal — they literally arrived on it.
  if (landing.startsWith('/q/') || landing === '/q') return 'qr_scan'
  // /join/<x> serves two doors (ADR-1090): a Circle invite TOKEN is a personal
  // referral; a Funnel SPLASH slug (e.g. /join/breathwork, formerly /beta/<slug>)
  // is a campaign landing whose channel comes from utm/referrer below, exactly as
  // it did before the move. Only code Funnels have splashes, so the check is pure.
  if (landing.startsWith('/join/') && !isFunnelSplashPath(landing)) return 'referral'
  if (landing.startsWith('/events/')) return 'event_guest'
  if (landing.startsWith('/give') || landing.startsWith('/donate')) return 'donor'

  const medium = (touch.utm?.medium ?? '').toLowerCase()
  const source = (touch.utm?.source ?? '').toLowerCase()
  // A Google Ads click. Without this it read as organic 'search' (auto-tagging sends a gclid and
  // a google.com referrer, no utm), so ad spend had no channel to land on.
  if (touch.gclid) return 'paid_search'
  if (PAID_MEDIUMS.includes(medium) && SEARCH_SOURCES.includes(source)) return 'paid_search'
  if (medium === 'email' || source.includes('newsletter') || source.includes('email')) return 'email'
  if (medium === 'video' || source.includes('youtube') || source === 'yt') return 'video'
  if (['social', 'cpc', 'paid-social', 'paid_social', 'ppc'].includes(medium)) return 'social'
  if (['instagram', 'ig', 'tiktok', 'twitter', 'x', 'facebook', 'fb', 'linkedin', 'reddit', 'threads', 'pinterest', 'snapchat'].includes(source)) return 'social'
  if (medium === 'referral') return 'referral'
  // ChatGPT appends utm_source=chatgpt.com to the links it cites; the others are what operators type.
  if (['chatgpt.com', 'chatgpt', 'openai', 'perplexity', 'perplexity.ai', 'gemini', 'copilot', 'claude', 'claude.ai'].includes(source)) return 'ai_answer'
  if (SEARCH_SOURCES.includes(source)) return 'search'

  const host = referrerHost(touch.ref)
  if (host) {
    if (hostMatches(host, VIDEO_HOSTS)) return 'video'
    if (hostMatches(host, AI_HOSTS)) return 'ai_answer'
    if (hostMatches(host, SEARCH_HOSTS)) return 'search'
    if (hostMatches(host, SOCIAL_HOSTS)) return 'social'
    return 'organic' // some other external site sent them
  }

  // No campaign, no referrer (and not an external referrer we recognised).
  if (!touch.utm?.source && !touch.utm?.medium && !touch.ref) return 'direct'
  return 'organic'
}

/** Lowercased hostname of a referrer URL, or null if absent/unparseable. */
export function referrerHost(ref: string | null | undefined): string | null {
  if (!ref) return null
  // New cookies hold the site name only (EMAIL-087); cookies written before that hold a full URL.
  const value = ref.trim()
  try {
    const host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`).hostname.toLowerCase()
    return host || null
  } catch {
    return null
  }
}
