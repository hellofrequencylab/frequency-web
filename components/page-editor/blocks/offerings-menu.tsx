import {
  formatServicePrice,
  formatServiceDuration,
  formatServiceDeposit,
  formatServicePackage,
  groupOfferings,
  type SpaceOffering,
} from '@/lib/spaces/profile-data'

// ─────────────────────────────────────────────────────────────────────────────
// OFFERINGS MENU -- the compact layout a long service list switches to (offeringsLayout, 6+ items).
// The salon / spa price-list pattern: one hairline row per service (name, length, one short line,
// price on the right), grouped under headings when the operator set a `group`, with jump chips when
// there is more than one group. Big cards stay for short lists (SpaceOfferingsBlock). Server-safe:
// no state, the jump chips are plain anchors. Styled with app tokens only (never theme CSS edits).
// ─────────────────────────────────────────────────────────────────────────────

type MenuItem = Partial<SpaceOffering> & { title?: string; blurb?: string }

export function OfferingsMenu({ items, ink }: { items: MenuItem[]; ink?: boolean }) {
  // Index every row once so the editor's element hooks (items.N) stay stable across groups.
  const indexed = items.map((o, i) => ({ ...o, __i: i }))
  const groups = groupOfferings(indexed)
  const grouped = groups.length > 1
  return (
    <div data-el="items" data-fq={ink ? undefined : 'offerings-menu'}>
      {grouped && (
        <nav aria-label="Jump to a group" className="mb-6 flex flex-wrap gap-2">
          {groups.map((g) => (
            <a
              key={g.key}
              href={`#offerings-${g.key}`}
              className={`inline-flex items-center gap-1.5 rounded-pill border px-3 py-1.5 text-body-sm font-semibold transition-colors ${
                ink ? 'border-on-ink/15 text-on-ink hover:bg-on-ink/10' : 'border-border bg-surface text-text hover:bg-primary-bg'
              }`}
            >
              {g.label}
              <span className={ink ? 'text-on-ink-muted' : 'text-subtle'}>{g.items.length}</span>
            </a>
          ))}
        </nav>
      )}
      {/* Columns, not a grid: a long group and a short one sit side by side without a hole under the short one. */}
      <div className={grouped ? 'gap-x-10 lg:columns-2' : ''}>
        {groups.map((g) => (
          <section key={g.key} id={grouped ? `offerings-${g.key}` : undefined} className={grouped ? 'mb-8 break-inside-avoid scroll-mt-36' : 'scroll-mt-36'} aria-label={g.label ?? undefined}>
            {grouped && (
              <h3 className={`font-section text-body-lg font-bold tracking-tight ${ink ? 'text-on-ink' : 'text-text'}`}>{g.label}</h3>
            )}
            <ul className={grouped ? 'mt-2' : 'grid gap-x-10 sm:grid-cols-2'}>
              {g.items.map((o) => (
                <MenuRow key={o.__i} item={o} index={o.__i} ink={ink} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}

function MenuRow({ item: o, index, ink }: { item: MenuItem; index: number; ink?: boolean }) {
  const price = formatServicePrice(o as SpaceOffering)
  const meta = [
    formatServiceDuration(o.durationMinutes),
    formatServicePackage(o as SpaceOffering),
    formatServiceDeposit(o as SpaceOffering),
  ].filter(Boolean)
  return (
    <li
      data-el={`items.${index}`}
      data-fq={ink ? undefined : 'offering-row'}
      className={`flex items-start justify-between gap-4 border-b py-4 ${ink ? 'border-on-ink/10' : 'border-border'}`}
    >
      <div className="min-w-0">
        {o.title && <p className={`text-body font-bold tracking-tight ${ink ? 'text-on-ink' : 'text-text'}`}>{o.title}</p>}
        {meta.length > 0 && (
          <p className={`mt-0.5 text-meta font-medium ${ink ? 'text-on-ink-muted' : 'text-subtle'}`}>{meta.join(' · ')}</p>
        )}
        {o.blurb && (
          <p className={`mt-1 line-clamp-2 text-body-sm leading-relaxed ${ink ? 'text-on-ink-muted' : 'text-muted'}`} title={o.blurb}>
            {o.blurb}
          </p>
        )}
      </div>
      {price && (
        <span className={`shrink-0 whitespace-nowrap text-body font-semibold tabular-nums ${ink ? 'text-on-ink' : 'text-text'}`}>{price}</span>
      )}
    </li>
  )
}
