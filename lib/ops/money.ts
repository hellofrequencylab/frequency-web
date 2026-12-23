// THE MONEY VIEW, THE READS (LIVE-3740): what Frequency itself earns, who pays it, and who stopped.
//
// WHERE EACH NUMBER COMES FROM, and who wins when two records disagree:
//
//   Founding Years, cash and checks   OUR DATABASE, always. founding_members.meta.founding_year is written by
//                                     the checkout that took the money (or by hand for cash), and
//                                     space_billing_agreements is the only record a cash deal has. Stripe never
//                                     saw the cash, and files a card Founding Year as a "trialing" subscription
//                                     worth $0 until February 2028, so Stripe's own MRR is wrong for these.
//   Subscriptions and their amounts   STRIPE, when it answers. It is the biller: it knows the price, the
//                                     quantity and the live status. Our tables (space_subscription_items,
//                                     profiles.membership_payment_status) are a webhook mirror that keeps no
//                                     amounts and can lag a lost delivery. When Stripe cannot be reached the
//                                     mirror is used for WHO pays and the amount is reported as not known,
//                                     never guessed from a price list.
//   Plan payments by month            STRIPE paid invoices, when it answers: the only record of a renewal. With
//                                     Stripe down, the first checkout each plan made (our commerce.purchase
//                                     row and the Founding Year record) stands in, and the page says renewals
//                                     are missing.
//   Tickets, orders, donations, tips  OUR DATABASE. Each row carries the sale and the fee Frequency kept.
//   and domains                       Only the fee is our revenue; the sale is the Space's.
//   Who stopped paying                OUR DATABASE (the webhook writes the cancellation where the plan lives).
//   Failed payments and disputes      stripe_webhook_events, the same rows Site Watch counts.
//
// Read-only, staff-only (the page gates before calling), server-only. FAIL-SOFT per source: an unreadable
// table is named in `unreadable` and its numbers are left out, never shown as a made-up zero. Nothing here
// moves money or writes a row.

import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { stripe } from '@/lib/billing/stripe'
import { FOUNDING_YEAR, FOUNDING_YEAR_METADATA_KEY } from '@/lib/billing/founding-year'
import { FOUNDING_MONTH, FOUNDING_MONTH_METADATA_VALUE } from '@/lib/billing/founding-month'
import { isRecognitionRevoked } from '@/lib/founding/lifecycle'
import { isBilledCrew } from '@/lib/pricing/billed-crew'
import { BOC_PRODUCT_ID } from '@/lib/courses/boc-offer'
import { perRequest, requestNow } from './request-now'
import {
  MRR_TARGET_CENTS,
  agreementPaymentDates,
  dedupePayers,
  foundingYearMonthlyCents,
  invoiceEntry,
  lastMonthKeys,
  monthKey,
  revenueByMonth,
  subscriptionMonthlyCents,
  subscriptionOwner,
  summarizeChurn,
  summarizeMrr,
  totalMonths,
  windowStartIso,
  type ChurnEvent,
  type ChurnSummary,
  type MoneyEntry,
  type MoneyRefund,
  type MonthRow,
  type MrrSummary,
  type PayerLine,
} from './money-core'

export const MONEY_HREF = '/admin/money'

/** Products Frequency sells itself, on a Space's shelf. Their whole price is Frequency's revenue, not a
 *  Space's sale: today that is The Business of Community (lib/courses/boc-offer.ts). */
const HOUSE_PRODUCT_IDS: ReadonlySet<string> = new Set([BOC_PRODUCT_ID].filter((id): id is string => !!id))

/** The item keys that are a Space's plan itself (an add-on ending is not the Space leaving). */
const BASE_ITEM_KEYS: ReadonlySet<string> = new Set(['base', 'business', 'collective', 'nonprofit_collective', 'network', 'independent', 'organization'])

const PLAN_WORDS: Record<string, string> = {
  base: 'Business',
  business: 'Business',
  nonprofit: 'Non Profit',
  collective: 'Collective',
  nonprofit_collective: 'Non Profit Collective',
  network: 'Network',
  independent: 'Independent',
  organization: 'Organization',
  crew: 'Crew',
}
const planWords = (raw: unknown): string => PLAN_WORDS[String(raw ?? '')] ?? 'A plan'

const FAILED_PAYMENT_TYPES = ['invoice.payment_failed', 'payment_intent.payment_failed', 'charge.failed', 'checkout.session.async_payment_failed']
const DISPUTE_TYPE = 'charge.dispute.created'
/** The commerce.purchase kinds that are someone paying Frequency for a plan. */
const PLAN_PURCHASE_KINDS: ReadonlySet<string> = new Set(['space_plan', 'member_subscription', 'membership', 'founders'])

