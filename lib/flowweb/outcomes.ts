// FlowWeb outcomes (LIVE-2255): what became of the people FlowWeb's messages reached, counted per tag, so
// FlowWeb's weekly review can tell which hunt, message and region worked. A FlowWeb link carries
// utm_source=flowweb, utm_campaign (a hunt or region id) and utm_content (the draft id); /start pages store
// them on the lead (contacts.meta.funnel) and the induction copies them onto the member (profiles.meta.funnel).
//
// Counts only. No name, email or profile id leaves Frequency through this module: a row is a tag pair and
// four numbers. The cold-outreach rows (EMAIL-127, below) add Frequency's own enrollment and contact ids so FlowWeb
// can tie a click to a lead. PURE (no Supabase / Next imports); the route reads the rows.

import { signupMatch } from './crm'
import { isDripLinkSourceTag, isLikelyMailScannerClick, parseDripLinkTitle } from '@/lib/spaces/drip-click'
import { claimTokenFromLink } from '@/lib/crm/claim-event-check'

const MAX_WINDOW_DAYS = 365
const DEFAULT_WINDOW_DAYS = 90
const DAY = 86_400_000

interface OutcomeLead {
  meta: unknown
}
interface OutcomeMember {
  id: string
  meta: unknown
  membership_tier: string | null
}

/** One tag pair's numbers. `content` is null for links sent before drafts were tagged. */
interface OutcomeRow {
  campaign: string | null
  content: string | null
  medium: string | null
  src: string | null
  /** People who left their details on a /start page. */
  leads: number
  /** People who finished signing up. */
  members: number
  /** Members who have hosted at least one published event. */
  hosts: number
  /** Members on any paid plan. */
  paid: number
}

type Tag = { campaign: string | null; content: string | null; medium: string | null; src: string | null }

const str = (v: unknown) => (typeof v === 'string' && v ? v : null)

/** The FlowWeb tag a lead or member carries, or null when FlowWeb did not bring them. */
function flowwebTagOf(meta: unknown): Tag | null {
  if (!meta || typeof meta !== 'object') return null
  const f = (meta as Record<string, unknown>).funnel
  if (!f || typeof f !== 'object') return null
  const r = f as Record<string, unknown>
  if (r.utm_source !== 'flowweb') return null
  return { campaign: str(r.utm_campaign), content: str(r.utm_content), medium: str(r.utm_medium), src: str(r.src) }
}

export function computeOutcomes(input: {
  leads: readonly OutcomeLead[]
  members: readonly OutcomeMember[]
  hostIds: ReadonlySet<string>
}): OutcomeRow[] {
  const rows = new Map<string, OutcomeRow>()
  const rowFor = (t: Tag) => {
    const key = `${t.campaign ?? ''}\u0000${t.content ?? ''}`
    let row = rows.get(key)
    if (!row) {
      row = { ...t, leads: 0, members: 0, hosts: 0, paid: 0 }
      rows.set(key, row)
    }
    row.medium ??= t.medium
    row.src ??= t.src
    return row
  }
  for (const l of input.leads) {
    const t = flowwebTagOf(l.meta)
    if (t) rowFor(t).leads++
  }
  for (const m of input.members) {
    const t = flowwebTagOf(m.meta)
    if (!t) continue
    const row = rowFor(t)
    row.members++
    if (input.hostIds.has(m.id)) row.hosts++
    if ((m.membership_tier ?? 'free') !== 'free') row.paid++
  }
  return [...rows.values()].sort(
    (a, b) => (a.campaign ?? '').localeCompare(b.campaign ?? '') || (a.content ?? '').localeCompare(b.content ?? ''),
  )
}

// ── COLD OUTREACH (EMAIL-127) ────────────────────────────────────────────────────────────────────────
// The personal drip's links carry utm_source=outreach, not flowweb, so the counts above never saw a cold send. These
// rows do, one per lead (drip enrollment) that a link went to: clicks by people, clicks by mail scanners (inside two
// minutes of the send, lib/spaces/drip-click.ts), which steps were clicked, whether the event was claimed and whether
// they signed up. Ids only (the enrollment and its contact, both Frequency's own ids, which FlowWeb can ask the CRM
// about): no name or address leaves.

