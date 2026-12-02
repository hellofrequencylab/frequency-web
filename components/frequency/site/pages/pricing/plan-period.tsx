'use client'

// The Monthly / Yearly switch on the Frequency pricing page. It holds no prices: every plan card
// renders both figures at build time, each in a `data-period-show` span, and this island only writes
// `data-period` on its wrapper so the kit CSS shows the matching one. A labelled radiogroup, the same
// contract as the DAWN page's PricingIntervalScope. The page opens on Yearly while the Founding Year
// sells (owner 2026-12-02), and on Monthly otherwise.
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
export function PlanPeriodSwitch({ note }: { note: string }) {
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
            {p === 'month' ? 'Monthly' : 'Yearly'}
          </button>
        ))}
      </div>
      <p className="pb-period-note">{note}</p>
    </div>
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
