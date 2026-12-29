/* eslint-disable @next/next/no-img-element -- PERF-012: stored uploads never go through /_next/image */
import { Fragment, useId, type CSSProperties, type ReactNode } from 'react'
import { TravelLetterForm } from '@/components/sites/travel-forms'
import { TRAVEL_MARK_NAMES, TravelIcon, TravelMark, type TravelIconName } from '@/components/sites/travel-marks'
import { layoutDefault, layoutField } from '@/lib/page-editor/layout'
import type { ComponentConfig } from '@/lib/page-editor/types'
import type { SiteLinkMap } from '@/lib/sites/house-theme'
import { siteToday, storedWallClock } from '@/lib/sites/site-events'
import { readTravelLive, type TravelLiveTrip, type TravelStatus } from '@/lib/sites/travel-live'
import { tripPageHref } from '@/lib/sites/travel-trip-page'
import type { SpaceTeamMember } from '@/lib/spaces/content-data'
import { LINK_HINT, area, arr, cls, hrefOf, image, img, layoutOf, rel, str, text, type Common, type Props } from './midnight'
import { MONTHS, eventHref, spaceOf } from './network-kit'
import { slugify } from '@/lib/utils'

// ── The Travel block family's shared parts (LIVE-3231) ──────────────────────────────────────────────────────────────────────
// The atoms the design export's ui_kits/site/blocks.js builds every block from (ph, postcard, stamp, avatar, head, sec, the status
// chips, the ticket stub, the trip card, the poster ticket, the rotating seal, the ticker, the empty state), in the export's markup
// class for class, plus the readers that turn the Space's own rows into the shapes those atoms draw. The export's `Sample` labels
// are not here: nothing in this family prints one, and no price is ever typed (it comes from a ticket tier or a product, or the
// line is not drawn). Server Components; the forms and the header's two bits of state live in components/sites/travel-forms.tsx.

export const Ic = TravelIcon
export const Mark = TravelMark

/** "24,34,1.5": where a photo sits in its frame (left %, top %) and how far it is zoomed (the export's `name@x,y,scale`). A plain
 *  CSS position ("50% 30%", an event cover's focal point) is read as the position alone. */
function cropStyle(crop: string): CSSProperties | undefined {
  if (!crop) return undefined
  const [x, y, z] = crop.split(',').map((n) => Number(n.trim()))
  if (!Number.isFinite(x) || !Number.isFinite(y)) return /^[\d.]+% [\d.]+%$/.test(crop) ? { objectPosition: crop } : undefined
  return { objectPosition: `${x}% ${y}%`, transform: `scale(${Number.isFinite(z) ? z : 1})`, transformOrigin: `${x}% ${y}%` }
}

/** The export's ph(): a photo in its frame, or the "owner photo goes here" frame when there is none. */
export function Ph({ src, ratio, alt = '', crop = '', className, el }: { src: string | null; ratio?: string; alt?: string; crop?: string; className?: string; el?: string }) {
  if (!src)
    return (
      <figure className={cls('tv-ph tv-ph--empty', ratio && `tv-ph--${ratio}`, className)} data-el={el}>
        <Mark name="compass" size={36} />
        <span>Owner photo goes here</span>
      </figure>
    )
  return (
    <figure className={cls('tv-ph', ratio && `tv-ph--${ratio}`, className)} data-el={el}>
      <img src={src} alt={alt} loading="lazy" style={cropStyle(crop)} />
    </figure>
  )
}

export function Postcard({ src, crop, caption, el }: { src: string | null; crop?: string; caption?: string; el?: string }) {
  return (
    <figure className="tv-postcard" data-el={el}>
      <Ph src={src} ratio="32" crop={crop} alt={caption} />
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  )
}

export function Stamp({ mon, day, yr, className }: { mon: string; day: string; yr?: string; className?: string }) {
  return (
    <span className={cls('tv-stamp', className)} aria-hidden="true">
      <span>{mon}</span>
      <b>{day}</b>
      {yr && <span>{yr}</span>}
    </span>
  )
}

export function Avatar({ init, className, photo, crop }: { init: string; className?: string; photo?: string | null; crop?: string }) {
  return (
    <span className={cls('tv-avatar', className)} aria-hidden="true">
      {photo ? <img src={photo} alt="" style={cropStyle(crop ?? '')} /> : init}
    </span>
  )
}

