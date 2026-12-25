// The one pure helper both halves of analytics need — and the reason it lives alone.
//
// WHY THIS FILE EXISTS. `sanitizeProps` used to live in ./track.ts. That is a SERVER
// module: it imports `recordEngagementEvent` (-> lib/supabase/admin -> @supabase/supabase-js)
// and, transitively, lib/automations -> lib/unsubscribe-tokens -> node:crypto. Meanwhile
// ./interaction-events.ts imported this one function from it, ./observe.ts imported
// MAX_BATCH from interaction-events, ./vitals.ts imported getSessionId from observe, and
// components/analytics/web-vitals.tsx -- a 'use client' component mounted in the ROOT
// layout -- imported vitals.
//
// So a five-hop chain of `import` statements, every link of which looks harmless, put
// @supabase/supabase-js and a full crypto-browserify polyfill graph into the browser
// bundle of EVERY page on the site. Measured off the build: ~627KB raw / ~178KB gzip,
// on 390 of 481 routes, none of which could ever execute a line of it. It is the whole
// reason the marketing pages score 0 on Lighthouse's unused-javascript.
//
// Nothing in this function was ever the problem. It takes an unknown and returns a
// bounded bag of primitives; it has no imports and cannot acquire any. It was simply
// parked in a file whose other exports reach the database, and a bundler follows
// modules, not intentions.
//
// KEEP THIS FILE DEPENDENCY-FREE. An import here re-opens the leak for every page.

/**
 * Coerce arbitrary input into a bounded, primitive-only prop bag.
 *
 * Drops anything that is not a string / number / boolean, caps the number of keys and
 * the length of each string. Used on both sides of the wire: the client buffer sanitises
 * before it sends, and the /api/observe sink sanitises again on what arrives, because
 * the client half is attacker-controlled.
 */
/**
 * An acceptable prop KEY: a short identifier, letters/digits/underscore/dot, starting with
 * a letter.
 *
 * An allowlist rather than a denylist of `__proto__` / `constructor` / `prototype`, and the
 * difference matters. A denylist answers "is this one of the three bad names I thought of",
 * which is a question that goes stale; this answers "is this a name our own code would ever
 * produce", which does not. Every real caller passes a plain identifier -- `circleId`,
 * `practiceId`, `hasAvatar`, `path`, `pct`, `medium` -- so nothing legitimate is lost, and
 * the ledger stops being able to accumulate junk keys from a client we do not control.
 *
 * Deliberately the same discipline as `isValidKind` in ./interaction-events.ts, which bounds
 * the open KIND taxonomy the same way. Case-insensitive here because prop keys are camelCase
 * while kind slugs are lowercase.
 */
const SAFE_PROP_KEY = /^[A-Za-z][A-Za-z0-9_.]{0,39}$/

/**
 * ...and the two machinery names that the pattern above does NOT catch.
 *
 * `__proto__` fails SAFE_PROP_KEY on its own (it starts with an underscore), but
 * `constructor` and `prototype` are perfectly ordinary identifiers and sail straight
 * through. An earlier version of this file claimed the allowlist covered all three "as a
 * side effect"; the test for it disagreed, which is the entire reason that test exists.
 * Both checks, because neither is sufficient alone.
 */
const MACHINERY_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export function sanitizeProps(
  input: unknown,
  maxKeys = 20,
  maxLen = 500,
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {}
  if (!input || typeof input !== 'object') return out
  let n = 0
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (n >= maxKeys) break
    // The key is attacker-influenced, so it is checked before it is ever used to write.
    // Shape first (bounds the ledger to identifiers), then the machinery names the shape
    // rule cannot see -- `constructor` and `prototype` are valid identifiers.
    if (!SAFE_PROP_KEY.test(k) || MACHINERY_KEYS.has(k)) continue
    if (typeof v === 'number' || typeof v === 'boolean') {
      out[k] = v
      n++
    } else if (typeof v === 'string') {
      out[k] = v.slice(0, maxLen)
      n++
    }
  }
  return out
}

// ── Pixel safety (LIVE-810, ADR-1720) ────────────────────────────────────────────────────────
//
// The first-party ledger may keep what a member told us; a third-party pixel may not. The
// launch brief's rule: "Wellness data never reaches ad or analytics pixels. That includes
// persona, archetype, Journey topics and Circle topics." Washington's My Health My Data Act and
// the FTC Health Breach Notification Rule treat these signals as sensitive.
//
// So every mirror to Google Analytics (the server Measurement Protocol in ./track.ts, the
// browser gtag in components/analytics/track-provider.tsx) and Vercel Analytics passes its props
// and paths through the two helpers below. They sit here, beside sanitizeProps, because both
// halves need them and this file is dependency-free.

/**
 * Prop keys that never leave for a pixel, compared case-insensitively. Persona and archetype
 * (who someone said they are), the arrival answer, mood, and any topic, interest, Journey or
 * Circle label (what they came for). Ids stay: an opaque uuid says nothing about a person.
 */
