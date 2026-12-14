// THE VENDOR AND ACCESS REGISTER, THE RULES (LIVE-3746): every outside service Frequency depends on and
// who can get into it, pure and tested.
//
// The COO owns "tools, vendors" and nobody could say which services Frequency runs on, who pays for each,
// or who could sign in if one person were away. This file holds every rule of the register:
//
//   No secrets       The register says HOW people sign in ("SSO", "shared login in the password manager"),
//                    never the password, token or key itself. looksLikeSecret() refuses text that looks
//                    like one, so a pasted key is turned away before it is stored.
//   Who can get in   The people on the access list, plus the owner. Fewer than two is a risk to the
//                    business: if that one person is away, nobody can get in.
//   Left the Team    A person on an access list, or an owner, who has an account but is no longer on the
//                    Team (not a Site Admin, a Janitor or a Team member) still has access and should not.
//                    A name typed without an account cannot be checked, and the page says so.
//   Renewals         A renewal date in the next 30 days. A renewal date that has passed is flagged to be
//                    updated. The monthly billing day is shown but is not a renewal: every monthly service
//                    bills inside any 30 days.
//   Stale review     Never reviewed, or last reviewed more than 90 days ago.
//   Monthly cost     The sum over services that are active, on trial or being cancelled. A service with no
//                    cost entered is left out and counted, never added as $0.
//   The usual list   USUAL_VENDORS is the stack this codebase itself can be shown to use: each row names
//                    the file and the text that prove it, and a test reads those files. ALSO_COMMON is a
//                    short list a team like this usually has that the code cannot prove.
//
// Client-safe: no server imports. Days are YYYY-MM-DD in the home time zone.

import { z } from '@/lib/validation'
import { CATEGORY_KEYS } from './budget-core'
import { shiftDay } from './decisions-core'
import { isDay, isSafeLink } from './goals-core'

export const VENDORS_HREF = '/admin/vendors'

type CategoryKey = (typeof CATEGORY_KEYS)[number]

const STATUS_KEYS = ['active', 'trial', 'cancelling', 'cancelled'] as const
type VendorStatus = (typeof STATUS_KEYS)[number]
export const VENDOR_STATUSES: readonly { key: VendorStatus; label: string }[] = [
  { key: 'active', label: 'Active' },
  { key: 'trial', label: 'On trial' },
  { key: 'cancelling', label: 'Being cancelled' },
  { key: 'cancelled', label: 'Cancelled' },
]

const LEVEL_KEYS = ['owner', 'admin', 'member', 'billing'] as const
type AccessLevel = (typeof LEVEL_KEYS)[number]
export const ACCESS_LEVELS: readonly { key: AccessLevel; label: string }[] = [
  { key: 'owner', label: 'Owner' },
  { key: 'admin', label: 'Admin' },
  { key: 'member', label: 'Member' },
  { key: 'billing', label: 'Billing' },
]

/** How many people one service's access list can hold. */
export const MAX_ACCESS = 8
export const MAX_VENDOR_NAME = 80
export const MAX_PURPOSE = 280
export const MAX_LOGIN = 200
export const MAX_VENDOR_NOTES = 2000
export const RENEWAL_DAYS = 30
export const REVIEW_DAYS = 90

interface VendorAccess {
  /** The person's account, when they have one. Null for a name typed by hand. */
  profileId: string | null
  /** The typed name, for a person with no account. Empty when profileId is set. */
  name: string
  level: AccessLevel
}

export interface Vendor {
  id: string
  name: string
  purpose: string
  category: CategoryKey
  ownerId: string | null
  access: VendorAccess[]
  loginMethod: string
  monthlyCostCents: number | null
  billingDay: number | null
  renewsOn: string | null
  plan: string
  accountRef: string
  status: VendorStatus
  notes: string
  dashboardUrl: string
  lastReviewedOn: string | null
  archivedAt: string | null
}

type Row = Record<string, unknown>
const text = (v: unknown): string => (typeof v === 'string' ? v : '')
const dayOrNull = (v: unknown): string | null => (typeof v === 'string' && isDay(v.slice(0, 10)) ? v.slice(0, 10) : null)
const intOrNull = (v: unknown): number | null => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v))
const isCategory = (v: unknown): v is CategoryKey => typeof v === 'string' && (CATEGORY_KEYS as readonly string[]).includes(v)
const isStatus = (v: unknown): v is VendorStatus => typeof v === 'string' && (STATUS_KEYS as readonly string[]).includes(v)
const isLevel = (v: unknown): v is AccessLevel => typeof v === 'string' && (LEVEL_KEYS as readonly string[]).includes(v)