/** The export's head(): the small accent label, the heading, a lead, and an optional action beside them. */
export function Head({ label, title, lead, extra, flush = false }: { label?: string; title: string; lead?: string; extra?: ReactNode; flush?: boolean }) {
  return (
    <header className={cls('tv-head', !!extra && 'tv-head--row')} style={flush ? { margin: 0 } : undefined} data-el-group>
      <div className="tv-stack" style={{ gap: '12px' }} data-el-group>
        {label && <span className="tv-label tv-label--accent" data-el="label">{label}</span>}
        <h2 data-el="title">{title}</h2>
        {lead && <p className="tv-lead" data-el="lead">{lead}</p>}
      </div>
      {extra}
    </header>
  )
}

/** The export's sec(): a section on the canvas ground, or the sunken one, and its wrap (the block's one layout root). */
export function Sec({ id, kind, pad, vis, children }: { id?: string; kind?: 'sunken' | 'tight'; pad?: string; vis?: string; children: ReactNode }) {
  return (
    <section id={id} className={cls('tv-sec', kind && `tv-sec--${kind}`, pad, vis)} data-ground={kind === 'sunken' ? 'sunken' : 'canvas'}>
      <div className="tv-wrap" data-el-root>{children}</div>
    </section>
  )
}

/** A button that is a link, through the site's link map. No label, or nowhere honest to go, draws nothing. */
export function Btn({ label, href, metadata, className, icon, iconFirst = false, off = false, style, el }: { label: string; href: string; metadata?: Props; className?: string; icon?: TravelIconName; iconFirst?: boolean; off?: boolean; style?: CSSProperties; el?: string }) {
  const to = label ? hrefOf(href, metadata) : null
  if (!to) return null
  return (
    <a className={cls('tv-btn', className)} href={to} {...rel(to)} aria-disabled={off || undefined} style={style} data-el={el}>
      {icon && iconFirst && <Ic name={icon} />}
      {label}
      {icon && !iconFirst && <Ic name={icon} />}
    </a>
  )
}

/** A card that is a link when it has somewhere to go. */
export function Tap({ to, className, children, el }: { to: string | null; className: string; children: ReactNode; el?: string }) {
  return to ? <a className={className} href={to} {...rel(to)} data-el={el}>{children}</a> : <div className={className} data-el={el}>{children}</div>
}

/** The export's seal(): words set round a ring with a mark in the middle. It turns once a minute, never under reduced motion. */
export function Seal({ text, mark = 'compass', size = 132 }: { text: string; mark?: string; size?: number }) {
  const id = `tvsl${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  if (!text) return null
  return (
    <span className="tv-rseal" style={{ width: `${size}px` }} aria-hidden="true">
      <svg viewBox="0 0 120 120">
        <defs>
          <path id={id} d="M60 60m-44 0a44 44 0 1 1 88 0a44 44 0 1 1-88 0" />
        </defs>
        <circle cx="60" cy="60" r="58" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="60" cy="60" r="33" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="2 3" />
        <text>
          <textPath href={`#${id}`} startOffset="0">{text}</textPath>
        </text>
      </svg>
      <Mark name={mark} size={34} />
    </span>
  )
}

/** The export's ticker(): a drifting line of short phrases, each followed by the sun mark. Decoration. */
export function Ticker({ items }: { items: string[] }) {
  if (items.length === 0) return null
  const row = (
    <span className="tv-ticker__row">
      {items.map((x, i) => (
        <Fragment key={i}>
          <span>{x}</span>
          <Mark name="sun" size={18} />
        </Fragment>
      ))}
    </span>
  )
  return <div className="tv-ticker" aria-hidden="true">{row}{row}</div>
}

/** The export's bandItem(): a mark, a heading and a line. */
export function BandItem({ mark, title, body, el }: { mark: string; title: string; body: string; el?: string }) {
  return (
    <div data-el={el}>
      <span className="tv-band__ic"><Mark name={mark} size={30} /></span>
      <h3>{title}</h3>
      <p className="tv-small">{body}</p>
    </div>
  )
}

