// FlowWeb site-health read (LIVE-3220). FlowWeb's daily site-improvement flow asks Frequency where people get
// stuck: the first-party growth snapshot for a short window and a longer baseline, the ordered /create-a-space
// builder steps, and the user-flow investigations the admin Growth page already shows. FlowWeb ranks them,
// diagnoses the top ones and proposes fixes as draft PRs that the owner approves.
//
// Counts, closed keys and code-authored sentences only. Campaign labels are operator-typed text and member
// data never leaves, the same rule growthAiEvidence keeps for the model. PURE (no Supabase / Next imports);
// the route reads the snapshots.
import { growthAiEvidence, type GrowthSnapshot } from '@/lib/analytics/growth'
import { buildUserFlow } from '@/lib/analytics/user-flow'

const DEFAULT_DAYS = 7
const BASELINE_DAYS = 28
const MAX_DAYS = 30

/** Reads the posted body. `days` is the short window; the baseline is always 28 days. Total. */
export function parseSiteHealthRequest(raw: unknown): { days: number; baselineDays: number } | { error: string } {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'the body must be an object' }
  const d = (raw as Record<string, unknown>).days
  if (d === undefined) return { days: DEFAULT_DAYS, baselineDays: BASELINE_DAYS }
  if (typeof d !== 'number' || !Number.isInteger(d) || d < 1 || d > MAX_DAYS) return { error: `days must be a whole number from 1 to ${MAX_DAYS}` }
  return { days: d, baselineDays: BASELINE_DAYS }
}

function windowOf(s: GrowthSnapshot) {
  const flow = buildUserFlow(s)
  return {
    window_days: s.windowDays,
    computed_at: s.computedAt,
    evidence: growthAiEvidence(s),
    rsvp: { eligible: s.rsvpEligible, attended: s.rsvpAttended },
    repeat: { eligible: s.repeatEligible, returned: s.repeatReturned },
    builder: s.builder.map((b) => ({ step: b.i, event: b.event_type, label: b.label, visits: b.visits, mature_visits: b.matureVisits })),
    stages: flow.stages.map((st) => ({ key: st.key, label: st.label, count: st.count, unit: st.unit, state: st.state })),
    investigations: flow.investigations.map((i) => ({ id: i.id, kind: i.kind, title: i.title, evidence: i.evidence, guidance: i.guidance, affected: i.affected })),
    recent_events: s.recentEvents.map((e) => ({ event: e.event_type, count: e.events })),
    limitations: flow.limitations,
  }
}

/** A support ticket as the route reads it. The subject and messages are member text and never leave here. */
export type SupportTicketRow = {
  ref: number
  type: string
  priority: string
  status: string
  page_url: string | null
  created_at: string
}

const TICKET_TYPES = ['bug', 'question', 'feedback', 'idea'] as const
const PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const
const MAX_RECENT = 20

/** The page a ticket was filed from, as a path with ids folded, so a member's own URL never leaves. */
function ticketRoute(pageUrl: string | null): string | null {
  if (!pageUrl) return null
  let path: string
  try {
    path = new URL(pageUrl, 'https://frequencylocal.com').pathname
  } catch {
    return null
  }
  const folded = path
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[id]')
    .split('/')
    .map((seg, i, all) => (TOKEN_PARENTS.has(all[i - 1] ?? '') || looksLikeToken(seg) ? '[token]' : seg))
    .join('/')
  return folded
    .replace(/\/\d+(?=\/|$)/g, '/[n]')
    .replace(/[^A-Za-z0-9/_.[\]-]/g, '')
    .slice(0, 120) || '/'
}

/**
 * Pages whose next segment is a bearer token or code (ticket and seat passes, claim, RSVP, join and invite
 * links, meet and hunt codes; the parent of every [token] and [code] route under app). A token in a
 * bug report's page would let anyone holding the support signal open that page, so it never leaves.
 */
const TOKEN_PARENTS = new Set([
  'ticket', 'seat', 'claim', 'invite', 'team-invite', 'join', 'rsvp', 'c', 'o', 'i', 'p', 'card', 'meet',
  'find-a-time', 'private', 'calendar',
])

/** A long segment that is not a plain hyphenated slug, such as a hex or base64url token. */
function looksLikeToken(seg: string): boolean {
  if (seg.length < 16 || seg.startsWith('[')) return false
  return !/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(seg) || /[0-9a-f]{16}/i.test(seg)
}

/**
 * LIVE-4988: the web department's support signal. Open tickets by type and the newest ones as closed keys,
 * the ticket number and the page path, so FlowWeb's Support lead can see where members report problems and
 * point the owner at ticket #ref in the admin console. Subjects, messages, screenshots and who filed it stay here.
 */
export function supportOf(rows: SupportTicketRow[], now: Date, days: number) {
  const open = rows.filter((r) => r.status === 'open' || r.status === 'in_progress' || r.status === 'waiting')
  const since = now.getTime() - days * 86_400_000
  const by_type = Object.fromEntries(TICKET_TYPES.map((t) => [t, open.filter((r) => r.type === t).length]))
  const routes = new Map<string, number>()
  for (const r of open) {
    if (r.type !== 'bug') continue
    const route = ticketRoute(r.page_url)
    if (route) routes.set(route, (routes.get(route) ?? 0) + 1)
  }
  return {
    window_days: days,
    open: open.length,
    open_by_type: by_type,
    new_in_window: rows.filter((r) => Date.parse(r.created_at) >= since).length,
    bug_routes: [...routes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([route, open_bugs]) => ({ route, open_bugs })),
    recent: open
      .slice()
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, MAX_RECENT)
      .map((r) => ({
        ref: r.ref,
        type: (TICKET_TYPES as readonly string[]).includes(r.type) ? r.type : 'other',
        priority: (PRIORITIES as readonly string[]).includes(r.priority) ? r.priority : 'normal',
        status: r.status,
        route: ticketRoute(r.page_url),
        created_at: r.created_at,
      })),
  }
}

/** The answer FlowWeb stores. `current` is the short window, `baseline` the 28-day one it is compared with. */
export function siteHealthOf(
  current: GrowthSnapshot,
  baseline: GrowthSnapshot,
  now: Date,
  support?: ReturnType<typeof supportOf> | null,
) {
  return {
    as_of: now.toISOString(),
    current: windowOf(current),
    baseline: windowOf(baseline),
    ...(support === undefined ? {} : { support }),
  }
}