/** One stored row as the page reads it. A row this file cannot understand is dropped, not guessed. PURE. */
export function toVendor(r: Row): Vendor | null {
  if (typeof r.id !== 'string' || !text(r.name)) return null
  const access = (Array.isArray(r.access) ? r.access : [])
    .map((a): VendorAccess | null => {
      if (!a || typeof a !== 'object') return null
      const one = a as Row
      const profileId = typeof one.profileId === 'string' && one.profileId ? one.profileId : null
      const name = text(one.name)
      return profileId || name ? { profileId, name: profileId ? '' : name, level: isLevel(one.level) ? one.level : 'member' } : null
    })
    .filter((a): a is VendorAccess => a !== null)
  const url = text(r.dashboard_url)
  return {
    id: r.id,
    name: text(r.name),
    purpose: text(r.purpose),
    category: isCategory(r.category) ? r.category : 'tools',
    ownerId: typeof r.owner_profile_id === 'string' ? r.owner_profile_id : null,
    access,
    loginMethod: text(r.login_method),
    monthlyCostCents: intOrNull(r.monthly_cost_cents),
    billingDay: intOrNull(r.billing_day),
    renewsOn: dayOrNull(r.renews_on),
    plan: text(r.plan),
    accountRef: text(r.account_ref),
    status: isStatus(r.status) ? r.status : 'active',
    notes: text(r.notes),
    dashboardUrl: isSafeLink(url) ? url : '',
    lastReviewedOn: dayOrNull(r.last_reviewed_on),
    archivedAt: typeof r.archived_at === 'string' ? r.archived_at : null,
  }
}

// ── No secrets ──────────────────────────────────────────────────────────────────────────────────

const SECRET_SHAPES: readonly RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY/,
  /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{8,}/,
  /\bsk-[A-Za-z0-9_-]{16,}/,
  /\bwhsec_[A-Za-z0-9]{8,}/,
  /\bre_[A-Za-z0-9_]{16,}/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  /\b(?:password|passcode|pwd|secret|token|api[ _-]?key)\s*[:=]\s*\S+/i,
]

/** True when text looks like it holds a password, token or key: a known key shape, or "password: ...".
 *  "Shared login in the password manager" does not match. A guard, not a proof: the form also says it. PURE. */
export function looksLikeSecret(value: string): boolean {
  return SECRET_SHAPES.some((shape) => shape.test(value))
}

export const NO_SECRETS = 'That looks like a password, a token or a key. Never store one here. Say where it is kept instead, like "shared login in the password manager".'

// ── What the forms send ─────────────────────────────────────────────────────────────────────────

const plain = (max: number) => z.string().trim().max(max).refine((v) => !looksLikeSecret(v), NO_SECRETS)
const dayOrEmpty = z.union([z.string().trim().refine(isDay, 'Use a real date'), z.literal('')]).transform((v) => v || null)

/** Add a vendor (no id) or change one. */
export const vendorFormSchema = z.object({
  id: z.union([z.uuid(), z.null()]),
  name: z.string().trim().min(1, 'Give it a name').max(MAX_VENDOR_NAME).refine((v) => !looksLikeSecret(v), NO_SECRETS),
  purpose: plain(MAX_PURPOSE),
  category: z.enum(CATEGORY_KEYS),
  ownerId: z.union([z.uuid(), z.literal('')]).transform((v) => v || null),
  access: z
    .array(z.object({ profileId: z.union([z.uuid(), z.literal('')]), name: plain(80), level: z.enum(LEVEL_KEYS) }))
    .max(MAX_ACCESS)
    .transform((rows) => rows.filter((a) => a.profileId !== '' || a.name !== '').map((a) => ({ profileId: a.profileId || null, name: a.profileId ? '' : a.name, level: a.level }))),
  loginMethod: plain(MAX_LOGIN),
  monthlyCostCents: z.union([z.number().int().min(0).max(100_000_000), z.null()]),
  billingDay: z.union([z.number().int().min(1).max(31), z.null()]),
  renewsOn: dayOrEmpty,
  plan: plain(80),
  accountRef: plain(160),
  status: z.enum(STATUS_KEYS),
  notes: plain(MAX_VENDOR_NOTES),
  dashboardUrl: z.union([z.string().trim().max(500).refine(isSafeLink, 'The dashboard link must start with https://'), z.literal('')]),
  lastReviewedOn: dayOrEmpty,
})
export type VendorInput = z.infer<typeof vendorFormSchema>

/** The columns a saved form writes. PURE. */
export function vendorColumns(v: VendorInput): Row {
  return {
    name: v.name,
    purpose: v.purpose || null,
    category: v.category,
    owner_profile_id: v.ownerId,
    access: v.access,
    login_method: v.loginMethod || null,
    monthly_cost_cents: v.monthlyCostCents,
    billing_day: v.billingDay,
    renews_on: v.renewsOn,
    plan: v.plan || null,
    account_ref: v.accountRef || null,
    status: v.status,
    notes: v.notes || null,
    dashboard_url: v.dashboardUrl || null,
    last_reviewed_on: v.lastReviewedOn,
  }
}

