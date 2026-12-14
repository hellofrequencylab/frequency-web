import { cn } from '@/lib/utils'

// THE DEEP READ, drawn (owner 2026-12-14): sections of short labelled sentences from lib/team/team-depth.ts.
// Core theme tokens only. Each section gets its own tint so a long read scans: strengths green, edges amber.
// Each line leads with what it means; the chart placement it comes from sits beside it, small. A long section
// shows its strongest lines and folds the rest under "more".

type Item = { label: string; text: string; source?: string }
type Section = { key: string; title: string; items: Item[]; lead?: number }

const TINT: Record<string, string> = {
  strengths: 'bg-success-bg',
  click: 'bg-success-bg',
  edges: 'bg-warning-bg',
  rub: 'bg-warning-bg',
  deal: 'bg-primary-bg',
}

/** Your own read says "you", not "they" (owner 2026-12-14: the page talked about him in the third person). */
export function toSecondPerson(text: string): string {
  return text
    .replace(/\bthemselves\b/g, 'yourself')
    .replace(/\bthey are\b/g, 'you are')
    .replace(/\bthey have\b/g, 'you have')
    .replace(/\bThey\b/g, 'You')
    .replace(/\bthey\b/g, 'you')
    .replace(/\btheir\b/g, 'your')
    .replace(/\bthem\b/g, 'you')
}

const sentence = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

function Lines({ items, self }: { items: Item[]; self: boolean }) {
  const say = (t: string) => sentence(self ? toSecondPerson(t) : t)
  return (
    <dl className="space-y-3">
      {items.map((i) => (
        <div key={`${i.label}:${i.text}`}>
          <dt className="text-meta font-semibold text-primary-strong">
            {self ? toSecondPerson(i.label) : i.label}
            {i.source ? <span className="font-normal text-muted"> · {i.source}</span> : null}
          </dt>
          <dd className="text-body-sm text-text">{say(i.text)}</dd>
        </div>
      ))}
    </dl>
  )
}

export function DeepRead({ sections, className, self = false }: { sections: Section[]; className?: string; self?: boolean }) {
  return (
    <div className={cn('grid items-start gap-4 lg:grid-cols-2', className)}>
      {sections.map((s) => {
        const shown = s.lead ? s.items.slice(0, s.lead) : s.items
        const more = s.lead ? s.items.slice(s.lead) : []
        return (
          <section key={s.key} aria-label={s.title} className={cn('rounded-card border border-border p-5', TINT[s.key] ?? 'bg-surface', s.key === 'deal' && 'lg:col-span-2')}>
            <h3 className="font-display text-body-lg text-text">{self ? toSecondPerson(s.title) : s.title}</h3>
            <div className="mt-3">
              <Lines items={shown} self={self} />
            </div>
            {more.length > 0 && (
              <details className="mt-3">
                <summary className="cursor-pointer text-body-sm font-semibold text-primary-strong">{more.length} more</summary>
                <div className="mt-3">
                  <Lines items={more} self={self} />
                </div>
              </details>
            )}
          </section>
        )
      })}
    </div>
  )
}
