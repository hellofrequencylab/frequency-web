'use client'

import { useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { FqIcon } from '@/components/frequency/icon'
import { distanceKm } from '@/lib/distance'
import { getBrowserPosition } from '@/lib/geo-browser'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'

// THE MARKETPLACE GRID (design_handoff_marketplace_redesign §3). Every area draws its cards with the
// design system's `.fe` presentations: the standard card, the event poster and the spotlight. The
// tools row keeps the instant find (a local contains-match on each keystroke, no round trip), Near me
// (the browser's position, cards sorted by distance with the miles printed) and the Sort select.
// A spotlight leads a section only on the default view: no search, default sort, Near me off.
//
// The action pill never carries a number (requirement 8): Buy, Book, Message to buy, Sold out, View.

export interface FqGridItem {
  id: string
  href: string
  title: string
  /** "$34", "From $28", "On request". */
  price: string
  /** The meta line under the title ("★ 4.8 (26)", "Used", "1 room · shared bath"). Distance joins it. */
  sub: string | null
  image: string | null
  /** Searched by the find pill. */
  text: string
  /** The action pill's label. */
  cta: string
  /** `pa` for a checkout action (Buy, Book, Get tickets); outline otherwise. */
  tone?: 'pa' | 'out'
  /** A corner tag on the photo ("Sold out", "Unclaimed", "Only 3 left", "Founding"). */
  tag?: string | null
  /** Draw the tag's live dot (low stock). */
  live?: boolean
  /** "Product · Home", "0.6 mi away". */
  kicker?: string | null
  /** The one-line serif reason. Omitted when nothing backs it. */
  why?: string | null
  /** The serif note after the price ("a session", "a month", "all in"). */
  priceNote?: string | null
  seller?: { name: string; avatar?: string | null } | null
  /** Square media for products and Store goods; 4:3 otherwise. */
  square?: boolean
  soldOut?: boolean
  /** The About paragraph a spotlight shows. */
  about?: string | null
  /** An event poster's date block and venue line. */
  date?: { day: string; month: string } | null
  /** The seller's category, offered as a filter chip when two or more exist. */
  category?: string | null
  /** Price in cents for the price sorts; null/absent sinks to the end. */
  cents?: number | null
  /** ISO created time for Newest. */
  at?: string | null
  lat?: number | null
  lng?: number | null
  /** A control floated over the photo's corner (the Housing save button). */
  corner?: ReactNode
}

export interface FqGridSection {
  title?: string
  /** The serif note beside a section title. */
  note?: string
  seeAll?: string
  items: FqGridItem[]
  /** Lead with a spotlight (the first item) on the default view. */
  spotlight?: boolean
  /** Event posters instead of cards. */
  posters?: boolean
  /** The 300px column grid Classifieds uses. */
  wide?: boolean
  /** The spotlight's soft variant (the Store). */
  soft?: boolean
  /** A word the spotlight's kicker leads with ("Featured · Product · Home"). */
  spotLead?: string
}

type Sort = 'top' | 'new' | 'low' | 'high'
const SORTS: { key: Sort; label: string }[] = [
  { key: 'top', label: 'Top picks' },
  { key: 'new', label: 'Newest' },
  { key: 'low', label: 'Price low to high' },
  { key: 'high', label: 'Price high to low' },
]

function miles(km: number): string {
  const mi = km / 1.609344
  return mi < 10 ? `${mi.toFixed(1)} mi` : `${Math.round(mi)} mi`
}

const initialOf = (s: string) => s.trim().charAt(0).toUpperCase()

function Media({ i, className }: { i: FqGridItem; className: string }) {
  return (
    <div className={className}>
      {i.image ? (
        // eslint-disable-next-line @next/next/no-img-element -- a stored upload at its own size, never the paid optimizer (PERF-012)
        <img src={i.image} alt="" loading="lazy" decoding="async" />
      ) : (
        <span className="mk-initial" aria-hidden>
          {initialOf(i.title)}
        </span>
      )}
      {i.tag && <span className={i.live ? 'fe-tag live' : 'fe-tag'}>{i.tag}</span>}
      {i.date && (
        <span className="fe-date" aria-hidden>
          <b>{i.date.day}</b>
          <small>{i.date.month}</small>
        </span>
      )}
    </div>
  )
}

function Seller({ s }: { s: NonNullable<FqGridItem['seller']> }) {
  return (
    <span className="mk-seller">
      <span className="mk-av" style={s.avatar ? { backgroundImage: `url('${s.avatar}')` } : undefined} aria-hidden>
        {s.avatar ? null : initialOf(s.name)}
      </span>
      <span>{s.name}</span>
    </span>
  )
}

function Price({ i, big }: { i: FqGridItem; big?: boolean }) {
  return (
    <span className={!big && i.price.length > 7 ? 'fe-price long' : 'fe-price'}>
      {i.price}
      {i.priceNote && <small>{i.priceNote}</small>}
    </span>
  )
}

function Card({ i, meta }: { i: FqGridItem; meta: string | null }) {
  return (
    <article className="fe fe-card">
      <Link className="fe-link" href={i.href} aria-label={i.title} />
      <Media i={i} className={['fe-media', i.square ? 'sq' : '', i.soldOut ? 'out' : ''].filter(Boolean).join(' ')} />
      {i.corner}
      <div className="fe-body">
        {i.kicker && <span className="fe-k">{i.kicker}</span>}
        <h3 className="fe-t">{i.title}</h3>
        {meta && <span className="fe-m">{meta}</span>}
        {i.why && <span className="fe-why">{i.why}</span>}
        {i.seller && <Seller s={i.seller} />}
        <div className="fe-foot">
          <Price i={i} />
          <Link className={i.tone === 'pa' ? 'fe-act' : 'fe-act out'} href={i.href} tabIndex={-1}>
            {i.cta}
          </Link>
        </div>
      </div>
    </article>
  )
}

function Poster({ i, meta }: { i: FqGridItem; meta: string | null }) {
  return (
    <article className="fe fe-poster">
      <Link className="fe-link" href={i.href} aria-label={i.title} />
      <Media i={{ ...i, tag: i.seller?.name ?? i.tag }} className="fe-media" />
      <div className="fe-body">
        {i.kicker && <span className="fe-k">{i.kicker}</span>}
        <h3 className="fe-t">{i.title}</h3>
        {meta && <span className="fe-m">{meta}</span>}
        <div className="fe-foot">
          <Price i={i} />
          <Link className="fe-act" href={i.href} tabIndex={-1}>
            {i.cta}
          </Link>
        </div>
      </div>
    </article>
  )
}

function Spotlight({ i, meta, soft, lead }: { i: FqGridItem; meta: string | null; soft?: boolean; lead?: string }) {
  // The spotlight's pill leads with the price: it opens the listing, where the checkout sits.
  const priced = i.tone === 'pa' && /\$/.test(i.price)
  return (
    <article className={soft ? 'fe fe-spot soft' : 'fe fe-spot'}>
      <Link className="fe-link" href={i.href} aria-label={i.title} />
      <Media i={i} className={i.soldOut ? 'fe-media out' : 'fe-media'} />
      <div className="fe-body">
        {(lead || i.kicker) && <span className="fe-k">{[lead, i.kicker].filter(Boolean).join(' · ')}</span>}
        <h3 className="fe-t">{i.title}</h3>
        {meta && <span className="fe-m">{meta}</span>}
        {i.why && <span className="fe-why">{i.why}</span>}
        {i.about && <p className="fe-p">{i.about}</p>}
        {i.seller && <Seller s={i.seller} />}
        <div className="fe-foot">
          <Price i={i} big />
          <Link className={i.tone === 'pa' ? 'fe-act' : 'fe-act out'} href={i.href} tabIndex={-1}>
            {priced ? `${i.cta} · ${i.price.replace(/^From /, 'from ')}` : i.cta}
          </Link>
        </div>
      </div>
    </article>
  )
}

export function FqItemGrid({
  sections,
  placeholder,
  nearMe = false,
  before,
  categories: showCategories = true,
  tools = true,
}: {
  sections: FqGridSection[]
  placeholder: string
  /** Offer Near me (only where cards carry a point). */
  nearMe?: boolean
  /** Server-rendered filter chips that lead the tools row (group, kind, type). */
  before?: ReactNode
  /** Offer the category chip row when two or more categories exist. */
  categories?: boolean
  /** Draw the find, Near me and Sort row. Off on a Space Shop tab, which lists one seller's few items. */
  tools?: boolean
}) {
  const [query, setQuery] = useState('')
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [locating, setLocating] = useState(false)
  const [category, setCategory] = useState<string | null>(null)
  const [sort, setSort] = useState<Sort>('top')
  const q = query.trim().toLowerCase()
  const categories = useMemo(() => {
    const seen = new Map<string, number>()
    for (const s of sections) for (const i of s.items) if (i.category) seen.set(i.category, (seen.get(i.category) ?? 0) + 1)
    return [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c)
  }, [sections])
  const sortable = sections.some((s) => s.items.some((i) => i.cents != null || i.at))
  const defaultView = !q && !coords && !category && sort === 'top'

  const shown = useMemo(
    () =>
      sections.map((s) => {
        const matched = s.items.filter((i) => (!q || i.text.toLowerCase().includes(q)) && (!category || i.category === category))
        const rows = matched.map((i) => ({
          i,
          km: coords && i.lat != null && i.lng != null ? distanceKm(coords.lat, coords.lng, i.lat, i.lng) : null,
        }))
        if (coords) rows.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity))
        else if (sort === 'new') rows.sort((a, b) => (b.i.at ?? '').localeCompare(a.i.at ?? ''))
        else if (sort === 'low') rows.sort((a, b) => (a.i.cents ?? Infinity) - (b.i.cents ?? Infinity))
        else if (sort === 'high') rows.sort((a, b) => (b.i.cents ?? -1) - (a.i.cents ?? -1))
        return { ...s, rows }
      }),
    [sections, q, coords, category, sort],
  )
  const total = shown.reduce((n, s) => n + s.rows.length, 0)

  async function locate() {
    if (coords) {
      setCoords(null)
      return
    }
    setLocating(true)
    const pos = await getBrowserPosition()
    setLocating(false)
    if (pos) setCoords(pos)
  }
  const clear = () => {
    setQuery('')
    setCategory(null)
    setCoords(null)
    setSort('top')
  }
  const metaOf = (i: FqGridItem, km: number | null) => [i.sub, km != null ? miles(km) : null].filter(Boolean).join(' · ') || null

  return (
    <>
      {tools && (
      <div className="mk-tools">
        {before ?? <span />}
        <div className="mk-chips">
          <label className="mk-find">
            <FqIcon name="search" />
            <Input variant="seamless" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={placeholder} aria-label={placeholder} autoComplete="off" />
          </label>
          {nearMe && (
            <button type="button" className={coords ? 'chip on' : 'chip'} onClick={locate} disabled={locating} aria-pressed={!!coords}>
              <FqIcon name="pin" />
              {locating ? 'Locating' : coords ? 'Sorted by distance' : 'Near me'}
            </button>
          )}
          {sortable && (
            <Select
              className="mk-sort"
              wrapperClassName="mk-sort-wrap"
              aria-label="Sort"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as Sort)
                setCoords(null)
              }}
              options={SORTS.map((o) => ({ value: o.key, label: o.label }))}
            />
          )}
        </div>
      </div>
      )}

      {tools && showCategories && categories.length > 1 && (
        <div className="mk-chips mk-cats" role="group" aria-label="Category">
          {categories.map((c) => (
            <button key={c} type="button" className={category === c ? 'chip out on' : 'chip out'} aria-pressed={category === c} onClick={() => setCategory(category === c ? null : c)}>
              {c}
            </button>
          ))}
        </div>
      )}

      {total === 0 && !defaultView && (
        <div className="mk-empty">
          <p>{q ? `No matches for “${query}”.` : 'Nothing matches these filters.'}</p>
          <button type="button" className="chip" onClick={clear}>
            Clear filters
          </button>
        </div>
      )}

      <div className="mk-sections">
        {shown.map((s, si) => {
          if (s.rows.length === 0) return null
          const spot = s.spotlight && defaultView ? s.rows[0] : null
          const rest = spot ? s.rows.slice(1) : s.rows
          const gridClass = s.posters ? 'mk-grid posters' : spot && !s.posters ? 'mk-grid under' : s.wide ? 'mk-grid wide' : 'mk-grid'
          return (
            <section key={s.title ?? si} className="mk-sec" aria-label={s.title}>
              {s.title && (
                <div className="mk-sec-h">
                  <h2 className="mk-h2">{s.title}</h2>
                  {s.note && <span className="mk-note">{s.note}</span>}
                  {s.seeAll && (
                    <Link className="mk-seeall" href={s.seeAll}>
                      See all
                      <FqIcon name="arrow" />
                    </Link>
                  )}
                </div>
              )}
              {spot && <Spotlight i={spot.i} meta={metaOf(spot.i, spot.km)} soft={s.soft} lead={s.spotLead} />}
              {rest.length > 0 && (
                <div className={gridClass}>
                  {rest.map(({ i, km }) =>
                    s.posters ? <Poster key={i.id} i={i} meta={metaOf(i, km)} /> : <Card key={i.id} i={i} meta={metaOf(i, km)} />,
                  )}
                </div>
              )}
            </section>
          )
        })}
      </div>
    </>
  )
}