// ── The usual list ──────────────────────────────────────────────────────────────────────────────

interface UsualVendor {
  name: string
  purpose: string
  category: CategoryKey
  /** The proof this codebase uses it: a file in the repo and a piece of text that file holds. */
  evidence: { file: string; text: string }
}

/** The stack this codebase can be shown to depend on. Every row is checked by vendors-core.test.ts. */
export const USUAL_VENDORS: readonly UsualVendor[] = [
  { name: 'Vercel', purpose: 'Hosts the site and runs every deploy.', category: 'hosting', evidence: { file: '.env.example', text: 'VERCEL_PROJECT_ID=' } },
  { name: 'Supabase', purpose: 'The database, sign-in and file storage.', category: 'database', evidence: { file: '.env.example', text: 'SUPABASE_SERVICE_ROLE_KEY=' } },
  { name: 'Stripe', purpose: 'Takes every payment and pays hosts out.', category: 'payments', evidence: { file: '.env.example', text: 'STRIPE_SECRET_KEY=' } },
  { name: 'Resend', purpose: 'Sends email for the site.', category: 'email', evidence: { file: '.env.example', text: 'RESEND_API_KEY=' } },
  { name: 'Google Workspace', purpose: 'Team inboxes, calendars and documents.', category: 'email', evidence: { file: '.env.example', text: 'GMAIL_SA_CLIENT_EMAIL=' } },
  { name: 'Google Ads', purpose: 'Paid ads. The site reads what they cost through Google Analytics.', category: 'ads', evidence: { file: 'lib/site-watch/google.ts', text: 'advertiserAdCost' } },
  { name: 'Google Analytics', purpose: 'Counts visits to the public site.', category: 'tools', evidence: { file: '.env.example', text: 'GA4_REPORTING_PROPERTY_ID=' } },
  { name: 'Search Console', purpose: 'Shows how the site appears in Google search.', category: 'tools', evidence: { file: 'lib/site-watch/google.ts', text: 'webmasters/v3/sites' } },
  { name: 'Google Cloud', purpose: 'Maps, Google sign-in and Wallet passes.', category: 'tools', evidence: { file: '.env.example', text: 'GOOGLE_MAPS_API_KEY=' } },
  { name: 'Anthropic', purpose: 'The AI behind Vera and every AI feature.', category: 'ai', evidence: { file: '.env.example', text: 'ANTHROPIC_API_KEY=' } },
  { name: 'GitHub', purpose: 'Holds the code and runs its checks.', category: 'tools', evidence: { file: '.env.example', text: 'GITHUB_TOKEN=' } },
  { name: 'Cloudflare', purpose: 'Stores the database backups.', category: 'hosting', evidence: { file: '.env.example', text: 'R2_BACKUP_BUCKET=' } },
  { name: 'Sentry', purpose: 'Reports errors on the live site.', category: 'tools', evidence: { file: '.env.example', text: 'SENTRY_DSN=' } },
  { name: 'Upstash', purpose: 'Fast storage for rate limits.', category: 'database', evidence: { file: '.env.example', text: 'KV_REST_API_URL=' } },
  { name: 'Twilio', purpose: 'Sends and receives text messages.', category: 'tools', evidence: { file: '.env.example', text: 'TWILIO_ACCOUNT_SID=' } },
  { name: 'Zoom', purpose: 'Online meetings and events.', category: 'tools', evidence: { file: '.env.example', text: 'ZOOM_CLIENT_ID=' } },
  { name: 'InstantCard', purpose: 'Prints member cards.', category: 'tools', evidence: { file: '.env.example', text: 'INSTANTCARD_ORG_ID=' } },
  { name: 'Recraft', purpose: 'Makes images for the site.', category: 'ai', evidence: { file: '.env.example', text: 'RECRAFT_API_KEY=' } },
]

/** Services a team like this usually has that this codebase cannot prove. Shown as a reminder, never pre-filled. */
export const ALSO_COMMON: readonly string[] = ['Notion', 'The domain registrar', 'A password manager', 'The bank account', 'Bookkeeping software', 'The Apple developer account']

const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The usual vendors that are not in the register yet (archived ones do not count as there). PURE. */
export function usualNotAdded(existing: readonly Pick<Vendor, 'name' | 'archivedAt'>[]): UsualVendor[] {
  const live = existing.filter((v) => !v.archivedAt)
  return USUAL_VENDORS.filter((u) => !live.some((v) => sameName(v.name, u.name)))
}

// ── The rules ───────────────────────────────────────────────────────────────────────────────────

/** The next day a monthly bill lands, on or after today. A billing day past the end of a short month
 *  lands on that month's last day. PURE. */