const PIXEL_SENSITIVE_KEYS: ReadonlySet<string> = new Set([
  'persona',
  'personas',
  'archetype',
  'archetypes',
  'arrival',
  'arrivalanswer',
  'arrival_answer',
  'mood',
  'feeling',
  'topic',
  'topics',
  'interest',
  'interests',
  'journey',
  'journeyslug',
  'journeytitle',
  'circle',
  'circleslug',
  'circlename',
  'circletopic',
  'agerange',
  'age_band',
  'ageband',
  'gender',
  // What a Space is for, picked in the builder (createspace.offer, SCAN-1374): a Space intent is a persona signal.
  'intents',
])

/**
 * Events that never leave for a pixel AT ALL, whatever their props (PROG-E8B). The key list above
 * strips a prop; this strips the whole event. An editor event says what an owner did while building
 * a page with Vera, which is ours to learn from and nobody else's, so both mirrors (the browser gtag
 * in components/analytics/track-provider.tsx and the server Measurement Protocol in ./track.ts) ask
 * `pixelAllowsEvent` first. The first-party ledger still records it. lib/analytics/events.test.ts
 * pins that every registered `editor.*` event and the three `space.*` activation events are in this set.
 */
const FIRST_PARTY_ONLY_EVENTS: ReadonlySet<string> = new Set([
  'editor.vera_question_accepted',
  'editor.vera_question_dismissed',
  // Space activation (LIVE-2335): what a creator does in their own console is ours to learn from.
  'space.spotlight_published',
  'space.website_published',
  'space.campaign_sent',
  // The acquisition funnel (EMAIL-089): our own count of our own doors.
  'funnel.landing',
  'funnel.cookie_choice',
  'funnel.first_action',
  'funnel.return',
  'funnel.outreach_step',
  // The Fifth Seat (LIVE-4604): who opened a personal link, reserved a seat or let one go is ours alone.
  // The page view (fifthseat.viewed) is the one Fifth Seat event left off this list.
  'fifthseat.invite_opened',
  'fifthseat.reserve_started',
  'fifthseat.reserved',
  'fifthseat.released',
])

/** May this event be mirrored to a third-party pixel? False for the first-party-only set. */
export function pixelAllowsEvent(event: string): boolean {
  return !FIRST_PARTY_ONLY_EVENTS.has(event)
}

/**
 * Route prefixes whose next segment names a Journey, Circle, topic, Practice or Channel. A page
 * view on `/journeys/grief-walks` would tell the pixel what someone is working through, so the
 * slug is replaced with `[slug]` before any path reaches one.
 */
export const PIXEL_PATH_PREFIXES: readonly string[] = [
  '/journeys',
  '/circles',
  '/discover/topics',
  '/discover/journeys',
  '/discover/circles',
  '/discover/practices/pillar',
  '/discover/practices',
  '/practices',
  '/channels',
  '/groups',
  '/topics',
]