const DAY_MS = 86_400_000

type Row = Record<string, unknown>
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null)
const rec = (v: unknown): Row => (v && typeof v === 'object' ? (v as Row) : {})

// ── What the page and the dashboard card receive ────────────────────────────────────────────────

/** The few numbers a dashboard card or the goals page needs. When `available` is false nothing could be
 *  read and every number is 0: show "not available", never the zero. */
export interface MoneySummary {
  mrrCents: number
  mrrTargetCents: number
  payingCount: number
  netThisMonthCents: number
  netLastMonthCents: number
  churned30d: number
  available: boolean
  /** True when some source did not answer, so a number above may be short. `missing` says which. */
  partial: boolean
  missing: string[]
  href: typeof MONEY_HREF
}

export interface CashReceipt {
  id: string
  name: string
  href: string | null
  at: string
  cents: number
  what: string
}

interface SpaceSalesRow {
  label: string
  count: number
  volumeCents: number
  feeCents: number
}

interface StripeCheck {
  /** Card payments Stripe took in the window, and what our own records add up to. */
  stripeCents: number
  recordedCents: number
  /** Months where the two differ, newest first. */
  months: { key: string; stripeCents: number; recordedCents: number }[]
}

interface MoneyView {
  generatedAt: string
  summary: MoneySummary
  mrr: MrrSummary
  payers: PayerLine[]
  months: MonthRow[]
  totals: ReturnType<typeof totalMonths>
  cashReceipts: CashReceipt[]
  spaceSales: SpaceSalesRow[]
  churn: ChurnSummary
  trouble: { failed30: number; failed90: number; disputes30: number; disputes90: number } | null
  /** Spaces on a paid plan at no charge by arrangement. */
  compedCount: number | null
  stripe: { state: 'ok' | 'off' | 'unreachable'; check: StripeCheck | null }
  unreadable: string[]
  missing: string[]
}

// ── Stripe, read once and kept for a few minutes ────────────────────────────────────────────────

interface StripeRead {
  subscriptions: Row[]
  invoices: Row[]
  refunds: Row[]
  charges: Row[]
}

const STRIPE_TTL_MS = 5 * 60_000
const STRIPE_TIMEOUT_MS = 9_000
const STRIPE_MAX_PAGES = 15
let stripeMemo: { at: number; since: number; value: StripeRead } | null = null

type Lister = { list(params: Row, opts?: Row): Promise<{ data?: Row[]; has_more?: boolean }> }

async function listAll(resource: Lister, params: Row): Promise<Row[]> {
  const out: Row[] = []
  let after: string | undefined
  for (let page = 0; page < STRIPE_MAX_PAGES; page++) {
    const res = await resource.list({ ...params, limit: 100, ...(after ? { starting_after: after } : {}) }, { timeout: STRIPE_TIMEOUT_MS })
    const data = Array.isArray(res?.data) ? res.data : []
    out.push(...data)
    after = str(data[data.length - 1]?.id) ?? undefined
    if (!res?.has_more || !after) break
  }
  return out
}

/** Every Stripe read the page needs, or null when Stripe did not answer in time. Kept in memory for five
 *  minutes so a reload does not ask again; a failure is never kept. */
async function readStripe(sinceMs: number): Promise<StripeRead | null> {
  if (!stripe) return null
  const sinceSec = Math.floor(sinceMs / 1000)
  if (stripeMemo && Date.now() - stripeMemo.at < STRIPE_TTL_MS && stripeMemo.since === sinceSec) return stripeMemo.value
  const sdk = stripe as unknown as { subscriptions: Lister; invoices: Lister; refunds: Lister; charges: Lister }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const created = { gte: sinceSec }
    const work = Promise.all([
      listAll(sdk.subscriptions, { status: 'all' }),
      listAll(sdk.invoices, { status: 'paid', created }),
      listAll(sdk.refunds, { created }),
      listAll(sdk.charges, { created }),
    ])
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Stripe did not answer in time')), STRIPE_TIMEOUT_MS * 2)
    })
    const [subscriptions, invoices, refunds, charges] = await Promise.race([work, timeout])
    const value: StripeRead = { subscriptions, invoices, refunds, charges }
    stripeMemo = { at: Date.now(), since: sinceSec, value }
    return value
  } catch (err) {
    console.error('[money] Stripe unreadable; the page falls back to our own records:', err instanceof Error ? err.message : err)
    return null
  } finally {
    if (timer) clearTimeout(timer)
  }
}

