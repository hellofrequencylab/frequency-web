'use client'

import '@/app/themes/active/pricing-box'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type KeyboardEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { isError } from '@/lib/action-result'
import CheckoutPanel from '@/components/billing/checkout-panel'
import { TierChip } from '@/components/pricing/tier-chip'
import { Input } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/checkbox'
import { warmStripeBrowser } from '@/lib/billing/stripe-browser'
import { PRICING_TIERS_TINT } from '@/lib/theme/pricing-tints'
import {
  startSpaceLoadoutCheckout,
  settleSpaceLoadoutAction,
  quoteSpacePlanChangeAction,
  applySpacePlanChangeAction,
} from '@/app/(main)/spaces/[slug]/settings/billing/actions'
import {
  startMembershipCheckout,
  settleMembershipCheckoutAction,
  toggleMembership,
} from '@/app/(main)/upgrade/actions'
import { INDEPENDENT_CONTACT_HREF } from '@/lib/pricing/network-contact'
import { yearlyFromMonthly } from '@/lib/billing/pricing-keys'
import {
  PRICING_FRONT_KEYS,
  PRICING_TIER_KEYS,
  pricingTierFromParam,
  tierForSpacePlan,
  type PricingBoxData,
  type PricingPersonalContext,
  type PricingSpaceContext,
  type PricingTier,
  type PricingTierKey,
} from '@/lib/pricing/member-pricing'

// THE MEMBER PRICING BOX (design_handoff_member_pricing). One compact plan picker for every member surface:
// the three plans on one ladder (Crew, Business, Collective; owner 2026-12-02, LIVE-2754), Network one click
// down, joining free as a line, a detail panel for the selected rung, a lightweight comparison grid and an
// inline checkout under the button. It replaces the old plan ladder and the per-allowance boxes everywhere
// (/offer, Space billing, /upgrade, the limit prompts). A link can open it on a plan and a period
// (`initialPlan`, `initialPeriod`), so a Founding Year button lands on that plan's Yearly.
//
// 🔴 IT DRAWS WHAT IT IS GIVEN. Every price, allowance and fee arrives resolved from the catalog
// (lib/pricing/member-pricing.ts); nothing here is typed or computed beyond choosing a column. The checkout
// is the existing one: Space plans through startSpaceLoadoutCheckout, Crew through startMembershipCheckout,
// both rendered by CheckoutPanel (Stripe Elements, hosted fallback), never a raw card input. A Space that
// already pays switches plan or interval on its own subscription, quoted and confirmed right here (LIVE-3251),
// because a second checkout would bill it twice.
//
// MOTION: one tier per wheel gesture, the price counts up straight into its text node (no re-render per
// frame), the entrance plays once when 15% is in view, and prefers-reduced-motion skips all of it.

type Period = 'month' | 'year'

type Action =
  | { kind: 'current'; label: string }
  | { kind: 'disabled'; label: string }
  | { kind: 'link'; label: string; href: string }
  | { kind: 'crew'; label: string }
  | { kind: 'beta'; label: string }
  | { kind: 'change'; label: string; plan: 'business' | 'nonprofit' | 'collective' | 'nonprofit_collective' }
  | { kind: 'space'; label: string; plan: 'business' | 'nonprofit' | 'collective' | 'nonprofit_collective' | 'network' }

const WHEEL_GESTURE_MS = 200
const WHEEL_COOLDOWN_MS = 750

/** Whole dollars with a thousands separator, the way the count-up writes a plan price. */
const whole = (cents: number): string => `$${Math.round(cents / 100).toLocaleString('en-US')}`

/** An exact amount: "$5", and "$4.99" for the Crew floor, which must never read as a rounded "$5". */
const money = (cents: number): string => {
  const dollars = cents / 100
  return Number.isInteger(dollars) ? `$${dollars.toLocaleString('en-US')}` : `$${dollars.toFixed(2)}`
}

/** The rung the box opens on: the plan a link named, else the next plan up from the current one (never past
 *  Collective), else Business for a Space and Crew for a person. PURE. */
function openingTier(current: PricingTierKey | null, focus: 'space' | 'personal', named: PricingTierKey | null): PricingTierKey {
  if (named) return named
  if (current === 'network') return 'network'
  if (current === null) return focus === 'space' ? 'business' : 'crew'
  const i = PRICING_FRONT_KEYS.indexOf(current)
  return PRICING_FRONT_KEYS[Math.min(i + 1, PRICING_FRONT_KEYS.length - 1)]!
}

/** A rung's tint, by its place on the whole ladder. PURE. */
const tintOf = (key: PricingTierKey): string => PRICING_TIERS_TINT[PRICING_TIER_KEYS.indexOf(key)]!