/** The slug after any sensitive prefix becomes `[slug]`; every other path passes unchanged. */
export function pixelSafePath(path: string): string {
  if (typeof path !== 'string') return ''
  const q = path.search(/[?#]/)
  const pathname = q === -1 ? path : path.slice(0, q)
  for (const prefix of PIXEL_PATH_PREFIXES) {
    if (pathname.startsWith(prefix + '/')) {
      const rest = pathname.slice(prefix.length + 1)
      const slash = rest.indexOf('/')
      const tail = slash === -1 ? '' : rest.slice(slash)
      if (!rest || rest.startsWith('[')) return pathname
      return `${prefix}/[slug]${tail}`
    }
  }
  return pathname
}

/** The page_title a pixel receives for a path pixelSafePath redacts (SCAN-838). gtag.js attaches
 *  document.title to every hit, and a Journey or Circle page is titled with its name, so the
 *  redacted page_location alone still leaked the name. The site name says nothing about the person. */
export const REDACTED_PAGE_TITLE = 'Frequency'

/** The page_title for a path: the document title as given, or the generic one on a redacted path. */
export function pixelSafeTitle(path: string, documentTitle: string): string {
  return pixelSafePath(path) === path ? documentTitle : REDACTED_PAGE_TITLE
}

/** Path-shaped prop keys whose VALUE is rewritten through pixelSafePath. */
const PATH_KEYS = new Set(['path', 'page', 'page_path', 'pagepath', 'page_location', 'url', 'href', 'from', 'to'])

/**
 * A prop bag fit for a pixel: sensitive keys dropped, path-shaped values redacted. Full URLs keep
 * their origin. Input is assumed already sanitised (primitives only).
 */
export function pixelSafeProps(
  props: Record<string, unknown>,
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {}
  for (const [k, v] of Object.entries(sanitizeProps(props, 40, 500))) {
    const key = k.toLowerCase()
    if (PIXEL_SENSITIVE_KEYS.has(key)) continue
    if (typeof v === 'string' && PATH_KEYS.has(key)) {
      const m = /^(https?:\/\/[^/]+)(\/.*)?$/.exec(v)
      out[k] = m ? m[1] + pixelSafePath(m[2] ?? '/') : pixelSafePath(v)
      continue
    }
    out[k] = v
  }
  return out
}

/** Closed attribution values only. Human labels, arbitrary search terms and private query values stay off pixels. */
export function pixelSafeAttributionQuery(search: string): string {
  const input = new URLSearchParams(search)
  const output = new URLSearchParams()
  // FlowWeb's outbound links (lib/flowweb/short-link.ts) carry utm_source=flowweb; founder_email is the founder's own
  // mailbox (lib/onboarding/funnel-context.ts), email and social its other drafts (SCAN-1370).
  // LIVE-3534: Frequency's own short links (frequ.co, qr_codes.target_url) carry these pairs. Off this list GA4 filed
  // every tap as "(direct)" (Dec 11: 36 local-group taps, 10 signup-link taps, 44 outreach taps, none attributed).
  const pairs = ['email/email', 'qr_scan/qr', 'partner/referral', 'google/cpc', 'instagram/social', 'facebook/social', 'frequency/email', 'flowweb/founder_email', 'flowweb/email', 'flowweb/social', 'local-groups/social', 'share/social', 'outreach/email', 'outreach/whatsapp', 'nextdoor/social', 'flyer/print', 'deal_email/founder_email']
  const source = (input.get('utm_source') ?? '').toLowerCase()
  const medium = (input.get('utm_medium') ?? '').toLowerCase()
  if (pairs.includes(`${source}/${medium}`)) {
    output.set('utm_source', source)
    output.set('utm_medium', medium)
  }
  for (const key of ['utm_campaign', 'utm_id']) {
    const value = input.get(key) ?? ''
    // Compatibility for already-sent Email Studio links only. The old prefix is not a full UUID join.
    const legacyEmail = key === 'utm_campaign' && source === 'frequency' && medium === 'email' && /^email-[0-9a-f]{8}$/i.test(value)
    if (/^(?:[0-9]{1,32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(value) || legacyEmail) output.set(key, value)
  }
  for (const key of ['gclid', 'dclid', 'gbraid', 'wbraid']) {
    const value = input.get(key) ?? ''
    if (/^[A-Za-z0-9_-]{20,200}$/.test(value)) output.set(key, value)
  }
  const encoded = output.toString()
  return encoded ? `?${encoded}` : ''
}

/**
 * `pixelSafeAttributionQuery` as BROWSER SOURCE, for the analytics head script
 * (lib/consent/cookie-consent.ts `gaBootstrapScript`).
 *
 * A literal, never the function's `toString()`: the proxy hashes that script for the nonce-based
 * script policy (SCAN-1243, lib/security/csp-nonce.ts) from a different bundle than the one the page
 * renders it from, and each bundle prints a function its own way, so a printed function made a hash
 * that never matched. Change the rule above and this together; cookie-consent.test.ts runs both over
 * one table and fails when they disagree.
 */
export const PIXEL_SAFE_ATTRIBUTION_QUERY_BROWSER_SOURCE = String.raw`function(search){var input=new URLSearchParams(search),output=new URLSearchParams(),pairs=['email/email','qr_scan/qr','partner/referral','google/cpc','instagram/social','facebook/social','frequency/email','flowweb/founder_email','flowweb/email','flowweb/social','local-groups/social','share/social','outreach/email','outreach/whatsapp','nextdoor/social','flyer/print','deal_email/founder_email'],source=(input.get('utm_source')||'').toLowerCase(),medium=(input.get('utm_medium')||'').toLowerCase();if(pairs.indexOf(source+'/'+medium)>=0){output.set('utm_source',source);output.set('utm_medium',medium);}['utm_campaign','utm_id'].forEach(function(key){var value=input.get(key)||'',legacyEmail=key==='utm_campaign'&&source==='frequency'&&medium==='email'&&/^email-[0-9a-f]{8}$/i.test(value);if(/^(?:[0-9]{1,32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(value)||legacyEmail)output.set(key,value);});['gclid','dclid','gbraid','wbraid'].forEach(function(key){var value=input.get(key)||'';if(/^[A-Za-z0-9_-]{20,200}$/.test(value))output.set(key,value);});var encoded=output.toString();return encoded?'?'+encoded:'';}`

// BOT SCREENS (LIVE-4848, LIVE-4849). Lives here because the GA loader (lib/consent/cookie-consent.ts) may only
// import this module.
// One headless browser network made 1,593 of 2,488 production GA4 sessions on Dec 10-24 2026: Chrome on
// Windows, English, no referrer, landing on /events and /sign-in from 94 countries through home proxies, always
// on a 1280x1200 screen (2.4% engaged). An older data-centre crawler uses 800x600. No real monitor or phone
// reports either size. Reports leave them out (lib/analytics/ga-report.ts) and the GA loader sends them nothing
// (lib/consent/cookie-consent.ts). A new bot shows up as one screen size with almost no engaged sessions: add it.
export const GA_BOT_SCREENS: readonly string[] = ['1280x1200', '800x600']
