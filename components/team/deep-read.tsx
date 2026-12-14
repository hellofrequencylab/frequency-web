import { cn } from '@/lib/utils'

// THE DEEP READ, drawn (owner 2026-12-14): sections of short labelled sentences from lib/team/team-depth.ts.
// Core theme tokens only. Each section gets its own tint so a long read scans: strengths green, edges amber.

type Section = { key: string; title: string; items: { label: string; text: string }[] }

const TINT: Record<string, string> = {
  strengths: 'bg-success-bg',
  click: 'bg-success-bg',
  edges: 'bg-warning-bg',
  rub: 'bg-warning-bg',
  deal: 'bg-primary-bg',
}

export function DeepRead({ sections, className }: { sections: Section[]; className?: string }) {
  return (
    <div className={cn('grid gap-4 lg:grid-cols-2', className)}>
      {sections.map((s) => (
        <section key={s.key} aria-label={s.title} className={cn('rounded-card border border-border p-5', TINT[s.key] ?? 'bg-surface', s.key === 'deal' && 'lg:col-span-2')}>
          <h3 className="font-display text-body-lg text-text">{s.title}</h3>
          <dl className="mt-3 space-y-3">
            {s.items.map((i) => (
              <div key={`${i.label}:${i.text}`}>
                <dt className="text-meta font-semibold text-primary-strong">{i.label}</dt>
                <dd className="text-body-sm text-text">{i.text.charAt(0).toUpperCase() + i.text.slice(1)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  )
}