interface OutreachCode {
  id: string
  slug: string | null
  title: string | null
  source_tag: string | null
  created_at: string | null
}
interface OutreachEnrollment {
  id: string
  contact_id: string | null
  email: string | null
  context: unknown
}
interface OutreachRow {
  src: 'outreach'
  campaign: string
  enrollment: string
  contact: string | null
  /** Clicks by a person (outside the scanner window). */
  clicks: number
  /** Clicks inside two minutes of the send: a mail scanner, not a person. */
  scanner_clicks: number
  /** utm_content of each step link a person clicked, e.g. step1-claim. */
  clicked: string[]
  /** The event the claim link named was claimed in the window. */
  claimed: boolean
  /** How we know they joined: the member arrived through one of these links, the same address, or the same custom
   *  domain. Null when they have not. */
  signed_up: 'link' | 'email' | 'domain' | null
}

/** The claim token a drip enrollment's claim link names (/events/claim/<token>), or null. */
export function claimTokenOf(context: unknown): string | null {
  return claimTokenFromLink(context && typeof context === 'object' ? (context as Record<string, unknown>).claim_link : null)
}

export function computeOutreachOutcomes(input: {
  codes: readonly OutreachCode[]
  scans: readonly { qr_code_id: string; scanned_at: string }[]
  enrollments: readonly OutreachEnrollment[]
  /** Claim tokens of events claimed in the window. */
  claimedTokens: ReadonlySet<string>
  /** Short-link slugs new members first arrived through (profiles.meta.acquisition.first_touch.code). */
  signupSlugs: ReadonlySet<string>
  /** Addresses of members who joined in the window (their root-Space contacts). */
  memberEmails: readonly string[]
}): OutreachRow[] {
  const enrollments = new Map(input.enrollments.map((e) => [e.id, e]))
  const codes = new Map<string, { code: OutreachCode; enrollment: string; content: string }>()
  const rows = new Map<string, OutreachRow>()
  for (const c of input.codes) {
    const t = parseDripLinkTitle(c.title)
    if (!t || !isDripLinkSourceTag(c.source_tag)) continue
    codes.set(c.id, { code: c, enrollment: t.enrollmentId, content: `step${t.stepOrder}-${t.link}` })
    let row = rows.get(t.enrollmentId)
    if (!row) {
      const e = enrollments.get(t.enrollmentId)
      const token = e ? claimTokenOf(e.context) : null
      row = {
        src: 'outreach',
        campaign: c.source_tag as string,
        enrollment: t.enrollmentId,
        contact: e?.contact_id ?? null,
        clicks: 0,
        scanner_clicks: 0,
        clicked: [],
        claimed: !!token && input.claimedTokens.has(token),
        signed_up: e?.email ? signupMatch(e.email, input.memberEmails) : null,
      }
      rows.set(t.enrollmentId, row)
    }
    if (c.slug && input.signupSlugs.has(c.slug)) row.signed_up = 'link'
  }
  for (const s of input.scans) {
    const hit = codes.get(s.qr_code_id)
    if (!hit) continue
    const row = rows.get(hit.enrollment) as OutreachRow
    if (isLikelyMailScannerClick(hit.code.created_at, s.scanned_at)) {
      row.scanner_clicks++
      continue
    }
    row.clicks++
    if (!row.clicked.includes(hit.content)) row.clicked.push(hit.content)
  }
  for (const row of rows.values()) row.clicked.sort()
  return [...rows.values()].sort((a, b) => a.campaign.localeCompare(b.campaign) || a.enrollment.localeCompare(b.enrollment))
}

/** FlowWeb's request: `{ "since": ISO date }`, optional, at most a year back. Defaults to 90 days. */
export function parseOutcomesRequest(raw: unknown, now = new Date()): { since: Date } | { error: string } {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null
  if (!o) return { error: 'the body is not a JSON object' }
  if (o.since === undefined) return { since: new Date(now.getTime() - DEFAULT_WINDOW_DAYS * DAY) }
  const since = typeof o.since === 'string' ? new Date(o.since) : new Date(Number.NaN)
  if (Number.isNaN(since.getTime())) return { error: 'since must be an ISO date' }
  if (since.getTime() > now.getTime()) return { error: 'since is in the future' }
  if (now.getTime() - since.getTime() > MAX_WINDOW_DAYS * DAY) return { error: `since is more than ${MAX_WINDOW_DAYS} days back` }
  return { since }
}