/** The export's letterForm(): the letter sign-up and its one small promise. `anchor` gives the form the page's #letter. */
export function LetterForm({ metadata, anchor = false }: { metadata?: Props; anchor?: boolean }) {
  return <TravelLetterForm slug={slugOf(metadata)} anchor={anchor} placeholder="you@example.com" buttonLabel="Get the letter" note="One letter a month. New dates first. Leave whenever you like." done="You are on the list." />
}

/** The export's empty(): the compass, a heading, a line, and the letter sign-up where the export gives one. */
export function Empty({ title, text, letter = false, metadata }: { title: string; text: string; letter?: boolean; metadata?: Props }) {
  return (
    <div className="tv-empty" data-el="empty">
      <Mark name="compass" size={32} />
      <h3>{title}</h3>
      <p>{text}</p>
      {letter && <div style={{ width: '100%' }}><LetterForm metadata={metadata} /></div>}
    </div>
  )
}

// ── Trips: the Space's own events ───────────────────────────────────────────────────────────────────────────────────────────

/** One trip as the atoms draw it. `left`, `group` and `from` are null or '' when the Space's rows do not say, and the line that
 *  would print them is then not drawn. */
export interface Trip {
  id: string
  title: string
  place: string
  season: string
  mon: string
  day: string
  yr: string
  dates: string
  /** The dates without the year, for a ticket stub. */
  short: string
  days: number
  group: number | null
  left: number | null
  from: string
  status: TravelStatus
  photo: string | null
  crop: string
  line: string
  href: string | null
}