export function nextBillingDay(billingDay: number, today: string): string {
  const [year, month, dayOfMonth] = today.split('-').map(Number) as [number, number, number]
  const inMonth = (y: number, m: number): string => {
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
    return `${y}-${String(m).padStart(2, '0')}-${String(Math.min(billingDay, last)).padStart(2, '0')}`
  }
  const thisMonth = inMonth(year, month)
  if (Number(thisMonth.slice(8)) >= dayOfMonth) return thisMonth
  return month === 12 ? inMonth(year + 1, 1) : inMonth(year, month + 1)
}

/** Everyone who can get in: the access list plus the owner, each person once. PURE. */
export function peopleWithAccess(v: Pick<Vendor, 'access' | 'ownerId'>): { profileId: string | null; name: string; level: AccessLevel }[] {
  const out: { profileId: string | null; name: string; level: AccessLevel }[] = []
  const seen = new Set<string>()
  const add = (a: VendorAccess) => {
    const key = a.profileId ?? `name:${a.name.trim().toLowerCase()}`
    if (seen.has(key)) return
    seen.add(key)
    out.push(a)
  }
  v.access.forEach(add)
  if (v.ownerId) add({ profileId: v.ownerId, name: '', level: 'owner' })
  return out
}

export interface VendorRow extends Vendor {
  /** How many people can get in, the owner included. */
  accessCount: number
  /** Fewer than two people can get in. */
  singleAccess: boolean
  /** Days until the renewal date. Negative when it has passed. Null with no date. */
  renewsInDays: number | null
  renewsSoon: boolean
  renewalPassed: boolean
  /** Never reviewed, or not in the last 90 days. */
  staleReview: boolean
  /** Profile ids with access who are no longer on the Team. Empty when the Team is not known. */
  formerIds: string[]
  nextBillOn: string | null
}

interface VendorCounts {
  /** In use: active, on trial or being cancelled. */
  active: number
  renewals30d: number
  singleAccess: number
  staleReview: number
  /** Null when no service in use has a cost entered. */
  monthlyCostCents: number | null
}

interface VendorBoard extends VendorCounts {
  /** In the register and not archived, in use first, then by name. */
  rows: VendorRow[]
  archived: Vendor[]
  /** Services in use with no monthly cost entered, so the total leaves them out. */
  costMissing: number
  /** How many services have someone on them who left the Team. Null when the Team could not be read. */
  formerAccess: number | null
  /** True when some access is a typed name with no account, which cannot be checked against the Team. */
  uncheckedNames: boolean
}

const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)

/** Everything the page lists, from the stored vendors. `teamIds` is who is on the Team today, or null
 *  when that could not be read (then nobody is said to have left). PURE. */
export function buildVendors(vendors: readonly Vendor[], today: string, teamIds: ReadonlySet<string> | null): VendorBoard {
  const reviewFloor = shiftDay(today, -REVIEW_DAYS)
  const rows = vendors
    .filter((v) => !v.archivedAt)
    .map((v): VendorRow => {
      const inUse = v.status !== 'cancelled'
      const people = peopleWithAccess(v)
      const renewsInDays = v.renewsOn ? daysBetween(today, v.renewsOn) : null
      return {
        ...v,
        accessCount: people.length,
        singleAccess: inUse && people.length < 2,
        renewsInDays,
        renewsSoon: inUse && renewsInDays !== null && renewsInDays >= 0 && renewsInDays <= RENEWAL_DAYS,
        renewalPassed: inUse && renewsInDays !== null && renewsInDays < 0,
        staleReview: inUse && (v.lastReviewedOn === null || v.lastReviewedOn < reviewFloor),
        formerIds: teamIds ? people.map((p) => p.profileId).filter((id): id is string => !!id && !teamIds.has(id)) : [],
        nextBillOn: inUse && v.billingDay ? nextBillingDay(v.billingDay, today) : null,
      }
    })
    .sort((a, b) => Number(a.status === 'cancelled') - Number(b.status === 'cancelled') || a.name.localeCompare(b.name))
  const inUse = rows.filter((r) => r.status !== 'cancelled')
  const costed = inUse.filter((r) => r.monthlyCostCents !== null)
  return {
    active: inUse.length,
    renewals30d: rows.filter((r) => r.renewsSoon).length,
    singleAccess: rows.filter((r) => r.singleAccess).length,
    staleReview: rows.filter((r) => r.staleReview).length,
    monthlyCostCents: costed.length ? costed.reduce((sum, r) => sum + r.monthlyCostCents!, 0) : null,
    rows,
    archived: vendors.filter((v) => !!v.archivedAt).sort((a, b) => a.name.localeCompare(b.name)),
    costMissing: inUse.length - costed.length,
    formerAccess: teamIds ? rows.filter((r) => r.formerIds.length > 0).length : null,
    uncheckedNames: rows.some((r) => r.access.some((a) => !a.profileId)),
  }
}
