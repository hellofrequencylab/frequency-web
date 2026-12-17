'use client'

// The Monthly / Yearly switch on the Frequency pricing page. It holds no prices: every plan card
// renders both figures at build time, each in a `data-period-show` span, and this island only writes
// `data-period` on its wrapper so the kit CSS shows the matching one. A labelled radiogroup, the same
// contract as the DAWN page's PricingIntervalScope. The page always opens on Monthly (owner 2026-12-03:
// "Starts on monthly with prompts to save by paying yearly"), and each card prompts the yearly saving.
//
// The Non Profit switch beside it works the same way: the Business card and the verified Non Profit card
// are both rendered, each in a `data-np-show` wrapper, and the switch writes `data-np` so CSS shows one.

import { createContext, useContext, useState } from 'react'

type Period = 'month' | 'year'

const PeriodContext = createContext<{ period: Period; setPeriod: (next: Period) => void } | null>(null)

/** Wrap every plan row whose figures flip. Server Components pass through as children. */
export function PlanPeriodScope({ children, initial = 'month' }: { children: React.ReactNode; initial?: Period }) {
  const [period, setPeriod] = useState<Period>(initial)
  return (
    <PeriodContext.Provider value={{ period, setPeriod }}>
      <div className="pb-scope" data-period={period}>
        {children}
      </div>
    </PeriodContext.Provider>
  )
}

/** The switch. Outside a scope there is nothing to flip, so it renders nothing. */
export function PlanPeriodSwitch({ note, badge = null, yearLabel = 'Yearly' }: { note: string; badge?: string | null; yearLabel?: string }) {
  const ctx = useContext(PeriodContext)
  if (!ctx) return null
  const { period, setPeriod } = ctx
  return (
    <div className="pb-period-wrap">
      <div className="pb-period" role="radiogroup" aria-label="Billing period">
        {(['month', 'year'] as const).map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={period === p}
            className={period === p ? 'on' : undefined}
            onClick={() => setPeriod(p)}
          >
            {p === 'month' ? 'Monthly' : yearLabel}
            {p === 'year' && badge ? <span className="pb-period-badge">{badge}</span> : null}
          </button>
        ))}
      </div>
      {/* The badge on Yearly already says it; the note stays for a reader (and a deal the badge cannot parse). */}
      <p className={badge ? 'pb-period-note sr-only' : 'pb-period-note'}>{note}</p>
    </div>
  )
}

/** The yearly prompt under a card's price ("Pay yearly and save $147"): a button that flips the page's one switch,
 *  so the person sees the yearly figure in place instead of being sent somewhere. `show` keeps it on its period. */
export function PeriodNudge({ to, label, show }: { to: Period; label: string; show: Period }) {
  const ctx = useContext(PeriodContext)
  if (!ctx) return null
  return (
    <button type="button" className="pk-nudge" data-period-show={show} onClick={() => ctx.setPeriod(to)}>
      {label}
      <span aria-hidden="true"> →</span>
    </button>
  )
}

const NonprofitContext = createContext<{ on: boolean; setOn: (next: boolean) => void } | null>(null)

/** Wrap the plan row whose Business card swaps for the verified Non Profit card. */
export function NonprofitScope({ children }: { children: React.ReactNode }) {
  const [on, setOn] = useState(false)
  return (
    <NonprofitContext.Provider value={{ on, setOn }}>
      <div className="pb-np-scope" data-np={on ? 'on' : 'off'}>
        {children}
      </div>
    </NonprofitContext.Provider>
  )
}

/** "Non profit?" A checkbox-style switch. Outside a scope it renders nothing. */
export function NonprofitSwitch() {
  const ctx = useContext(NonprofitContext)
  if (!ctx) return null
  return (
    <div className="pb-np-wrap">
      <button
        type="button"
        role="switch"
        aria-checked={ctx.on}
        className={ctx.on ? 'pb-np-switch on' : 'pb-np-switch'}
        onClick={() => ctx.setOn(!ctx.on)}
      >
        Verified non profit? Show non profit pricing
      </button>
    </div>
  )
}

const CrewContext = createContext<{ on: boolean; setOn: (next: boolean) => void } | null>(null)

/** Wrap the plan ladder whose Member step and card flip to Crew (owner 2026-12-14: members are always free, and Crew
 *  is a fun way to back the work, opened from a small switch on the Member card). Both cards render on the
 *  server, each in a `data-crew-show` wrapper, and this island writes `data-crew` so CSS shows one. It wraps the
 *  whole ladder (owner 2026-12-16, "should be more pronounced"), so the Member step flips with the card:
 *  "Join The Crew" under its name and "Choose a price" in place of "Free". */
export function CrewScope({ children }: { children: React.ReactNode }) {
  const [on, setOn] = useState(false)
  return (
    <CrewContext.Provider value={{ on, setOn }}>
      <div className="pb-np" data-crew={on ? 'on' : 'off'}>
        {children}
      </div>
    </CrewContext.Provider>
  )
}

/** The Crew scope's state, for an island inside it (the Crew checkout opens the card on a sign-in round trip). */
export function useCrewOn() {
  return useContext(CrewContext)
}

/** "Want to join Crew?" A small switch on the Member card, and its way back on the Crew card. `sw` opts it out of
 *  the app kits' hand-built switch fill (members-ui.css), so it keeps its own quiet look. */
export function CrewSwitch({ label }: { label: string }) {
  const ctx = useContext(CrewContext)
  if (!ctx) return null
  return (
    <button type="button" role="switch" aria-checked={ctx.on} className="sw pk-crew" onClick={() => ctx.setOn(!ctx.on)}>
      <span className="pk-crew-knob" aria-hidden="true" />
      {label}
    </button>
  )
}

/** "Join the Crew" on the slim Member bar (owner 2026-12-17 02:23Z, "a Join Crew toggle / dropdown. When someone clicks
 *  that, it presents the Crew option, and encourages people to be a part of the cause", LIVE-4484): a button that opens
 *  the Crew panel under the bar and closes it again. */
export function CrewToggle({ label, controls }: { label: string; controls: string }) {
  const ctx = useContext(CrewContext)
  if (!ctx) return null
  return (
    <button
      type="button"
      className={ctx.on ? 'btn btn-ghost fq-iri-rim fc-crew-btn is-on' : 'btn btn-ghost fq-iri-rim fc-crew-btn'}
      aria-expanded={ctx.on}
      aria-controls={controls}
      onClick={() => ctx.setOn(!ctx.on)}
    >
      {label}
      <span className="fc-chev" aria-hidden="true" />
    </button>
  )
}

/** The Crew upgrade path on the Member step (owner 2026-12-17, "the Member needs a Crew upgrade path", LIVE-4480): a
 *  line under the Member button that turns Crew on, opens the Member step's card (where the Crew checkout lives) and
 *  brings it into view. With Crew already on, the same control just opens the card to pick an amount. */
export function CrewNudge({ label }: { label: string }) {
  const ctx = useContext(CrewContext)
  if (!ctx) return null
  const open = () => {
    ctx.setOn(true)
    const tab = document.querySelector<HTMLButtonElement>('.pl-step[data-step="member"]')
    tab?.click()
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    requestAnimationFrame(() => document.querySelector('.pl-detail')?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' }))
  }
  return (
    <button type="button" className="pk-nudge pl-up" onClick={open}>
      {label}
      <span aria-hidden="true"> →</span>
    </button>
  )
}
