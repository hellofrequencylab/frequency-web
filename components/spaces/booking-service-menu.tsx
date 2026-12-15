'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Clock, MapPin } from 'lucide-react'
import type { ServiceType } from '@/lib/spaces/booking'
import { durationLabel, whereLabel } from '@/lib/spaces/booking-format'
import { servicePriceLabel } from '@/lib/spaces/booking-terms'
import { cn } from '@/lib/utils'

// THE GROUPED SERVICE MENU (LIVE-3917, owner 2026-12-15 "make this not suck"). A Space with two or more service
// groups reads like a printed spa menu, not a wall of boxes: each group is a numbered section, each service one
// row (name, then length and where, a dotted leader, the price, an arrow that slides in on hover). A rail beside
// the menu lists the groups and follows the reader as they scroll (a sticky row of chips on a phone). A free
// service with no group (a consultation) leads the page as the first step, so a visitor who does not know what to
// book has an obvious way in. Clicking a row picks the service, as the cards did. Tokens only; the house skins
// (Shear) dress it through the data-* hooks.

export type ServiceGroup = { id: string; name: string; services: ServiceType[] }

export function ServiceMenu({
  groups,
  lead,
  onPick,
}: {
  groups: ServiceGroup[]
  /** Free, ungrouped services shown first as the way in (a consultation). */
  lead: ServiceType[]
  onPick: (service: ServiceType) => void
}) {
  const [active, setActive] = useState<string>(groups[0]?.id ?? '')
  const sections = useRef<Map<string, HTMLElement>>(new Map())

  // Follow the reader: the group whose heading most recently crossed the upper third is the current one.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const seen = new Map<string, boolean>()
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set((e.target as HTMLElement).id, e.isIntersecting)
        const first = groups.find((g) => seen.get(g.id))
        if (first) setActive(first.id)
      },
      { rootMargin: '-20% 0px -65% 0px' },
    )
    for (const el of sections.current.values()) io.observe(el)
    return () => io.disconnect()
  }, [groups])

  // On a phone the rail is a sideways row of chips: keep the current one in view as the reader moves.
  const rail = useRef<HTMLUListElement>(null)
  useEffect(() => {
    const list = rail.current
    const chip = list?.querySelector<HTMLElement>('[aria-current]')
    if (!list || !chip || list.scrollWidth <= list.clientWidth) return
    list.scrollTo({ left: chip.offsetLeft - list.clientWidth / 2 + chip.offsetWidth / 2, behavior: 'smooth' })
  }, [active])

  return (
    <div className="space-y-10" data-book-menu>
      {lead.length > 0 && (
        <div className="space-y-3" data-book-lead>
          {lead.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onPick(s)}
              data-service-card
              data-book-lead-card
              className="group flex w-full flex-col gap-4 rounded-card border border-border bg-surface p-6 text-left lift-1 transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:flex-row sm:items-center sm:justify-between sm:p-7"
            >
              <span className="min-w-0 space-y-1.5">
                <span className="eyebrow block text-muted" data-book-lead-kicker>
                  Not sure where to start?
                </span>
                <span className="block font-section text-display-h3 font-bold tracking-tight text-text" data-service-name>
                  {s.name}
                </span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-muted">
                  <span className="inline-flex items-center gap-1.5" data-service-length>
                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    {durationLabel(s.durationMinutes)}
                  </span>
                  {s.description ? <span data-service-note>{s.description}</span> : null}
                </span>
              </span>
              <span
                className="inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-pill bg-primary px-5 text-body-sm font-semibold text-on-primary transition-colors group-hover:bg-primary-hover sm:self-center"
                data-book-lead-go
              >
                Pick a time
                <ArrowRight className="h-4 w-4" aria-hidden />
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="lg:grid lg:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] lg:gap-14">
        <nav aria-label="Service groups" data-service-groups-nav className="sticky top-20 z-10 -mx-1 mb-8 lg:top-28 lg:mx-0 lg:mb-0 lg:self-start">
          <ul ref={rail} className="relative flex gap-2 overflow-x-auto px-1 py-2 [scrollbar-width:none] lg:flex-col lg:gap-0 lg:overflow-visible lg:p-0">
            {groups.map((g, i) => (
              <li key={g.id} className="shrink-0">
                <a
                  href={`#${g.id}`}
                  aria-current={active === g.id ? 'true' : undefined}
                  data-book-nav-link
                  className={cn(
                    'inline-flex min-h-9 items-center gap-2 rounded-pill border border-border bg-surface px-3.5 text-meta font-semibold text-text transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    'lg:flex lg:min-h-10 lg:w-full lg:rounded-none lg:border-0 lg:border-l-2 lg:border-border lg:bg-transparent lg:px-4',
                    active === g.id && 'border-primary text-primary-strong lg:border-primary',
                  )}
                >
                  <span className="hidden text-2xs tabular-nums text-muted lg:inline" aria-hidden>
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  {g.name}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="space-y-14">
          {groups.map((g, i) => (
            <section
              key={g.id}
              id={g.id}
              ref={(el) => {
                if (el) sections.current.set(g.id, el)
                else sections.current.delete(g.id)
              }}
              aria-labelledby={`${g.id}-name`}
              className="scroll-mt-36 lg:scroll-mt-28"
              data-service-group
            >
              <header className="mb-2 flex items-end justify-between gap-4 border-b border-border-strong pb-3" data-service-group-head>
                <h2 id={`${g.id}-name`} className="flex items-baseline gap-3 font-section text-display-h3 font-bold tracking-tight text-text" data-service-group-name>
                  <span className="text-meta font-semibold tabular-nums text-muted" data-service-group-num aria-hidden>
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  {g.name}
                </h2>
                <span className="shrink-0 pb-1 text-meta text-muted" data-service-group-count>
                  {g.services.length} {g.services.length === 1 ? 'service' : 'services'}
                </span>
              </header>
              <ul className="divide-y divide-border">
                {g.services.map((s) => (
                  <li key={s.id}>
                    <ServiceRow service={s} onPick={onPick} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}

function ServiceRow({ service, onPick }: { service: ServiceType; onPick: (service: ServiceType) => void }) {
  const price = servicePriceLabel(service)
  return (
    <button
      type="button"
      onClick={() => onPick(service)}
      data-service-card
      data-service-row
      className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-control px-2 py-4 text-left transition-colors hover:bg-text/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:grid-cols-[auto_minmax(2rem,1fr)_auto] sm:px-3"
    >
      <span className="min-w-0 space-y-1">
        <span className="block font-section text-card-title font-bold tracking-tight text-text" data-service-name>
          {service.name}
        </span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-meta text-muted">
          <span className="inline-flex items-center gap-1.5 font-semibold" data-service-length>
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {durationLabel(service.durationMinutes)}
          </span>
          {service.location ? (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {whereLabel(service.location)}
            </span>
          ) : null}
          {service.description ? <span data-service-note>{service.description}</span> : null}
        </span>
      </span>
      <span aria-hidden className="hidden h-px self-center border-b border-dotted border-border-strong sm:block" data-service-leader />
      <span className="flex items-center gap-3 justify-self-end">
        {price ? (
          <span className="text-body font-semibold tabular-nums text-text" data-service-price>
            {price}
          </span>
        ) : null}
        <ArrowRight
          className="h-4 w-4 shrink-0 text-muted transition-transform motion-reduce:transition-none group-hover:translate-x-1 group-hover:text-primary-strong"
          aria-hidden
          data-service-go
        />
      </span>
    </button>
  )
}