export function MemberPricingBox({
  data,
  focus,
  personal,
  space,
  initialPlan,
  initialPeriod,
}: {
  data: PricingBoxData
  /** Which axis the "current" mark and the opening selection follow. */
  focus: 'space' | 'personal'
  personal: PricingPersonalContext
  space: PricingSpaceContext | null
  /** A plan named by the link that opened the page (`?plan=`). Unknown values are ignored. */
  initialPlan?: string | null
  /** A period named by the link (`?period=year`). Without one, a named plan that carries a Founding Year opens
   *  on Yearly, where the Founding price is. */
  initialPeriod?: string | null
}) {
  const router = useRouter()
  const tiers = data.tiers
  const byKey = useMemo(() => new Map(tiers.map((t) => [t.key, t] as const)), [tiers])
  const tierOf = (key: PricingTierKey): PricingTier => byKey.get(key)!
  const spaceTier: PricingTierKey | null = space ? tierForSpacePlan(space.plan) : null
  const current: PricingTierKey | null = focus === 'space' ? spaceTier : personal.tier === 'crew' ? 'crew' : null
  const named = pricingTierFromParam(initialPlan)

  const [selected, setSelected] = useState<PricingTierKey>(() => openingTier(current, focus, named))
  const [period, setPeriod] = useState<Period>(() =>
    initialPeriod === 'year' || initialPeriod === 'month'
      ? initialPeriod
      : named && tiers.find((t) => t.key === named)?.foundingYear
        ? 'year'
        : 'month',
  )
  const [nonprofit, setNonprofit] = useState<boolean>(space?.verified ?? false)
  const [entered, setEntered] = useState(false)
  const [dotsIn, setDotsIn] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [swapping, setSwapping] = useState(false)
  const [open, setOpen] = useState(false)
  const [opened, setOpened] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [crewCents, setCrewCents] = useState<number>(data.crew.suggestedCents)
  const [crewOther, setCrewOther] = useState('')
  const [networkPackage, setNetworkPackage] = useState(false)
  const [session, setSession] = useState<{ key: string; clientSecret: string; sessionId: string | null } | null>(null)
  /** A paying Space's switch (LIVE-3251): the quote for the open change, then whether it went through. */
  const [change, setChange] = useState<{ key: string; dueNowCents: number; recurringCents: number; direction: 'upgrade' | 'downgrade' } | null>(null)
  const [changed, setChanged] = useState(false)

  const rootRef = useRef<HTMLElement | null>(null)
  const priceRef = useRef<HTMLSpanElement | null>(null)
  const lastPrice = useRef<{ cents: number | null; label: string } | null>(null)
  const raf = useRef(0)
  const wheel = useRef({ lastEvent: 0, lastStep: 0, acc: 0 })
  const requestId = useRef(0)

  // The ladder shows the three plans; Network joins it once it is chosen or is the current plan.
  const visible: readonly PricingTierKey[] = selected === 'network' || current === 'network' ? PRICING_TIER_KEYS : PRICING_FRONT_KEYS
  const selectedIndex = visible.indexOf(selected)
  const tier = tierOf(selected)
  const tint = tintOf(selected)
  const yearly = period === 'year'
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  /** The price a rung shows for the chosen interval and Non Profit switch, or null when it has none (Crew). */
  const priceOf = useCallback(
    (t: PricingTier): number | null => {
      if (t.pwyw) return null
      if (nonprofit && t.nonprofitMonthlyCents !== null) return yearly ? t.nonprofitYearlyCents : t.nonprofitMonthlyCents
      return yearly ? t.yearlyCents : t.monthlyCents
    },
    [nonprofit, yearly],
  )
  const price = priceOf(tier)
  const priceText = tier.pwyw ? 'Your price' : `${tier.from && price ? 'From ' : ''}${money(price ?? 0)}`
  const per = tier.pwyw || !price ? '' : yearly ? '/yr' : '/mo'
  const listCents = nonprofit ? null : yearly ? tier.listYearlyCents : tier.listMonthlyCents

  // On a narrow screen the ladder scrolls sideways: keep the selected rung in view, sideways only.
  const ladderRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const lad = ladderRef.current
    const el = lad?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (!lad || !el || lad.scrollWidth <= lad.clientWidth) return
    lad.scrollTo({ left: el.offsetLeft - (lad.clientWidth - el.offsetWidth) / 2, behavior: 'smooth' })
  }, [selected])

  // Entrance: once, when 15% of the box is in view. prefers-reduced-motion is honoured in the sheet, which
  // shows everything at once and drops every transition.
  useEffect(() => {
    const el = rootRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return undefined
    let dotTimer: ReturnType<typeof setTimeout> | undefined
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return
        setEntered(true)
        dotTimer = setTimeout(() => setDotsIn(true), 1200)
        io.disconnect()
      },
      { threshold: 0.15 },
    )
    io.observe(el)
    return () => {
      io.disconnect()
      if (dotTimer) clearTimeout(dotTimer)
    }
  }, [])

  const choose = useCallback(
    (key: PricingTierKey) => {
      if (key === selected) return
      setSelected(key)
      setOpen(false)
      setOpened(false)
      setError(null)
      setSession(null)
      if (!reduced) {
        setSwapping(true)
        setTimeout(() => setSwapping(false), 30)
      }
    },
    [selected, reduced],
  )

  // Scroll-through: one rung per gesture. At the ends, and while the checkout is open, the page scrolls as normal.
  useEffect(() => {
    const el = rootRef.current
    if (!el) return undefined
    const onWheel = (e: WheelEvent) => {
      if (open || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return
      const w = wheel.current
      const dir = e.deltaY > 0 ? 1 : -1
      const next = visible[visible.indexOf(selected) + dir]
      const now = performance.now()
      const gap = now - w.lastEvent
      w.lastEvent = now
      if (!next) {
        if (now - w.lastStep < 700) e.preventDefault()
        return
      }
      e.preventDefault()
      if (gap < WHEEL_GESTURE_MS && now - w.lastStep < WHEEL_COOLDOWN_MS) return
      w.acc = (gap < WHEEL_GESTURE_MS ? w.acc : 0) + Math.abs(e.deltaY)
      if (w.acc < 12) return
      w.acc = 0
      w.lastStep = now
      choose(next)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [open, selected, choose, visible])

  // Price count-up, written straight into the text node (never a re-render per frame).
  useLayoutEffect(() => {
    const node = priceRef.current?.firstChild
    const prev = lastPrice.current
    lastPrice.current = { cents: price, label: priceText }
    cancelAnimationFrame(raf.current)
    if (!node || reduced || !prev || prev.cents === null || price === null || prev.cents === price) return undefined
    const from = prev.cents
    const prefix = tier.from ? 'From ' : ''
    node.nodeValue = `${prefix}${whole(from)}`
    // The clock starts on the first frame's own timestamp, so nothing impure runs in the effect body.
    let start = -1
    const step = (now: number) => {
      if (start < 0) start = now
      const k = Math.min(1, (now - start) / 520)
      const eased = 1 - Math.pow(1 - k, 3)
      node.nodeValue = k < 1 ? `${prefix}${whole(from + (price - from) * eased)}` : priceText
      if (k < 1) raf.current = requestAnimationFrame(step)
    }
    raf.current = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf.current)
    // price text derives from price and tier; both are in the deps through `price` and `priceText`.
  }, [price, priceText, tier.from, reduced])

  /** What the main button does for a rung, from the viewer's tier, the Space and what sells. */
  const actionFor = useCallback(
    (t: PricingTier): Action => {
      const idx = PRICING_TIER_KEYS.indexOf(t.key)
      if (t.key === 'crew') {
        if (personal.tier === 'crew') return { kind: 'current', label: 'Your current plan' }
        if (personal.betaOpen) return { kind: 'beta', label: 'Join the Crew, free during beta' }
        if (personal.crewSellable) return { kind: 'crew', label: 'Join the Crew' }
        return { kind: 'disabled', label: 'Crew opens soon' }
      }
      // The plans that sell.
      if (!space) return { kind: 'link', label: `Open a Space for ${t.name}`, href: '/spaces/new' }
      // A paying Space on this plan can still move between monthly and yearly, on its own subscription (LIVE-3251).
      const samePlanOtherInterval = spaceTier === t.key && space.paid && !!space.interval && space.interval !== period && t.key !== 'network' && space.canBuy && !space.managed
      if (spaceTier === t.key && !samePlanOtherInterval) return { kind: 'current', label: 'Your current plan' }
      if (space.inherited) return { kind: 'disabled', label: 'Included through your Network' }
      if (space.managed) return { kind: 'disabled', label: 'Managed by the crew. Reach out to change it' }
      if (!space.canBuy) return { kind: 'disabled', label: 'Only the Space owner can change the plan' }
      // A free Space sits under every plan that sells, so each one is an upgrade.
      const spaceIdx = spaceTier ? PRICING_TIER_KEYS.indexOf(spaceTier) : 0
      const verb = idx > spaceIdx ? 'Upgrade to' : 'Switch to'
      if (nonprofit && t.nonprofitMonthlyCents !== null && !space.verified) {
        return { kind: 'link', label: 'Get verified for Non Profit pricing', href: `/spaces/${space.slug}/settings/billing/verify` }
      }
      const plan = (
        t.key === 'business'
          ? nonprofit && space.verified
            ? 'nonprofit'
            : 'business'
          : t.key === 'collective'
            ? nonprofit && space.verified
              ? 'nonprofit_collective'
              : 'collective'
            : 'network'
      ) as Extract<Action, { kind: 'space' }>['plan']
      if (!space.sellable[plan]) return { kind: 'disabled', label: 'Available soon' }
      if (space.paid) {
        // A Network carries chapters and is set up with the crew; every other switch happens right here.
        if (plan === 'network') return { kind: 'link', label: 'Talk to us about Network', href: INDEPENDENT_CONTACT_HREF }
        if (samePlanOtherInterval) return { kind: 'change', label: period === 'year' ? 'Switch to yearly' : 'Switch to monthly', plan }
        return { kind: 'change', label: `${verb} ${t.name}`, plan }
      }
      return { kind: 'space', label: `${verb} ${t.name}`, plan }
    },
    [personal, space, spaceTier, nonprofit, period],
  )

  const action = actionFor(tier)

  /** Quote a paying Space's switch (LIVE-3251). Nothing changes until the owner confirms. */
  const quoteChange = useCallback(
    (a: Extract<Action, { kind: 'change' }>, interval: Period) => {
      if (!space) return
      const key = `${a.plan}-${interval}`
      const id = ++requestId.current
      setChange(null)
      setChanged(false)
      setError(null)
      void quoteSpacePlanChangeAction(space.slug, { plan: a.plan, interval }).then((res) => {
        if (id !== requestId.current) return
        if (isError(res)) setError(res.error)
        else setChange({ key, dueNowCents: res.data.dueNowCents, recurringCents: res.data.recurringCents, direction: res.data.direction })
      })
    },
    [space],
  )

  const confirmChange = useCallback(
    (a: Extract<Action, { kind: 'change' }>, interval: Period) => {
      if (!space) return
      setError(null)
      startTransition(async () => {
        const res = await applySpacePlanChangeAction(space.slug, { plan: a.plan, interval })
        if (isError(res)) setError(res.error)
        else {
          setChanged(true)
          router.refresh()
        }
      })
    },
    [space, router],
  )

  const joinBeta = useCallback(() => {
    setError(null)
    startTransition(async () => {
      const res = await toggleMembership()
      if (isError(res)) setError(res.error)
      else router.refresh()
    })
  }, [router])

  const crewAmount = useMemo(() => {
    const typed = crewOther.trim() === '' ? NaN : Math.round(Number(crewOther.replace(/[^0-9.]/g, '')) * 100)
    return crewOther.trim() === '' ? crewCents : typed
  }, [crewCents, crewOther])
  const crewValid = Number.isFinite(crewAmount) && crewAmount >= data.crew.minCents
  // ONCE OR MONTHLY (owner card 2026-12-14, "Their pick, once or monthly"; LIVE-3814). Once is a one-time gift
  // that backs the work and changes no plan; monthly is Crew. Once always opens Stripe's own page.
  const [crewOnce, setCrewOnce] = useState(false)
  const crewPer = crewOnce ? ' once' : yearly ? '/yr' : '/mo'

  /** Mint the Space plan session for the open checkout. A newer request wins; a stale answer is dropped. */
  const mintSpace = useCallback(
    (a: Extract<Action, { kind: 'space' }>, interval: Period, pkg: boolean) => {
      if (!space) return
      const key = `${a.plan}-${interval}-${pkg}`
      const id = ++requestId.current
      setSession(null)
      setError(null)
      warmStripeBrowser()
      void startSpaceLoadoutCheckout(space.slug, { plan: a.plan, interval, networkPackage: a.plan === 'network' && interval === 'year' && pkg }).then((res) => {
        if (id !== requestId.current) return
        if (isError(res)) setError(res.error)
        else if (res.data.clientSecret) setSession({ key, clientSecret: res.data.clientSecret, sessionId: res.data.sessionId ?? null })
        else if (res.data.url) window.location.href = res.data.url
      })
    },
    [space],
  )

  const mintCrew = useCallback(() => {
    if (!crewValid) {
      setError(`Choose ${money(data.crew.minCents)} a month or more.`)
      return
    }
    if (crewAmount > data.crew.maxCents && !window.confirm(crewOnce ? `That is ${money(crewAmount)}, once. Is that what you meant?` : `That is ${money(crewAmount)} a month, every month. Is that what you meant?`)) return
    const key = `crew-${crewAmount}-${crewOnce ? 'once' : period}`
    const id = ++requestId.current
    setSession(null)
    setError(null)
    warmStripeBrowser()
    startTransition(async () => {
      const res = crewOnce
        ? await startMembershipCheckout(crewAmount, 'once', { forceHosted: true })
        : await startMembershipCheckout(crewAmount, yearly ? 'annual' : 'monthly')
      if (id !== requestId.current) return
      if (isError(res)) setError(res.error)
      else if (res.data.clientSecret) setSession({ key, clientSecret: res.data.clientSecret, sessionId: res.data.sessionId ?? null })
      else if (res.data.url) window.location.href = res.data.url
    })
  }, [crewValid, crewAmount, crewOnce, data.crew.minCents, data.crew.maxCents, period, yearly])

  const hostedFallback = useCallback(() => {
    setSession(null)
    setError('Opening secure checkout…')
    startTransition(async () => {
      if (action.kind === 'space' && space) {
        const res = await startSpaceLoadoutCheckout(space.slug, { plan: action.plan, interval: period, networkPackage: action.plan === 'network' && yearly && networkPackage, forceHosted: true })
        if (!isError(res) && res.data.url) window.location.href = res.data.url
        else setError('Could not start checkout. Please try again.')
      } else if (action.kind === 'crew') {
        const res = await startMembershipCheckout(crewAmount, crewOnce ? 'once' : yearly ? 'annual' : 'monthly', { forceHosted: true })
        if (!isError(res) && res.data.url) window.location.href = res.data.url
        else setError('Could not start checkout. Please try again.')
      }
    })
  }, [action, space, period, yearly, networkPackage, crewAmount, crewOnce])

  /** Press a rung's button, from the panel or the comparison row. */
  const activate = useCallback(
    (key: PricingTierKey) => {
      const t = tiers.find((x) => x.key === key)!
      if (key !== selected) {
        // Selecting changes nothing else; the second press acts. Mirrors the prototype's openCo(k).
        choose(key)
      }
      const a = actionFor(t)
      if (a.kind === 'link') router.push(a.href)
      else if (a.kind === 'beta') joinBeta()
      else if (a.kind === 'space' || a.kind === 'crew' || a.kind === 'change') {
        setOpen(true)
        setTimeout(() => setOpened(true), 20)
        if (a.kind === 'space') mintSpace(a, period, networkPackage)
        if (a.kind === 'change') quoteChange(a, period)
      }
    },
    [tiers, selected, choose, actionFor, router, joinBeta, mintSpace, quoteChange, period, networkPackage],
  )

  const closeCheckout = useCallback(() => {
    requestId.current++
    setOpen(false)
    setOpened(false)
    setSession(null)
    setChange(null)
    setChanged(false)
    setError(null)
  }, [])

  /** Switching the interval re-opens the Space plan session at the new interval (a Crew session re-asks on its button). */
  function changePeriod(next: Period) {
    setPeriod(next)
    if (open && action.kind === 'space') mintSpace(action, next, networkPackage)
    // The action itself depends on the period (a same-plan switch), so a change panel closes and re-asks on its button.
    if (open && action.kind === 'change') closeCheckout()
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const next = visible[selectedIndex + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0)]
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && next) {
      e.preventDefault()
      choose(next)
    }
  }

  const nextKey = visible[selectedIndex + 1]
  const nextTier = nextKey ? tierOf(nextKey) : null
  // The mark carries the viewer's real plan label (Non Profit, Independent), not just the rung it sits on.
  const currentMark = focus === 'space' && space ? (space.plan as Parameters<typeof TierChip>[0]['tier']) : personal.tier
  const swapStyle: CSSProperties = swapping
    ? ({ '--pbx-swap-left': 0.55, '--pbx-swap-y': 'translateY(6px)', '--pbx-swap-feature': 0.15, '--pbx-swap-fx': 'translateX(-6px)' } as CSSProperties)
    : ({ '--pbx-swap-tr': 'opacity 420ms cubic-bezier(.2,.7,.3,1),transform 520ms cubic-bezier(.18,1.3,.4,1)' } as CSSProperties)

  // ── the checkout's order summary ─────────────────────────────────────────────────────────────────
  const isCrewCheckout = action.kind === 'crew'
  // Crew yearly is the same math the server charges (yearlyFromMonthly), never a typed multiple.
  const summaryCents = isCrewCheckout ? (crewValid ? (yearly && !crewOnce ? yearlyFromMonthly(crewAmount) : crewAmount) : 0) : price ?? 0
  // The Founding Year (LIVE-2541) is paid today, so it never shows the trial line.
  const foundingYear = yearly && !nonprofit && !isCrewCheckout && tier.foundingYear ? tier.foundingYear : null
  const trial = !isCrewCheckout && !foundingYear && data.trialDays > 0
  const total = trial ? 0 : summaryCents
  const sessionKey = isCrewCheckout ? `crew-${crewAmount}-${crewOnce ? 'once' : period}` : action.kind === 'space' ? `${action.plan}-${period}-${networkPackage}` : ''
  const liveSession = session && session.key === sessionKey ? session : null

  return (
    <section
      ref={rootRef}
      className={`pbx${entered ? ' is-in' : ''}`}
      data-screen-label="Pricing box"
      aria-label="Plans"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{ '--pbx-tint': tint, '--pbx-n': visible.length } as CSSProperties}
    >
      <div className="pbx-head pbx-rise" style={{ '--pbx-dy': '18px' } as CSSProperties}>
        <div className="pbx-head-copy">
          <h2 className="pbx-title">Find the plan that fits</h2>
          <p className="pbx-sub">
            {hovered ? (
              'Scroll or tap. Take your time.'
            ) : (
              <>
                You’re on <TierChip tier={currentMark} size="md" /> today. Every step up adds a little more room.
              </>
            )}
          </p>
        </div>
        <div className="pbx-period" role="radiogroup" aria-label="Billing period">
          <button type="button" role="radio" aria-checked={!yearly} onClick={() => changePeriod('month')}>Monthly</button>
          <button type="button" role="radio" aria-checked={yearly} onClick={() => changePeriod('year')}>{data.yearlyTag ? `Yearly · ${data.yearlyTag}` : 'Yearly'}</button>
        </div>
      </div>

      <div ref={ladderRef} className="pbx-ladder pbx-rise" style={{ '--pbx-dy': '24px', '--pbx-delay': '120ms' } as CSSProperties} role="tablist" aria-label="Plans" tabIndex={0} onKeyDown={onKey}>
        <div className="pbx-rungs">
          <div className="pbx-track" aria-hidden="true" />
          <div className="pbx-fill" aria-hidden="true" style={{ width: entered ? `${((selectedIndex / visible.length) * 100).toFixed(2)}%` : '0%' }} />
          {visible.map(tierOf).map((t, i) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`pbx-tab-${t.key}`}
              aria-selected={t.key === selected}
              aria-controls="pbx-panel"
              tabIndex={-1}
              className={`pbx-rung${i < selectedIndex ? ' is-passed' : ''}`}
              style={{ '--pbx-tint': tintOf(t.key), '--pbx-dot-delay': dotsIn ? '0ms' : `${180 + i * 70}ms` } as CSSProperties}
              onClick={() => choose(t.key)}
            >
              <span className="pbx-group">{t.group}</span>
              <span className="pbx-dot" />
              <span className="pbx-name">{t.name}</span>
              <span className="pbx-verb">{t.verb}</span>
            </button>
          ))}
        </div>
      </div>

      <div id="pbx-panel" role="tabpanel" aria-labelledby={`pbx-tab-${selected}`} className="pbx-panel pbx-rise" style={{ '--pbx-dy': '40px', '--pbx-delay': '360ms', ...swapStyle } as CSSProperties}>
        <div className="pbx-orb" aria-hidden="true" />
        <div className="pbx-left">
          <span className="pbx-step">{selectedIndex + 1} of {visible.length}</span>
          <span className="pbx-tier">
            {tier.name} <em>{tier.verb}</em>
          </span>
          <div className="pbx-price">
            <b ref={priceRef}>{priceText}</b>
            {listCents ? <s aria-label={`List price ${money(listCents)}`}>{money(listCents)}</s> : null}
            {per ? <span>{per}</span> : null}
          </div>
          <p className="pbx-fit">{tier.fit}</p>
          <p className="pbx-note">
            {nonprofit && tier.nonprofitMonthlyCents !== null
              ? `Verified nonprofit price, no finder’s fee. ${data.yearlyNote}`
              : tier.note[period]}
          </p>
        </div>
        <div className="pbx-right">
          <span className="pbx-lead">{selectedIndex > 0 ? `Everything in ${tierOf(visible[selectedIndex - 1]!).name}, plus` : 'What you get'}</span>
          {tier.features.map((f, i) => (
            <span key={f} className="pbx-feature" style={{ '--pbx-feature-tr': swapping ? 'none' : `opacity 360ms ease ${80 + i * 55}ms,transform 460ms cubic-bezier(.18,1.3,.4,1) ${80 + i * 55}ms` } as CSSProperties}>
              {f}
            </span>
          ))}
        </div>

        <div className="pbx-foot">
          <button
            type="button"
            className="pbx-cta"
            disabled={action.kind === 'current' || action.kind === 'disabled' || pending}
            onClick={() => activate(tier.key)}
            onPointerEnter={warmStripeBrowser}
            onFocus={warmStripeBrowser}
          >
            {pending && action.kind !== 'current' ? 'One moment' : action.label}
          </button>
          {nextTier ? (
            <button type="button" className="pbx-next" onClick={() => choose(nextTier.key)}>
              See how {nextTier.name} {nextTier.verb} <span aria-hidden="true">→</span>
            </button>
          ) : null}
        </div>

        {open && action.kind === 'change' ? (
          <div className={`pbx-co${opened ? ' is-open' : ''}`} aria-live="polite">
            <div className="pbx-co-col">
              <span className="pbx-label">Your change</span>
              <span className="pbx-co-title">
                {tier.name}, {yearly ? 'yearly' : 'monthly'}
              </span>
              {change && change.key === `${action.plan}-${period}` ? (
                <>
                  <div className="pbx-lines">
                    <span>
                      <span>{tier.name}</span>
                      <span>{`${money(change.recurringCents)}${yearly ? '/yr' : '/mo'}`}</span>
                    </span>
                  </div>
                  <span className="pbx-due">
                    <span>Due today</span>
                    <b>{money(change.dueNowCents)}</b>
                  </span>
                  <p className="pbx-note">
                    {change.direction === 'upgrade'
                      ? 'You pay the difference for the rest of this billing period today, on the card you already use. '
                      : 'It switches today. The unused part of what you paid becomes credit on your next bill. '}
                    Change or cancel any time in Billing.
                  </p>
                </>
              ) : !error ? (
                <p className="pbx-note">Working out the price…</p>
              ) : null}
            </div>
            <div className="pbx-co-col">
              {changed ? (
                <>
                  <span className="pbx-co-title">You’re on {tier.name}.</span>
                  <p className="pbx-note">A receipt is on its way to your email.</p>
                </>
              ) : (
                <button
                  type="button"
                  className="pbx-cta"
                  disabled={pending || !change || change.key !== `${action.plan}-${period}`}
                  onClick={() => confirmChange(action, period)}
                >
                  {pending ? 'Switching' : change ? `Confirm and switch${change.dueNowCents > 0 ? `, pay ${money(change.dueNowCents)}` : ''}` : 'One moment'}
                </button>
              )}
              <button type="button" className="pbx-quiet" onClick={closeCheckout}>
                {changed ? 'Close' : 'Not now'}
              </button>
              {error ? <p className="pbx-error" role="alert">{error}</p> : null}
            </div>
          </div>
        ) : open && (action.kind === 'space' || action.kind === 'crew') ? (
          <div className={`pbx-co${opened ? ' is-open' : ''}`} aria-live="polite">
            <div className="pbx-co-col">
              <span className="pbx-label">Your order</span>
              <span className="pbx-co-title">
                {tier.name}, {isCrewCheckout && crewOnce ? 'once' : yearly ? 'yearly' : 'monthly'}
              </span>
              {isCrewCheckout ? (
                <>
                  <div className="pbx-chips" role="radiogroup" aria-label="How often">
                    {([false, true] as const).map((once) => (
                      <button
                        key={String(once)}
                        type="button"
                        role="radio"
                        className="pbx-chip"
                        aria-checked={crewOnce === once}
                        onClick={() => {
                          setCrewOnce(once)
                          setSession(null)
                        }}
                      >
                        {once ? 'Once' : yearly ? 'Yearly' : 'Monthly'}
                      </button>
                    ))}
                  </div>
                  <div className="pbx-chips">
                    {data.crew.presetCents.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className="pbx-chip"
                        aria-pressed={crewOther.trim() === '' && crewCents === c}
                        onClick={() => {
                          setCrewCents(c)
                          setCrewOther('')
                          setSession(null)
                        }}
                      >
                        {money(c)}
                        {crewOnce ? '' : '/mo'}
                      </button>
                    ))}
                  </div>
                  <Input
                    inputMode="decimal"
                    value={crewOther}
                    onChange={(e) => {
                      setCrewOther(e.target.value)
                      setSession(null)
                    }}
                    placeholder={crewOnce ? 'Another amount' : 'Another amount a month'}
                    aria-label={crewOnce ? 'Another amount, in dollars' : 'Another amount per month, in dollars'}
                  />
                </>
              ) : null}
              {action.kind === 'space' && action.plan === 'network' && yearly ? (
                <Checkbox
                  wrapperClassName="pbx-note"
                  checked={networkPackage}
                  onChange={(e) => {
                    setNetworkPackage(e.target.checked)
                    if (action.kind === 'space') mintSpace(action, period, e.target.checked)
                  }}
                  label="Yearly package: ten chapters, pay for eight, with an onboarding session and priority support"
                />
              ) : null}
              <div className="pbx-lines">
                <span>
                  <span>{tier.name}</span>
                  <span>{isCrewCheckout ? (crewValid ? `${money(summaryCents)}${crewPer}` : 'Choose an amount') : `${money(summaryCents)}${yearly ? '/yr' : '/mo'}`}</span>
                </span>
                <span className="is-muted">
                  <span>Card processing</span>
                  <span>Passed through</span>
                </span>
              </div>
              <span className="pbx-due">
                <span>Due today</span>
                <b>{money(total)}</b>
              </span>
              <p className="pbx-note">
                {trial
                  ? `Free for ${data.trialDays} days, then ${money(summaryCents)}${yearly ? '/yr' : '/mo'}. Cancel before the trial ends and nothing is charged. `
                  : ''}
                {foundingYear ? `${tier.note.year} Your Founding Year price is locked for as long as you keep the plan. ` : ''}
                Change or cancel any time in Billing.
              </p>
            </div>
            <div className="pbx-co-col">
              <span className="pbx-label">Pay with card</span>
              {isCrewCheckout && !liveSession ? (
                <button type="button" className="pbx-cta" onClick={mintCrew} disabled={pending || !crewValid}>
                  {pending ? 'Opening checkout' : crewValid ? `Continue with ${money(summaryCents)}${crewPer}` : `Choose ${money(data.crew.minCents)} or more`}
                </button>
              ) : (
                <CheckoutPanel
                  clientSecret={liveSession?.clientSecret ?? null}
                  priceLabel={money(total)}
                  onFellBack={hostedFallback}
                  onPaid={
                    liveSession?.sessionId
                      ? () => (isCrewCheckout ? settleMembershipCheckoutAction(liveSession.sessionId as string) : settleSpaceLoadoutAction(liveSession.sessionId as string))
                      : undefined
                  }
                  onClose={() => window.location.reload()}
                  doneTitle={isCrewCheckout ? 'You are in the Crew.' : `You’re on ${tier.name}.`}
                  doneBody="A receipt is on its way to your email."
                />
              )}
              <button type="button" className="pbx-quiet" onClick={closeCheckout}>
                Not now
              </button>
              {error ? <p className="pbx-error" role="alert">{error}</p> : null}
            </div>
          </div>
        ) : error ? (
          <p className="pbx-error" role="alert" style={{ gridColumn: '1 / -1' }}>{error}</p>
        ) : null}
      </div>

      <div className="pbx-compare-wrap pbx-rise" style={{ '--pbx-dy': '40px', '--pbx-delay': '600ms' } as CSSProperties}>
        <span className="pbx-label">Side by side</span>
        <div className="pbx-compare" role="group" aria-label={`Side by side, ${data.allowances} allowances compared`}>
          <div className="pbx-grid">
            <span />
            {visible.map(tierOf).map((t) => (
              <button key={t.key} type="button" className={`pbx-chead${t.key === selected ? ' pbx-col-on' : ''}`} style={{ '--pbx-tint': tintOf(t.key) } as CSSProperties} onClick={() => choose(t.key)}>
                {t.name}
              </button>
            ))}
            {data.comparison.map((row) => (
              <RowCells key={row.label} label={row.label} cells={visible.map((k) => row.cells[PRICING_TIER_KEYS.indexOf(k)] ?? '–')} keys={visible} selected={selected} />
            ))}
            <span className="pbx-cell is-label" />
            {visible.map(tierOf).map((t) => {
              const a = actionFor(t)
              const isCurrent = a.kind === 'current'
              const above = PRICING_TIER_KEYS.indexOf(t.key) > (spaceTier ? PRICING_TIER_KEYS.indexOf(spaceTier) : 0)
              const label = isCurrent ? 'Current' : t.key === 'crew' ? 'Join' : above ? 'Upgrade' : 'Switch'
              const up = !isCurrent && (t.key === 'crew' ? personal.tier === 'member' : above)
              return (
                <span key={t.key} className={`pbx-cell is-cta${t.key === selected ? ' pbx-col-on' : ''}`} style={{ '--pbx-tint': tintOf(t.key) } as CSSProperties}>
                  <button type="button" className={`pbx-pill${up ? ' is-up' : ''}`} disabled={isCurrent} onClick={() => activate(t.key)}>
                    {label}
                  </button>
                </span>
              )
            })}
          </div>
        </div>
      </div>

      <div className="pbx-foot2">
        {/* Joining free is a line, not a rung (owner 2026-12-02). A Crew member steps back to it from here. */}
        <span className="pbx-join">
          {data.joinLine}{' '}
          {personal.tier === 'crew' ? (
            personal.betaOpen ? (
              <button type="button" className="pbx-quiet" onClick={joinBeta} disabled={pending}>
                Go back to a free membership
              </button>
            ) : (
              <Link href="/settings/billing">Manage Crew in Billing</Link>
            )
          ) : null}
        </span>
        <button type="button" className="pbx-np" role="switch" aria-checked={nonprofit} onClick={() => { setNonprofit((v) => !v); setSession(null) }}>
          <i aria-hidden="true" />
          Verified nonprofit, no finder’s fee
        </button>
        {/* Network is one click down, never a headline plan. */}
        {visible.includes('network') ? null : (
          <span>
            Running chapters?{' '}
            <button type="button" className="pbx-quiet" onClick={() => choose('network')}>
              See {tierOf('network').name}
            </button>
          </span>
        )}
        <span>
          White label? <a href={INDEPENDENT_CONTACT_HREF}>Ask about Independent</a>
        </span>
      </div>
    </section>
  )
}

/** One comparison row: the label, then a cell per shown rung, the selected column tinted. */
function RowCells({ label, cells, keys, selected }: { label: string; cells: string[]; keys: readonly PricingTierKey[]; selected: PricingTierKey }) {
  return (
    <>
      <span className="pbx-cell is-label">{label}</span>
      {cells.map((v, i) => (
        <span key={keys[i]} className={`pbx-cell${v === '–' ? ' is-none' : ''}${keys[i] === selected ? ' pbx-col-on' : ''}`} style={{ '--pbx-tint': PRICING_TIERS_TINT[PRICING_TIER_KEYS.indexOf(keys[i]!)] } as CSSProperties}>
          {v}
        </span>
      ))}
    </>
  )
}