// ── The view ────────────────────────────────────────────────────────────────────────────────────

async function readMoney(now: Date): Promise<MoneyView> {
  const db: SupabaseClient = createAdminClient()
  const since = windowStartIso(now)
  const sinceMs = Date.parse(since)
  const ninetyAgo = new Date(now.getTime() - 90 * DAY_MS).toISOString()
  const unreadable: string[] = []
  const missing: string[] = []

  async function read(name: string, run: () => PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[] | null> {
    try {
      const { data, error } = await run()
      if (error) {
        unreadable.push(name)
        return null
      }
      return (data as Row[] | null) ?? []
    } catch {
      unreadable.push(name)
      return null
    }
  }
  const inWindow = (col: string) => `${col}.gte.${since},refunded_at.gte.${since}`

  const [spaces, founders, agreements, items, crew, tickets, orders, donations, tips, domains, hooks, purchases, stripeRead] = await Promise.all([
    read('Spaces', () => db.from('spaces').select('id, name, slug, plan, is_comped').limit(5000)),
    read('Founder records', () => db.from('founding_members').select('id, space_id, status, charged_at, meta, updated_at').limit(5000)),
    read('Hand-recorded agreements', () => db.from('space_billing_agreements').select('id, space_id, plan, interval, amount_cents, method, started_at, paid_through, status, updated_at').limit(5000)),
    read('Space subscriptions', () => db.from('space_subscription_items').select('space_id, item_key, status, trial_ends_at, updated_at').limit(10000)),
    read('Crew memberships', () =>
      db.from('profiles').select('id, display_name, handle, membership_tier, membership_payment_status, last_stripe_event_at, household_bundle_id, stripe_customer_id')
        .or('membership_payment_status.not.is.null,last_stripe_event_at.not.is.null,household_bundle_id.not.is.null').limit(10000)),
    read('Tickets', () => db.from('event_tickets').select('id, amount_cents, platform_fee_cents, succeeded_at, refunded_at, disputed_at, stripe_payment_intent_id').not('succeeded_at', 'is', null).or(inWindow('succeeded_at')).limit(10000)),
    read('Orders', () => db.from('commerce_orders').select('id, amount_cents, platform_fee_cents, paid_at, refunded_at, funds_flow, metadata, stripe_payment_intent_id, commerce_order_items(product_id)').not('paid_at', 'is', null).or(inWindow('paid_at')).limit(10000)),
    read('Donations', () => db.from('space_donations').select('id, amount_cents, platform_fee_cents, succeeded_at, refunded_at, disputed_at, stripe_payment_intent_id').not('succeeded_at', 'is', null).or(inWindow('succeeded_at')).limit(10000)),
    read('Tips', () => db.from('tips').select('id, amount_cents, platform_fee_cents, succeeded_at, refunded_at, stripe_payment_intent_id').not('succeeded_at', 'is', null).or(inWindow('succeeded_at')).limit(10000)),
    read('Domains', () => db.from('space_domain_purchases').select('id, space_id, domain, price_cents, paid_at, refunded_at, stripe_payment_intent_id').not('paid_at', 'is', null).or(inWindow('paid_at')).limit(5000)),
    read('Payment events', () => db.from('stripe_webhook_events').select('type, received_at').gte('received_at', ninetyAgo).in('type', [...FAILED_PAYMENT_TYPES, DISPUTE_TYPE]).limit(5000)),
    read('Checkout records', () => db.from('engagement_events').select('id, context, created_at').eq('event_type', 'commerce.purchase').gte('created_at', since).limit(10000)),
    readStripe(sinceMs),
  ])

  const stripeState: MoneyView['stripe']['state'] = !stripe ? 'off' : stripeRead ? 'ok' : 'unreachable'

  // Product kinds, so an order reads as a course, a booking or a Market order.
  const productIds = new Set<string>()
  for (const o of orders ?? []) for (const line of (Array.isArray(o.commerce_order_items) ? o.commerce_order_items : []) as Row[]) if (str(line.product_id)) productIds.add(String(line.product_id))
  const products = productIds.size
    ? await read('Products', () => db.from('commerce_products').select('id, product_kind').in('id', [...productIds]))
    : []
  const productKind = new Map((products ?? []).map((p) => [String(p.id), str(p.product_kind) ?? '']))

  const spaceById = new Map((spaces ?? []).map((s) => [String(s.id), s]))
  const spaceName = (id: string | null) => str(spaceById.get(id ?? '')?.name) ?? 'A Space'
  const spaceHref = (id: string | null) => (str(spaceById.get(id ?? '')?.slug) ? `/spaces/${spaceById.get(id ?? '')!.slug}` : null)
  const memberById = new Map((crew ?? []).map((p) => [String(p.id), p]))
  const memberByCustomer = new Map((crew ?? []).filter((p) => str(p.stripe_customer_id)).map((p) => [String(p.stripe_customer_id), p]))
  const memberName = (p: Row | undefined) => str(p?.display_name) ?? 'A member'
  const memberHref = (p: Row | undefined) => (str(p?.handle) ? `/people/${p!.handle}` : null)

  // ── Who pays ──
  const lines: PayerLine[] = []
  const founderBySpace = new Map<string, Row>()
  for (const f of founders ?? []) if (str(f.space_id)) founderBySpace.set(String(f.space_id), f)

  // A paid Founding Year: cash up front for one year, counted at one twelfth.
  for (const f of founders ?? []) {
    const meta = rec(f.meta)
    const fy = rec(meta.founding_year)
    const paid = num(fy.paid_cents)
    const spaceId = str(f.space_id)
    if (!spaceId || f.status !== 'active' || !paid || paid <= 0 || fy.billing === 'monthly' || isRecognitionRevoked(meta)) continue
    const ends = Date.parse(str(fy.year_ends) ?? FOUNDING_YEAR.yearEndsAt)
    if (Number.isFinite(ends) && now.getTime() >= ends) continue // the year is over: the renewal subscription carries it now
    lines.push({
      key: `space:${spaceId}`, name: spaceName(spaceId), href: spaceHref(spaceId), plan: planWords(fy.plan), basis: 'founding_year', state: 'paying',
      monthlyCents: foundingYearMonthlyCents(paid), upFrontCents: paid, method: fy.method === 'cash' ? 'cash' : 'card',
    })
  }

  // Hand-recorded agreements that are paid up today.
  const today = now.toISOString().slice(0, 10)
  for (const a of agreements ?? []) {
    const amount = num(a.amount_cents)
    const spaceId = str(a.space_id)
    if (!spaceId || a.status !== 'active' || !amount || amount <= 0 || String(a.paid_through ?? '') < today) continue
    lines.push({
      key: `space:${spaceId}`, name: spaceName(spaceId), href: spaceHref(spaceId), plan: planWords(a.plan), basis: 'agreement', state: 'paying',
      monthlyCents: a.interval === 'year' ? Math.round(amount / 12) : amount, method: 'cash',
    })
  }

  if (stripeRead) {
    for (const sub of stripeRead.subscriptions) {
      const status = str(sub.status)
      // `unpaid` is a plan Stripe gave up collecting: it has ended, so it is not income (ADR-2038).
      if (status !== 'active' && status !== 'trialing' && status !== 'past_due') continue
      const owner = subscriptionOwner(sub)
      if (owner === 'space_membership') continue // a member paying a Space: the Space's money
      const meta = rec(sub.metadata)
      const founding = str(meta[FOUNDING_YEAR_METADATA_KEY])
      const monthly = subscriptionMonthlyCents(sub)
      const trialEnd = num(sub.trial_end)
      const startsAt = trialEnd ? new Date(trialEnd * 1000).toISOString() : null
      // A Founding Year's subscription is "trialing" until the paid year ends. The year itself is the
      // Founder record above, so the subscription adds nothing until it renews.
      if (status === 'trialing' && founding === FOUNDING_YEAR.metadataValue) continue
      const state: PayerLine['state'] =
        status === 'trialing' ? (founding === FOUNDING_MONTH_METADATA_VALUE ? 'founding_month' : 'trial') : status === 'active' ? 'paying' : 'past_due'
      if (owner === 'space_plan') {
        const spaceId = str(meta.space_id)
        if (!spaceId) continue
        lines.push({
          key: `space:${spaceId}`, name: spaceName(spaceId), href: spaceHref(spaceId), plan: planWords(meta.plan), basis: 'subscription', state,
          monthlyCents: monthly ?? (state === 'founding_month' ? FOUNDING_MONTH.monthlyRateCents : null), method: 'card', startsAt,
        })
      } else {
        const customer = typeof sub.customer === 'string' ? sub.customer : str(rec(sub.customer).id)
        const profile = memberById.get(str(meta.profile_id) ?? '') ?? memberByCustomer.get(customer ?? '')
        const id = str(profile?.id) ?? str(meta.profile_id) ?? customer ?? str(sub.id) ?? 'unknown'
        lines.push({ key: `member:${id}`, name: memberName(profile), href: memberHref(profile), plan: 'Crew', basis: 'subscription', state, monthlyCents: monthly, method: 'card', startsAt })
      }
    }
  } else {
    // Stripe is off or did not answer: our mirror says WHO, and the amount is not known.
    const bySpace = new Map<string, Row>()
    for (const item of items ?? []) {
      const spaceId = str(item.space_id)
      if (!spaceId || !BASE_ITEM_KEYS.has(String(item.item_key)) || !['active', 'trialing', 'past_due'].includes(String(item.status))) continue
      bySpace.set(spaceId, item)
    }
    for (const [spaceId, item] of bySpace) {
      const meta = rec(founderBySpace.get(spaceId)?.meta)
      const claim = rec(meta.founding_month)
      const monthlyFounder = item.status === 'trialing' && str(claim.claimed_at) && !str(claim.released_at) && !meta.founding_year
      const state: PayerLine['state'] = item.status === 'trialing' ? (monthlyFounder ? 'founding_month' : 'trial') : item.status === 'active' ? 'paying' : 'past_due'
      lines.push({
        key: `space:${spaceId}`, name: spaceName(spaceId), href: spaceHref(spaceId), plan: planWords(item.item_key), basis: 'subscription', state,
        monthlyCents: monthlyFounder ? FOUNDING_MONTH.monthlyRateCents : null, method: 'card',
        startsAt: monthlyFounder ? FOUNDING_MONTH.firstChargeAt : str(item.trial_ends_at),
      })
    }
    for (const p of crew ?? []) {
      if (!isBilledCrew(p as never)) continue
      lines.push({
        key: `member:${p.id}`, name: memberName(p), href: memberHref(p), plan: 'Crew', basis: 'subscription',
        state: p.membership_payment_status === 'past_due' ? 'past_due' : 'paying', monthlyCents: null, method: 'card',
      })
    }
  }

  const payers = dedupePayers(lines).sort((a, b) => (b.monthlyCents ?? 0) - (a.monthlyCents ?? 0) || a.name.localeCompare(b.name))
  const mrr = summarizeMrr(payers)
  if (mrr.unknownAmounts > 0) missing.push(`what ${mrr.unknownAmounts} paying ${mrr.unknownAmounts === 1 ? 'subscription bills' : 'subscriptions bill'} (only Stripe holds the amount), so MRR is short by that much`)

  // ── Revenue ──
  const entries: MoneyEntry[] = []
  const extraRefunds: MoneyRefund[] = []
  const cashReceipts: CashReceipt[] = []
  // What Stripe should have charged by card, by month, from our own records (the check against Stripe).
  const recordedCard = new Map<string, number>()
  const addCard = (at: unknown, cents: number | null) => {
    const key = str(at) ? monthKey(String(at)) : null
    if (key && cents && cents > 0) recordedCard.set(key, (recordedCard.get(key) ?? 0) + cents)
  }

  // Cash: Founding Years paid by hand, then any other hand-recorded agreement payment.
  const cashBySpace = new Map<string, { at: number; cents: number }[]>()
  const pushCash = (id: string, spaceId: string, at: string, cents: number, what: string) => {
    if (Date.parse(at) < sinceMs) return
    entries.push({ id, at, kind: 'plans', cents, method: 'cash', label: what })
    cashReceipts.push({ id, name: spaceName(spaceId), href: spaceHref(spaceId), at, cents, what })
    cashBySpace.set(spaceId, [...(cashBySpace.get(spaceId) ?? []), { at: Date.parse(at), cents }])
  }
  const cardFoundingYears: { sessionId: string | null; at: string; cents: number }[] = []
  for (const f of founders ?? []) {
    const meta = rec(f.meta)
    const fy = rec(meta.founding_year)
    const spaceId = str(f.space_id)
    if (!spaceId) continue
    const paid = num(fy.paid_cents)
    if (paid && paid > 0 && str(fy.paid_at)) {
      if (fy.method === 'cash') pushCash(`founder:${f.id}`, spaceId, String(fy.paid_at), paid, 'Founding Year, paid by hand')
      else if (fy.billing !== 'monthly') cardFoundingYears.push({ sessionId: str(fy.session_id), at: String(fy.paid_at), cents: paid })
      continue
    }
    // An older hand entry, written before the Founding Year record existed: the same facts one level up.
    const legacy = num(meta.paid_cents)
    if (meta.method === 'cash' && legacy && legacy > 0 && str(f.charged_at)) pushCash(`founder:${f.id}`, spaceId, String(f.charged_at), legacy, 'Paid by hand (older record)')
  }
  for (const a of agreements ?? []) {
    const amount = num(a.amount_cents)
    const spaceId = str(a.space_id)
    if (!spaceId || !amount || amount <= 0 || !str(a.started_at) || !str(a.paid_through)) continue
    for (const at of agreementPaymentDates(String(a.started_at), String(a.paid_through), String(a.interval))) {
      // The same cash is often on the Founder record too: one payment, counted once.
      const twin = (cashBySpace.get(spaceId) ?? []).some((c) => c.cents === amount && Math.abs(c.at - Date.parse(at)) <= 45 * DAY_MS)
      if (!twin) pushCash(`agreement:${a.id}:${at.slice(0, 10)}`, spaceId, at, amount, `${planWords(a.plan)} agreement, paid by ${str(a.method) ?? 'hand'}`)
    }
  }

  // Plans by card.
  if (stripeRead) {
    for (const inv of stripeRead.invoices) {
      const entry = invoiceEntry(inv)
      if (entry) entries.push(entry)
      const paid = num(inv.amount_paid)
      const paidAt = num(rec(inv.status_transitions).paid_at) ?? num(inv.created)
      if (paid && paidAt) addCard(new Date(paidAt * 1000).toISOString(), paid)
    }
  } else {
    const seen = new Set<string>()
    for (const p of purchases ?? []) {
      const ctx = rec(p.context)
      const value = num(ctx.value)
      if (!PLAN_PURCHASE_KINDS.has(String(ctx.kind)) || !value || value <= 0) continue
      if (str(ctx.transaction_id)) seen.add(String(ctx.transaction_id))
      entries.push({ id: `purchase:${p.id}`, at: String(p.created_at), kind: 'plans', cents: Math.round(value * 100), method: 'card', label: 'Plan checkout' })
    }
    for (const fy of cardFoundingYears) {
      if (fy.sessionId && seen.has(fy.sessionId)) continue
      if (Date.parse(fy.at) >= sinceMs) entries.push({ id: `founding-year:${fy.sessionId ?? fy.at}`, at: fy.at, kind: 'plans', cents: fy.cents, method: 'card', label: 'Founding Year' })
    }
    if (stripeState === 'unreachable') missing.push('plan renewals and plan refunds (only Stripe records them, and Stripe did not answer)')
    else missing.push('plan renewals and plan refunds (only Stripe records them, and Stripe is not connected here)')
  }

  // A Space's sales: only the fee is ours. A house product (our own course) is ours whole.
  const sales = new Map<string, SpaceSalesRow>()
  const addSale = (label: string, amount: number | null, fee: number | null, refunded: boolean) => {
    if (refunded || !amount || amount <= 0) return
    const row = sales.get(label) ?? { label, count: 0, volumeCents: 0, feeCents: 0 }
    row.count += 1
    row.volumeCents += amount
    row.feeCents += Math.max(0, fee ?? 0)
    sales.set(label, row)
  }
  const spaceSale = (id: string, label: string, r: Row, atCol: string) => {
    const amount = num(r.amount_cents)
    const fee = num(r.platform_fee_cents)
    const at = str(r[atCol])
    if (!at) return
    addCard(at, amount)
    // A bank holding the money in a chargeback has taken it back, until the sale wins.
    const goneAt = str(r.refunded_at) ?? str(r.disputed_at)
    if (Date.parse(at) >= sinceMs) addSale(label, amount, fee, !!goneAt)
    if (fee && fee > 0) entries.push({ id, at, kind: 'fees', cents: fee, method: 'card', refundedAt: goneAt, label: `Fee on ${label.toLowerCase()}` })
  }
  for (const t of tickets ?? []) spaceSale(`ticket:${t.id}`, 'Tickets', t, 'succeeded_at')
  for (const d of donations ?? []) spaceSale(`donation:${d.id}`, 'Donations', d, 'succeeded_at')
  for (const t of tips ?? []) spaceSale(`tip:${t.id}`, 'Tips', t, 'succeeded_at')
  for (const o of orders ?? []) {
    // A co-hosted ticket's split ledger is an order row too (lib/billing/tickets.ts). The ticket row
    // already carries that sale and its fee, so the ledger row is skipped.
    if (o.funds_flow === 'separate' && rec(o.metadata).split) continue
    const ids = ((Array.isArray(o.commerce_order_items) ? o.commerce_order_items : []) as Row[]).map((l) => str(l.product_id)).filter((x): x is string => !!x)
    const kinds = ids.map((id) => productKind.get(id) ?? '')
    if (ids.some((id) => HOUSE_PRODUCT_IDS.has(id))) {
      const amount = num(o.amount_cents)
      addCard(o.paid_at, amount)
      if (amount && amount > 0) entries.push({ id: `order:${o.id}`, at: String(o.paid_at), kind: 'courses', cents: amount, method: 'card', refundedAt: str(o.refunded_at), label: 'Course' })
      continue
    }
    const label = kinds.includes('journey') ? 'Courses' : kinds.some((k) => k === 'booking' || k === 'service') ? 'Bookings' : kinds.includes('ticket') ? 'Tickets' : 'Market orders'
    spaceSale(`order:${o.id}`, label, o, 'paid_at')
  }
  for (const d of domains ?? []) {
    const price = num(d.price_cents)
    addCard(d.paid_at, price)
    if (price && price > 0) entries.push({ id: `domain:${d.id}`, at: String(d.paid_at), kind: 'domains', cents: price, method: 'card', refundedAt: str(d.refunded_at), label: str(d.domain) ?? 'Domain' })
  }

  // Refunds only Stripe knows: a refund on a plan payment. A refund of a sale above already rode its row.
  let check: StripeCheck | null = null
  if (stripeRead) {
    const planCharges = new Set<string>()
    const saleIntents = new Set<string>()
    for (const list of [tickets, orders, donations, tips, domains]) for (const r of list ?? []) if (str(r.stripe_payment_intent_id)) saleIntents.add(String(r.stripe_payment_intent_id))
    const stripeByMonth = new Map<string, number>()
    for (const c of stripeRead.charges) {
      if (c.status !== 'succeeded' || c.paid === false) continue
      const cents = num(c.amount_captured) ?? num(c.amount)
      const created = num(c.created)
      if (!cents || !created) continue
      const key = monthKey(created * 1000)
      if (key) stripeByMonth.set(key, (stripeByMonth.get(key) ?? 0) + cents)
      // A charge with no transfer and no fee line, behind no sale row of ours, is money Frequency kept
      // whole: a plan, or a payment link.
      const intent = typeof c.payment_intent === 'string' ? c.payment_intent : str(rec(c.payment_intent).id)
      if (!c.transfer_data && !c.application_fee_amount && !(intent && saleIntents.has(intent)) && str(c.id)) planCharges.add(String(c.id))
    }
    for (const r of stripeRead.refunds) {
      const cents = num(r.amount)
      const created = num(r.created)
      const charge = typeof r.charge === 'string' ? r.charge : str(rec(r.charge).id)
      if (r.status === 'succeeded' && cents && created && charge && planCharges.has(charge)) extraRefunds.push({ at: new Date(created * 1000).toISOString(), cents })
    }
    const keys = lastMonthKeys(now)
    const months = keys
      .map((key) => ({ key, stripeCents: stripeByMonth.get(key) ?? 0, recordedCents: recordedCard.get(key) ?? 0 }))
      .filter((m) => m.stripeCents !== m.recordedCents)
      .reverse()
    check = {
      stripeCents: keys.reduce((sum, k) => sum + (stripeByMonth.get(k) ?? 0), 0),
      recordedCents: keys.reduce((sum, k) => sum + (recordedCard.get(k) ?? 0), 0),
      months,
    }
  }

  const months = revenueByMonth(entries, extraRefunds, now)
  const totals = totalMonths(months)

  // ── Who stopped ──
  const stopped: ChurnEvent[] = []
  for (const f of founders ?? []) {
    const meta = rec(f.meta)
    const spaceId = str(f.space_id)
    const everPaid = !!str(f.charged_at) && ((num(meta.paid_cents) ?? 0) > 0 || (num(rec(meta.founding_year).paid_cents) ?? 0) > 0)
    if (!spaceId || f.status !== 'lapsed' || !everPaid) continue
    const recog = rec(meta.recognition)
    const at = str(rec(meta.lapsed).at) ?? str(recog.kept_on_lapse_at) ?? str(recog.revoked_at) ?? str(f.updated_at)
    if (at) stopped.push({ key: `space:${spaceId}`, name: spaceName(spaceId), href: spaceHref(spaceId), plan: planWords(rec(meta.founding_year).plan ?? 'business'), at: new Date(at).toISOString(), reason: 'lapsed' })
  }
  for (const item of items ?? []) {
    const spaceId = str(item.space_id)
    if (!spaceId || item.status !== 'canceled' || !BASE_ITEM_KEYS.has(String(item.item_key)) || !str(item.updated_at)) continue
    // A Founding Business monthly seat given back before its first charge never paid, so it is not churn.
    const claim = rec(rec(founderBySpace.get(spaceId)?.meta).founding_month)
    if (str(claim.released_at)) continue
    stopped.push({ key: `space:${spaceId}`, name: spaceName(spaceId), href: spaceHref(spaceId), plan: planWords(item.item_key), at: String(item.updated_at), reason: 'cancelled' })
  }
  for (const a of agreements ?? []) {
    const spaceId = str(a.space_id)
    const amount = num(a.amount_cents)
    if (!spaceId || !amount || amount <= 0) continue
    const base = { key: `space:${spaceId}`, name: spaceName(spaceId), href: spaceHref(spaceId), plan: planWords(a.plan) }
    if (a.status === 'canceled' && str(a.updated_at)) stopped.push({ ...base, at: String(a.updated_at), reason: 'cancelled' })
    else if (a.status === 'active' && str(a.paid_through) && String(a.paid_through) < today) stopped.push({ ...base, at: `${a.paid_through}T12:00:00.000Z`, reason: 'overdue' })
  }
  for (const p of crew ?? []) {
    if (p.membership_payment_status !== 'canceled' || !str(p.last_stripe_event_at)) continue
    stopped.push({ key: `member:${p.id}`, name: memberName(p), href: memberHref(p), plan: 'Crew', at: String(p.last_stripe_event_at), reason: 'cancelled' })
  }
  const payingKeys = new Set(payers.filter((l) => l.state === 'paying' || l.state === 'past_due').map((l) => l.key))
  const churn = summarizeChurn(stopped, payingKeys, now)

  const thirtyAgo = now.getTime() - 30 * DAY_MS
  const trouble = hooks
    ? {
        failed30: hooks.filter((h) => FAILED_PAYMENT_TYPES.includes(String(h.type)) && Date.parse(String(h.received_at)) >= thirtyAgo).length,
        failed90: hooks.filter((h) => FAILED_PAYMENT_TYPES.includes(String(h.type))).length,
        disputes30: hooks.filter((h) => h.type === DISPUTE_TYPE && Date.parse(String(h.received_at)) >= thirtyAgo).length,
        disputes90: hooks.filter((h) => h.type === DISPUTE_TYPE).length,
      }
    : null

  for (const name of unreadable) missing.push(`${name} (could not be read just now)`)
  // The core: without Spaces and the Founder records nothing on the page can be trusted.
  const available = spaces !== null && founders !== null && (stripeRead !== null || items !== null)
  const thisMonth = months[months.length - 1]
  const lastMonth = months[months.length - 2]
  const summary: MoneySummary = {
    mrrCents: available ? mrr.mrrCents : 0,
    mrrTargetCents: MRR_TARGET_CENTS,
    payingCount: available ? mrr.payingCount : 0,
    netThisMonthCents: available ? (thisMonth?.netCents ?? 0) : 0,
    netLastMonthCents: available ? (lastMonth?.netCents ?? 0) : 0,
    churned30d: available ? churn.last30.length : 0,
    available,
    partial: missing.length > 0,
    missing,
    href: MONEY_HREF,
  }

  return {
    generatedAt: now.toISOString(),
    summary,
    mrr,
    payers,
    months,
    totals,
    cashReceipts: cashReceipts.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
    spaceSales: [...sales.values()].sort((a, b) => b.volumeCents - a.volumeCents),
    churn,
    trouble,
    compedCount: spaces ? spaces.filter((s) => s.is_comped === true).length : null,
    stripe: { state: stripeState, check },
    unreadable,
    missing,
  }
}

/** One money read per request (LIVE-3747): the scoreboard, the Money card, the budget and the weekly
 *  check-in all ask in the same page load, and Stripe is called once for all of them. */
const moneyAt = perRequest(readMoney)

/** Everything /admin/money shows. Server-only; the caller has gated on staff. Never throws. */
export async function loadMoney(now: Date = requestNow()): Promise<MoneyView> {
  return moneyAt(now)
}

/** The numbers a dashboard card or the goals page needs, and where the full page is. Never throws: when
 *  nothing can be read it returns `available: false` and zeros that must not be shown as real. */
export async function loadMoneySummary(now: Date = requestNow()): Promise<MoneySummary> {
  try {
    return (await loadMoney(now)).summary
  } catch (err) {
    console.error('[money] summary failed:', err instanceof Error ? err.message : err)
    return {
      mrrCents: 0, mrrTargetCents: MRR_TARGET_CENTS, payingCount: 0, netThisMonthCents: 0, netLastMonthCents: 0, churned30d: 0,
      available: false, partial: true, missing: ['everything (the money view could not load)'], href: MONEY_HREF,
    }
  }
}