const SEASONS = ['Winter', 'Winter', 'Spring', 'Spring', 'Spring', 'Summer', 'Summer', 'Summer', 'Autumn', 'Autumn', 'Autumn', 'Winter']
const isTrip = (e: unknown): e is TravelLiveTrip => !!e && typeof (e as TravelLiveTrip).id === 'string' && typeof (e as TravelLiveTrip).title === 'string' && typeof (e as TravelLiveTrip).startsAt === 'string'
const dayCount = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`

function toTrip(e: TravelLiveTrip, today: string, metadata: Props | undefined): Trip | null {
  const s = storedWallClock(e.startsAt)
  if (!s) return null
  const end = storedWallClock(e.endsAt ?? null)
  const sameDay = !end || end.toISOString().slice(0, 10) === s.toISOString().slice(0, 10)
  const a = `${MONTHS[s.getUTCMonth()]} ${s.getUTCDate()}`
  const b = !end || sameDay ? '' : end.getUTCMonth() === s.getUTCMonth() && end.getUTCFullYear() === s.getUTCFullYear() ? String(end.getUTCDate()) : `${MONTHS[end.getUTCMonth()]} ${end.getUTCDate()}`
  const short = b ? `${a} to ${b}` : a
  const yr = String((end ?? s).getUTCFullYear())
  const group = typeof e.capacity === 'number' && e.capacity > 0 ? e.capacity : null
  const left = typeof e.left === 'number' ? Math.max(e.left, 0) : group !== null && typeof e.going === 'number' ? Math.max(group - e.going, 0) : null
  const past = e.startsAt.slice(0, 10) < today
  const status: TravelStatus = past ? 'past' : e.status ?? (left === 0 ? 'soldout' : left !== null && left <= 2 ? 'few' : 'open')
  return {
    id: e.id,
    title: e.title.trim(),
    place: (e.location ?? '').trim(),
    season: `${SEASONS[s.getUTCMonth()]} ${s.getUTCFullYear()}`,
    mon: MONTHS[s.getUTCMonth()],
    day: String(s.getUTCDate()).padStart(2, '0'),
    yr: String(s.getUTCFullYear()),
    dates: `${short}, ${yr}`,
    short,
    days: end ? Math.max(Math.round((Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()) - Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate())) / 86400000) + 1, 1) : 1,
    group,
    left,
    from: (e.priceLabel ?? '').replace(/^from\s+/i, '').trim(),
    status,
    photo: img(e.coverUrl ?? ''),
    crop: e.coverFocus ?? '',
    line: (e.description ?? '').split(/\r?\n/)[0].trim(),
    // An upcoming trip opens its own page on a Travel site that has one (LIVE-4910); a past trip keeps the plain event page.
    href: e.slug ? (past ? eventHref({ id: e.id, slug: e.slug, title: e.title, startsAt: e.startsAt }, metadata) : tripPageHref(e.slug, metadata?.links as SiteLinkMap | undefined, eventHref({ id: e.id, slug: e.slug, title: e.title, startsAt: e.startsAt }, metadata))) : null,
  }
}

/** The Space's trips: the travel bag's when the render attached one, else its upcoming events. Soonest first; past newest first. */
export function tripsOf(metadata: Props | undefined, now: Date): { next: Trip[]; past: Trip[] } {
  const live = readTravelLive(metadata?.space)
  const today = siteToday(now)
  const raw = Array.isArray(live?.trips) ? live.trips : spaceOf(metadata)?.events
  const rows = (Array.isArray(raw) ? raw : []).filter(isTrip).filter((e) => !e.isCancelled)
  const gone = (Array.isArray(live?.past) ? live.past.filter(isTrip) : rows.filter((e) => e.startsAt.slice(0, 10) < today)).map((e) => ({ ...e, status: 'past' as const }))
  const trips = (list: TravelLiveTrip[]) => list.map((e) => toTrip(e, today, metadata)).filter((t): t is Trip => !!t && t.title !== '')
  const next = trips(rows.filter((e) => e.startsAt.slice(0, 10) >= today).sort((x, y) => x.startsAt.localeCompare(y.startsAt)))
  // A trip's own page (LIVE-4910) leads with the trip in the address, so every block that draws "the trip" draws that one.
  const at = typeof live?.focus === 'string' ? next.findIndex((t) => t.id === live.focus) : -1
  return {
    next: at > 0 ? [next[at]!, ...next.slice(0, at), ...next.slice(at + 1)] : next,
    past: trips(gone.sort((x, y) => y.startsAt.localeCompare(x.startsAt))).map((t) => ({ ...t, status: 'past' as const })),
  }
}

/** The export's STATUS chips. An open trip with no counts on its rows prints no chip (a count is never invented). */
export function StatusChip({ t }: { t: { status: TravelStatus; left: number | null; group: number | null } }) {
  if (t.status === 'soldout') return <span className="tv-chip tv-chip--out">Sold out, waitlist open</span>
  if (t.status === 'closed') return <span className="tv-chip tv-chip--closed">Sales closed</span>
  if (t.status === 'past') return <span className="tv-chip tv-chip--past">Past trip</span>
  if (t.left === null) return null
  if (t.status === 'few') return <span className="tv-chip tv-chip--few"><Ic name="clock" />{t.left === 1 ? '1 spot left' : `${t.left} spots left`}</span>
  return t.group === null ? null : <span className="tv-chip"><Ic name="circle" />{t.left} of {t.group} spots left</span>
}

export const TRIP_CTA: Record<TravelStatus, string> = { open: 'See the trip', few: 'See the trip', soldout: 'Join the waitlist', closed: 'Sales closed', past: 'See the photos' }

/** The export's stub(): the perforated facts under a ticket. A fact the rows do not hold is not drawn. */
function Stub({ t }: { t: Trip }) {
  const past = t.status === 'past'
  return (
    <dl className="tv-stub tv-perf" style={{ margin: 0 }}>
      <div><dt><Ic name="event" />Dates</dt><dd>{t.short}</dd></div>
      {t.group !== null && <div><dt><Ic name="circle" />Group</dt><dd>{past ? `${t.group} went` : `Up to ${t.group}`}</dd></div>}
      {past ? <div><dt><Ic name="clock" />Days</dt><dd>{t.days}</dd></div> : t.from && <div><dt><Ic name="ticket" />From</dt><dd>{t.from}</dd></div>}
    </dl>
  )
}

/** The export's tripCard(). */
export function TripCard({ t, el }: { t: Trip; el?: string }) {
  return (
    <Tap to={t.href} className={cls('tv-card tv-trip', t.status === 'past' && 'tv-trip--past')} el={el}>
      <Ph src={t.photo} ratio="43" crop={t.crop} alt={t.title} />
      <span className="tv-trip__chip"><StatusChip t={t} /></span>
      <div className="tv-trip__body">
        <span className="tv-label">{t.place && <><Ic name="pin" />{t.place}<i className="tv-dot" /></>}{dayCount(t.days)}</span>
        <h3>{t.title}</h3>
        {t.line && <p className="tv-small tv-muted">{t.line}</p>}
      </div>
      <Stub t={t} />
    </Tap>
  )
}

/** "No. 001": a ticket number read from the trip's place in the list, never typed. */
export const ticketNo = (i: number) => `No. ${String(i + 1).padStart(3, '0')}`

/** The export's poster(): the tall ticket of the rail, the timeline and the past strip. */
export function Poster({ t, i, el }: { t: Trip; i: number; el?: string }) {
  const past = t.status === 'past'
  return (
    <Tap to={t.href} className={cls('tv-poster tv-poster--ticket', past && 'tv-trip--past')} el={el}>
      <Ph src={t.photo} ratio="45" crop={t.crop} alt={t.title} />
      <span className="tv-poster__chip"><StatusChip t={t} /></span>
      <span className="tv-poster__no">{ticketNo(i)}</span>
      <span className="tv-poster__txt">
        <small>{[t.place, dayCount(t.days)].filter(Boolean).join(' · ')}</small>
        <b>{t.title}</b>
      </span>
      <span className="tv-poster__stub">
        <span><small>Dates</small><b>{t.short}</b></span>
        {(t.from || t.group !== null) && <span><small>{t.from ? 'From' : 'Group'}</small><b>{t.from ? t.from : `${t.group} went`}</b></span>}
        <Ic name="arrow" />
      </span>
    </Tap>
  )
}

// ── People: the Space's team ────────────────────────────────────────────────────────────────────────────────────────────────

export interface Host {
  name: string
  role: string
  init: string
  photo: string | null
  bio: string
  guide: boolean
}

/** The hosts: the Space's team, each wearing the role, line and local-guide mark the owner wrote beside the same name; with no
 *  team on the bag, the people the owner wrote. None of either draws nothing. */
export function hostsOf(written: unknown, metadata: Props | undefined): Host[] {
  const own = arr(written).filter((r) => str(r.name))
  const team = ((metadata?.space as { team?: SpaceTeamMember[] } | undefined)?.team ?? []).filter((m) => m.name?.trim())
  const init = (name: string) => name.trim().charAt(0).toUpperCase()
  if (team.length)
    return team.map((m) => {
      const mine = own.find((r) => str(r.name).toLowerCase() === m.name.trim().toLowerCase())
      return { name: m.name.trim(), role: str(mine?.role) || 'Host', init: init(m.name), photo: img(m.avatarUrl ?? '') || img(mine?.image), bio: str(mine?.bio), guide: mine?.guide === true }
    })
  return own.map((r) => ({ name: str(r.name), role: str(r.role) || 'Host', init: init(str(r.name)), photo: img(r.image), bio: str(r.bio), guide: r.guide === true }))
}

/** "Marisol, Dev and Tomás". */
export const namesOf = (hosts: Host[]) => hosts.map((h) => h.name).join(', ').replace(/, ([^,]*)$/, ' and $1')

/** The Space's name as the chrome prints it: its own name when the page knows it, else the name the owner typed. */
export const siteName = (p: Props, metadata: Props | undefined): string => str((metadata?.space as { identity?: { name?: string } } | undefined)?.identity?.name) || str(p.name)

/** The page's one h1. Under the Space chrome the chrome already holds it, so the headline steps down to an h2 that keeps the size. */
export function PageTitle({ metadata, children, style, el }: { metadata?: Props; children: ReactNode; style?: CSSProperties; el?: string }) {
  return metadata?.titleOwned === true ? <h2 data-page-title="" style={style} data-el={el}>{children}</h2> : <h1 style={style} data-el={el}>{children}</h1>
}

/** The faces and "Hosted by" line under a hero. No hosts, no line. */
export function Who({ hosts, line, el = 'hosts' }: { hosts: Host[]; line?: string; el?: string }) {
  if (hosts.length === 0) return null
  return (
    <div className="tv-hero__who" data-el={el}>
      <span className="tv-faces">
        {hosts.map((h, i) => (
          <Avatar key={i} init={h.init} className={cls('tv-avatar--sm', h.guide && 'tv-avatar--gold')} photo={h.photo} />
        ))}
      </span>
      <span className="tv-small">{line ?? `Hosted by ${namesOf(hosts)}`}</span>
    </div>
  )
}

export const slugOf = (metadata: Props | undefined): string | null => (metadata?.links as SiteLinkMap | undefined)?.slug ?? null

// ── Registry helpers ────────────────────────────────────────────────────────────────────────────────────────────────────────

export const CROP_HINT = 'Left %, top %, zoom. Like 24,34,1.5. Leave empty to centre the photo.'
export const variantField = (options: readonly string[]) =>
  ({ type: 'select', label: 'Layout', options: options.map((value) => ({ label: value.charAt(0).toUpperCase() + value.slice(1).replace(/-/g, ' '), value })) }) as const
export const rows = (fields: Record<string, unknown>, label = 'Rows') =>
  ({ type: 'array', label, arrayFields: fields, getItemSummary: (it: Props) => str(it.title) || str(it.name) || str(it.question) || str(it.who) || str(it.caption) || 'Row' }) as const
export const markField = { type: 'select', label: 'Mark', options: TRAVEL_MARK_NAMES.map((value) => ({ label: value, value })) } as const
export const linkFields = (n: string, label = 'Button') => ({ [`${n}Label`]: text(label), [`${n}Href`]: text(`${label}: where it goes`, LINK_HINT) })
export const headFields = { label: text('Small label'), title: area('Heading'), lead: area('Line under the heading') }
export const picFields = { image, alt: text('Photo description'), crop: text('Photo crop', CROP_HINT) }
/** Rows of a title and a line, the shape most Travel lists take. */
export const pairRows = (label = 'Rows') => rows({ title: text('Title'), body: area('Line') }, label)
/** Rows of a title, a line and a mark. */
export const markedRows = (label = 'Rows') => rows({ title: text('Title'), body: area('Line'), mark: markField }, label)
const yesNo = (label: string) => ({ type: 'radio', label, options: [{ label: 'No', value: false }, { label: 'Yes', value: true }] }) as const
/** The owner's own hosts, drawn when the Space has no team yet, and the role, line and local-guide mark for a team member by name. */
export const hostRows = rows({ name: text('Name'), role: text('Role', 'Host when empty.'), bio: area('Line'), image, guide: yesNo('Local guide') }, 'Hosts: the Space team by name, or your own')
/** A sample photo the theme ships (public/sites/travel/photos), the owner's to replace. */
export const photo = (name: string) => `/sites/travel/photos/${name}.webp`

export function block<P extends Props>(label: string, fields: Record<string, unknown>, defaults: P, Comp: (args: Common) => ReactNode): ComponentConfig {
  return {
    label,
    fields: { ...fields, layout: layoutField },
    defaultProps: { ...defaults, layout: layoutDefault },
    render: (props: Props & { puck?: { metadata?: Props } }) => {
      const { pad, vis } = layoutOf(props.layout)
      return <Comp p={props} metadata={props.puck?.metadata} pad={pad} vis={vis} />
    },
  } as unknown as ComponentConfig
}

// ── Trip filters (LIVE-4950): month and place chips over a trip list, with no script ─────────────────────────────────────────
// The Trips page is cached HTML, so the chips are radio inputs and the hiding is CSS: each trip carries its keys in data-fk,
// and an inline sheet scoped to this list hides what the checked chips rule out. A facet is offered only with three or more
// coming trips and two or more values; a month and a place combine. A pair no trip has shows the empty note.

const facetKey = (s: string) => slugify(s) || 'x'
export const tripMonthLabel = (t: Trip) => `${t.mon} ${t.yr}`

export interface TripFacets {
  months: { key: string; label: string }[]
  places: { key: string; label: string }[]
}

/** The month and place values a list offers, or null when it offers neither (under three trips, or one value each). Months
 *  keep the trips' date order; places read A to Z. A trip with no place is left out of the place chips. */
export function tripFacets(T: readonly Trip[]): TripFacets | null {
  if (T.length < 3) return null
  const months = new Map<string, string>()
  const places = new Map<string, string>()
  for (const t of T) {
    months.set(facetKey(tripMonthLabel(t)), tripMonthLabel(t))
    if (t.place) places.set(facetKey(t.place), t.place)
  }
  const m = months.size > 1 ? [...months].map(([key, label]) => ({ key, label })) : []
  const p = places.size > 1 ? [...places].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label)) : []
  return m.length || p.length ? { months: m, places: p } : null
}

/** The keys a group of trips answers to: every key of every trip in it. */
export const groupKeys = (list: readonly Trip[]) => [...new Set(list.flatMap((t) => tripKeys(t).split(' ')))].join(' ')

/** The keys a trip answers to: its month, its place and the pair. */
export function tripKeys(t: Trip): string {
  const m = facetKey(tripMonthLabel(t))
  return t.place ? `m-${m} p-${facetKey(t.place)} mp-${m}--${facetKey(t.place)}` : `m-${m}`
}

/** One trip inside a filtered list. `display: contents`, so the grid or row it sits in lays out as before. */
export function FItem({ t, children }: { t: Trip; children: ReactNode }) {
  return <div className="tv-fitem" data-fk={tripKeys(t)}>{children}</div>
}

function facetSheet(id: string, f: TripFacets, T: readonly Trip[]): string {
  const S = `#${id}`
  const hide = '{display:none}'
  const rules: string[] = [
    `${S} .tv-fitem{display:contents}`,
    `${S} .tv-filter{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 var(--tv-space-4);padding:0;border:0;min-inline-size:0}`,
    `${S} .tv-filter legend{float:left;margin-right:4px;font:600 var(--tv-fs-xs)/1 var(--tv-font-sans);color:var(--tv-text-muted)}`,
    `${S} .tv-filter input{position:absolute;opacity:0;width:1px;height:1px;margin:0}`,
    `${S} .tv-filter label{cursor:pointer;min-height:32px;padding:0 14px;background:transparent;box-shadow:inset 0 0 0 1px var(--tv-border-hair);color:var(--tv-text-strong)}`,
    `${S} .tv-filter input:checked+label{background:var(--tv-accent);color:var(--tv-bg-canvas);box-shadow:none}`,
    `${S} .tv-filter input:focus-visible+label{outline:2px solid var(--tv-focus-ring);outline-offset:2px}`,
    `${S} .tv-fempty{display:none;margin:var(--tv-space-4) 0}`,
  ]
  f.months.forEach((m, i) => rules.push(`${S}:has(#${id}-m-${i + 1}:checked) [data-fk]:not([data-fk~="m-${m.key}"])${hide}`))
  f.places.forEach((p, i) => rules.push(`${S}:has(#${id}-p-${i + 1}:checked) [data-fk]:not([data-fk~="p-${p.key}"])${hide}`))
  // With a month and a place both picked, a group (a timeline season) needs a trip that has the pair, not one of each. A pair no
  // trip shares hides everything, so the note says so.
  const pairs = new Set(T.flatMap((t) => tripKeys(t).split(' ').filter((k) => k.startsWith('mp-'))))
  f.months.forEach((m, i) =>
    f.places.forEach((p, j) => {
      const both = `${S}:has(#${id}-m-${i + 1}:checked):has(#${id}-p-${j + 1}:checked)`
      rules.push(`${both} [data-fk]:not([data-fk~="mp-${m.key}--${p.key}"])${hide}`)
      if (!pairs.has(`mp-${m.key}--${p.key}`)) rules.push(`${both} .tv-fempty{display:block}`)
    }),
  )
  return rules.join('\n')
}

