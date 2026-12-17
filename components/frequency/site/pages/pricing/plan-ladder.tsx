'use client'

// THE PLAN LADDER at the top of /pricing (owner 2026-12-02, "This is a vibe. Build it", concept
// /mnt/project-files/strategy/pricing-evolution/pricing-ladder-concept.html). Four steps on one rising
// ladder, Member, Crew, Business and Collective, every price on screen at once; a tap on a step (or on an
// "I want to" chip) opens that plan's card under it. It replaces the scroll-locked walk-through: no
// scroll-jacking, no second Monthly / Yearly switch, no price of its own.
//
// This island holds ONE piece of state, the open step. Every price and every card is rendered on the
// server and passed in: the step prices carry `data-period-show` / `data-np-show` like the cards, so the
// page's one Monthly / Yearly switch and its Non Profit switch flip them with CSS. The cards are the
// panels, each in a server-rendered `role="tabpanel"` wrapper; the island writes `data-pick` and CSS
// shows the matching one (app/themes/frequency/site-pages-b.css, THE PLAN LADDER).

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ladderPanelId, ladderTabId, type LadderStepId } from './ladder-ids'

export interface LadderStep {
  id: LadderStepId
  /** The plan's name, as the card's heading says it. */
  name: string
  /** One line: the job the step does for a person. */
  job: string
  /** The chip that routes a person who is not sure ("I want to ..."). */
  want: string
  /** A second line under the name (the Member step's "Join The Crew" while the Crew switch is on). */
  tag?: ReactNode
  /** The step's price, server-rendered with its period and Non Profit variants. */
  price: ReactNode
  /** The tier hue, a token. */
  hue: string
  featured: boolean
  /** The step's own button under it (owner card 2026-12-16, "Plans first, offer band, no switch"): every plan can be
   *  acted on from the first screen. Server-rendered, so it carries its Non Profit and Crew variants. */
  go?: ReactNode
}

export function PlanLadder({
  steps,
  initial,
  between,
  children,
}: {
  steps: LadderStep[]
  initial: LadderStepId
  /** What stands between the steps and the open card (the Founding Year band while it sells). */
  between?: ReactNode
  children: ReactNode
}) {
  const [pick, setPick] = useState<LadderStepId>(initial)
  const tabs = useRef<Partial<Record<LadderStepId, HTMLButtonElement | null>>>({})
  const detail = useRef<HTMLDivElement>(null)

  // Back from the Crew sign-in code (`?crew=`, crew-checkout.tsx): the Member step is where the Crew card lives.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one read of the URL (outside React) on arrival
    if (new URLSearchParams(window.location.search).has('crew') && steps.some((s) => s.id === 'member')) setPick('member')
  }, [steps])

  // A chip answers a question, so it brings the answer into view (on a phone it sits under the ladder).
  const choose = (id: LadderStepId) => {
    setPick(id)
    const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    detail.current?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' })
  }

  // The tabs pattern: arrows move along the ladder, Home and End jump to its ends.
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = steps.findIndex((s) => s.id === pick)
    const to =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? Math.min(at + 1, steps.length - 1)
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? Math.max(at - 1, 0)
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? steps.length - 1
              : -1
    if (to < 0) return
    e.preventDefault()
    const next = steps[to]!.id
    setPick(next)
    tabs.current[next]?.focus()
  }

  return (
    <div className="pl" data-pick={pick}>
      <div className="pl-ask" role="group" aria-label="What do you want to do?">
        <span className="pl-ask-lead">I want to</span>
        {steps.map((s) => (
          <button key={s.id} type="button" className="pl-chip" aria-pressed={pick === s.id} onClick={() => choose(s.id)}>
            {s.want}
          </button>
        ))}
      </div>
      <div className="pl-steps" role="tablist" aria-label="Plans" onKeyDown={onKey}>
        {steps.map((s, i) => (
          <div key={s.id} className="pl-cell" data-step={s.id} role="presentation">
            <button
              ref={(el) => {
                tabs.current[s.id] = el
              }}
              type="button"
              role="tab"
              id={ladderTabId(s.id)}
              aria-controls={ladderPanelId(s.id)}
              aria-selected={pick === s.id}
              tabIndex={pick === s.id ? 0 : -1}
              className={s.featured ? 'pl-step is-feat' : 'pl-step'}
              data-step={s.id}
              style={{ '--fq-pc': s.hue } as React.CSSProperties}
              onClick={() => setPick(s.id)}
            >
              {s.featured && <span className="pl-flag">Recommended</span>}
              <span className="pl-rung">
                <span className="pl-dot" aria-hidden="true" />
                {`Step ${i + 1}`}
              </span>
              <b className="pl-name">{s.name}</b>
              {s.tag}
              <span className="pl-job">{s.job}</span>
              <span className="pl-price">{s.price}</span>
            </button>
            {s.go && <div className="pl-go">{s.go}</div>}
          </div>
        ))}
      </div>
      {between}
      <div className="pl-detail" ref={detail}>
        {children}
      </div>
    </div>
  )
}
