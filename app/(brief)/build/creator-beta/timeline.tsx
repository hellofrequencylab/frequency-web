'use client'

import { useState } from 'react'
import { Flag } from 'lucide-react'
import type { Plan } from './plan'

export function Timeline({ months }: { months: Plan['months'] }) {
  const [month, setMonth] = useState<number | null>(null)
  const count = month === null ? 13 : months[month].weeks.length
  return (
    <section id="timeline">
      <span className="cb-label">02 / January through March · Pacific time</span>
      <h2>Thirteen weeks <em>to launch.</em></h2>
      <div className="cb-picker" role="group" aria-label="Show weeks">
        {[...months.map(m => m.label), 'All weeks'].map((name, i) => {
          const value = i === months.length ? null : i
          return (
            <button key={name} type="button" aria-pressed={value === month} aria-controls="cb-weeks"
              onClick={() => setMonth(value)}>{name}</button>
          )
        })}
      </div>
      <span className="cb-sub" aria-live="polite">Showing {count} weeks. Open a week for responsibilities and the target.</span>
      <div id="cb-weeks">
        {months.map((m, index) => {
          const offset = months.slice(0, index).reduce((n, group) => n + group.weeks.length, 0)
          return (
            <div className="cb-month" key={m.label} hidden={month !== null && index !== month}>
              <div className="cb-month-intro">
                <span className="cb-label">{m.label}</span>
                <h3>{m.title}</h3>
                <p>{m.lead}</p>
              </div>
              <div className="cb-road">
                {m.weeks.map(([date, title, founder, operations, outcome], i) => (
                  <details key={date} open={i === 0}>
                    <summary>
                      <span className="cb-label">Week {String(i + offset + 1).padStart(2, '0')} · {date}</span>
                      <b>{title}</b>
                    </summary>
                    <dl>
                      <div><dt>Daniel</dt><dd>{founder}</dd></div>
                      <div><dt>Operations</dt><dd>{operations}</dd></div>
                      <div><dt>Target</dt><dd>{outcome}</dd></div>
                    </dl>
                  </details>
                ))}
                <div className="cb-gate"><span className="cb-label"><Flag size={15} aria-hidden="true" />Month-end decision</span><p>{m.gate}</p></div>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