function FacetGroup({ id, facet, legend, values }: { id: string; facet: 'm' | 'p'; legend: string; values: TripFacets['months'] }) {
  if (values.length === 0) return null
  const name = `${id}-${facet}`
  return (
    <fieldset className="tv-filter">
      <legend>{legend}</legend>
      {[{ key: 'all', label: 'All' }, ...values].map((v, i) => (
        <Fragment key={v.key}>
          <input type="radio" id={`${name}-${i}`} name={name} defaultChecked={i === 0} />
          <label htmlFor={`${name}-${i}`} className="tv-chip">{v.label}</label>
        </Fragment>
      ))}
    </fieldset>
  )
}

/** A trip list with its month and place chips above it, or the list alone when it offers no filter. Every trip in `children`
 *  is wrapped in FItem by the caller. */
export function TripFilter({ T, children }: { T: readonly Trip[]; children: ReactNode }) {
  const id = `tvf${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const f = tripFacets(T)
  if (!f) return <>{children}</>
  return (
    <div id={id} className="tv-filtered" data-el="filters">
      <style>{facetSheet(id, f, T)}</style>
      <FacetGroup id={id} facet="m" legend="When" values={f.months} />
      <FacetGroup id={id} facet="p" legend="Where" values={f.places} />
      {children}
      <p className="tv-fempty tv-small tv-muted" role="status">No trips match both. Pick another month or place.</p>
    </div>
  )
}
