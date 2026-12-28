import type { ReactNode } from 'react'
import { TravelHeaderBar } from '@/components/sites/travel-forms'
import type { ComponentConfig } from '@/lib/page-editor/types'
import type { SiteLinkMap } from '@/lib/sites/house-theme'
import { LINK_HINT, area, arr, cls, hrefOf, image, img, str, text, type Common, type Props } from './midnight'
import {
  BandItem, Btn, CROP_HINT, Empty, Head, Ic, LetterForm, Mark, PageTitle, Ph, Postcard, Poster, Seal, Sec, Stamp, StatusChip, Tap, Ticker, TRIP_CTA, TripCard, TripFilter, FItem, Who,
  block, headFields, hostRows, hostsOf, linkFields, markField, namesOf, photo, picFields, rows, siteName, ticketNo, tripsOf, variantField, groupKeys, type Trip,
} from './travel-parts'
import { travelMoreBlocks } from './travel-more'

// ── The Travel block family (LIVE-3231) ─────────────────────────────────────────────────────────────────────────────────────
// The 37 blocks of the Travel design export (ui_kits/site/blocks.js TV.BLOCKS; names, variants and defaults from
// frequency/travel-presentation.json), in the export's markup class for class, dressed by the kit sheet
// (components/sites/travel-kit-css.ts) under [data-house-theme="travel"]. This file holds the chrome, the openers and the trip
// lists; travel-more.tsx holds the inside of a trip, the people, the talk, the stay-close and the close blocks.
//
// Live where the Space has the rows (lib/sites/travel-live.ts): trips are its events, rooms its ticket tiers, hosts its team,
// postcards its reviews, questions its own answers, the call its booking, the group its circle, the prep its Journeys, and the
// alumni plans, the shop, the gift card and the field notes come through the travel bag. A block for a switched function draws
// nothing when the function is off or has no rows; TravelTrips with no trips says "Next dates coming soon" and offers the letter.
// No price is typed anywhere: a price is a tier's or a product's own label, or the line is not drawn. No `Sample` label ships.

const mark = markField
const links = linkFields
const head = headFields
const pic = picFields

// ── Chrome ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function navOf(p: Props, metadata: Props | undefined) {
  return arr(p.nav)
    .map((n) => ({ label: str(n.label), href: hrefOf(str(n.href), metadata) }))
    .filter((n): n is { label: string; href: string } => !!n.label && !!n.href)
}

function Header({ p, metadata }: Common) {
  const current = str(p.current).toLowerCase()
  return (
    <TravelHeaderBar
      over={p.variant === 'over'}
      name={siteName(p, metadata)}
      home={hrefOf('~/', metadata) ?? '/'}
      links={navOf(p, metadata).map((n) => ({ ...n, current: !!current && n.label.toLowerCase() === current }))}
      callLabel={str(p.callLabel)}
      callHref={hrefOf(str(p.callHref), metadata)}
    />
  )
}

function PageHead({ p, metadata, pad, vis }: Common) {
  const src = img(p.image)
  const label = str(p.label)
  if (p.variant === 'plain' || !src)
    return (
      <section className={cls('tv-pagehead', pad, vis)}>
        <div className="tv-wrap" data-el-root>
          {label && <span className="tv-label tv-label--accent" data-el="label">{label}</span>}
          <PageTitle metadata={metadata} el="title">{str(p.title)}</PageTitle>
          {str(p.text) && <p className="tv-lead" data-el="text">{str(p.text)}</p>}
        </div>
      </section>
    )
  const name = siteName(p, metadata)
  return (
    <section className={cls('tv-hero tv-hero--screen tv-hero--page', pad, vis)}>
      <Ph src={src} alt={str(p.alt)} crop={str(p.crop)} />
      <div className="tv-wrap tv-hero__grid" data-el-root>
        <div className="tv-hero__copy" data-el-group>
          {label && <span className="tv-hero__kicker" data-el="label">{label}</span>}
          <PageTitle metadata={metadata} el="title">{str(p.title)}</PageTitle>
          {str(p.text) && <p className="tv-lead" data-el="text">{str(p.text)}</p>}
        </div>
        {str(p.mark) && label && <Seal text={`${label} · ${name} · ${label} · ${name} · `} mark={str(p.mark)} size={128} />}
      </div>
    </section>
  )
}

/** What the footer draws, already resolved: the block reads it from its own fields and the Space, and the site chrome
 *  (components/sites/travel-chrome.tsx) from the site's menu, so a published Travel site closes on this footer on every page. */
interface FooterView {
  name: string
  line: string
  /** The page already carries the letter band, so the footer points at it instead of drawing a second form. */
  letterLink: boolean
  nav: { label: string; href: string }[]
  email: string
  phone: string
  city: string
  contact: string | null
  follow: { label: string; href: string | null }[]
  seals: { text: string; mark: string }[]
  origin?: string
  metadata?: Props
  pad?: string
  vis?: string
}

export function TravelFooterView({ name, line, letterLink, nav, email, phone, city, contact, follow, seals, origin, metadata, pad, vis }: FooterView) {
  return (
    <footer className={cls('tv-footer', pad, vis)} data-ground="deep">
      <div className="tv-wrap" data-el-root>
        <div className="tv-footer__top" data-el-group>
          <h2 className="tv-footer__line" data-el="line">{line}</h2>
          {letterLink ? (
            <div data-el="letter">
              <p className="tv-small" style={{ marginBottom: '14px' }}>One short, friendly letter a month. New dates first.</p>
              <a className="tv-btn tv-btn--lg" href="#letter">Get the letter<Ic name="arrow" /></a>
            </div>
          ) : (
            <div data-el="letter">
              <h4>The letter</h4>
              <LetterForm metadata={metadata} />
            </div>
          )}
        </div>
        <div className="tv-footer__grid" data-el-group>
          {nav.length > 0 && (
            <div data-el="nav">
              <h4>Explore</h4>
              <ul>{nav.map((n, i) => <li key={i}><a href={n.href}>{n.label}</a></li>)}</ul>
            </div>
          )}
          {(email || phone || city) && (
            <div data-el="email">
              <h4>Contact</h4>
              <ul>
                {email && <li><a href={`mailto:${email}`}><Ic name="send" />{email}</a></li>}
                {phone && <li><a href={`tel:${phone.replace(/[^+\d]/g, '')}`}><Ic name="message" />{phone}</a></li>}
                {city && <li>{contact ? <a href={contact}><Ic name="pin" />{city}</a> : <span><Ic name="pin" />{city}</span>}</li>}
              </ul>
            </div>
          )}
          {follow.length > 0 && (
            <div data-el="follow">
              <h4>Follow</h4>
              <ul>{follow.map((f, i) => <li key={i}><a href={f.href ?? undefined} target="_blank" rel="noopener noreferrer">{f.label}</a></li>)}</ul>
            </div>
          )}
        </div>
        <div className="tv-footer__stamps" aria-hidden="true">
          {seals.map((s, i) => <Seal key={i} text={s.text} mark={s.mark} size={96} />)}
        </div>
        <div className="tv-footer__mark" aria-hidden="true">{name}</div>
        <div className="tv-footer__base" data-el="name">
          <span>{name}</span>
          {origin && <a href={origin} style={{ color: 'inherit' }}>Made with Frequency</a>}
        </div>
      </div>
    </footer>
  )
}

function Footer({ p, metadata, pad, vis }: Common) {
  const info = (metadata?.space as { profile?: { email?: string; phone?: string; address?: string } } | undefined)?.profile
  return (
    <TravelFooterView
      name={siteName(p, metadata)}
      line={str(p.line)}
      letterLink={p.letter === 'link'}
      nav={navOf(p, metadata)}
      email={str(p.email) || str(info?.email)}
      phone={str(p.phone) || str(info?.phone)}
      city={str(p.city) || str(info?.address)}
      contact={hrefOf('~/contact', metadata)}
      follow={arr(p.follow).map((f) => ({ label: str(f.label), href: hrefOf(str(f.href), metadata) })).filter((f) => f.label && f.href)}
      seals={[{ text: str(p.sealOne), mark: str(p.sealOneMark) || 'table' }, { text: str(p.sealTwo), mark: str(p.sealTwoMark) || 'heart' }]}
      origin={(metadata?.links as SiteLinkMap | undefined)?.origin}
      metadata={metadata}
      pad={pad}
      vis={vis}
    />
  )
}

const BAR_STATE: Record<Trip['status'], string> = { open: '', few: '', soldout: 'Sold out, waitlist open', closed: 'Sales closed', past: 'Past trip' }
const BAR_CTA: Record<Trip['status'], string> = { open: 'Hold a spot', few: 'Hold a spot', soldout: 'Waitlist', closed: 'Closed', past: 'Photos' }

/** The phone bar under a trip page: the next trip's dates, what is left and the one button. No trip, no bar. */
function BookBar({ metadata, now = new Date(), pad, vis }: Common) {
  const t = tripsOf(metadata, now).next[0]
  if (!t) return null
  const state = BAR_STATE[t.status] || (t.left !== null ? `${t.left} spots left` : '')
  const from = t.from && t.status !== 'past' ? `From ${t.from}` : ''
  return (
    <div className={cls('tv-bookbar', pad, vis)} data-el-root>
      <div data-el="dates">
        {t.short}
        <small>{[state, from].filter(Boolean).join('. ')}</small>
      </div>
      <a className="tv-btn" href="#rooms" aria-disabled={t.status === 'closed' || t.status === 'past' || undefined} data-el="cta">{BAR_CTA[t.status]}</a>
    </div>
  )
}

function NotFound({ p, metadata, pad, vis }: Common) {
  return (
    <section className={cls('tv-404', pad, vis)} data-ground="deep" data-el-root>
      <Mark name="compass" size={64} />
      <PageTitle metadata={metadata} el="title">{str(p.title)}</PageTitle>
      {str(p.text) && <p data-el="text">{str(p.text)}</p>}
      <Btn label={str(p.buttonLabel)} href={str(p.buttonHref)} metadata={metadata} el="buttonLabel" />
    </section>
  )
}

// ── Open ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function Hero({ p, metadata, now = new Date(), pad, vis }: Common) {
  const v = str(p.variant) || 'full'
  const src = img(p.image)
  const hosts = hostsOf(p.hosts, metadata)
  const t = tripsOf(metadata, now).next[0] as Trip | undefined
  const label = str(p.label)
  if (v === 'split' || v === 'stack') {
    const cards = arr(p.postcards).map((c) => ({ src: img(c.image), crop: str(c.crop), caption: str(c.caption) })).filter((c) => c.src)
    return (
      <section className={cls('tv-hero', `tv-hero--${v}`, pad, vis)}>
        <div className="tv-wrap tv-hero__in" data-el-root>
          <div data-el-group>
            {label && <span className="tv-label tv-label--accent" data-el="label">{label}</span>}
            <PageTitle metadata={metadata} style={{ marginTop: '12px' }} el="title">{str(p.title)}</PageTitle>
            {str(p.text) && <p className="tv-lead" data-el="text">{str(p.text)}</p>}
            <div className="tv-row" data-el-group>
              <Btn label={str(p.primaryLabel)} href={str(p.primaryHref)} metadata={metadata} className="tv-btn--lg" icon="arrow" el="primaryLabel" />
              <Btn label={str(p.secondaryLabel)} href={str(p.secondaryHref)} metadata={metadata} className="tv-btn--quiet tv-btn--lg" icon="clock" iconFirst el="secondaryLabel" />
            </div>
            <Who hosts={hosts} />
          </div>
          {v === 'split' ? (
            t ? <TripCard t={t} el="image" /> : <Ph src={src} ratio="45" alt={str(p.alt)} crop={str(p.crop)} el="image" />
          ) : (
            <div className="tv-pile" data-el="postcards">
              {cards.length === 0 ? <Ph src={null} ratio="32" /> : cards.slice(0, 3).map((c, i) => <Postcard key={i} src={c.src} crop={c.crop} caption={c.caption} />)}
            </div>
          )}
        </div>
      </section>
    )
  }
  if (v === 'trip') {
    const shot = t?.photo ?? src
    return (
      <section className={cls('tv-hero tv-hero--screen tv-hero--trip', pad, vis)}>
        <Ph src={shot} alt={t ? t.title : str(p.alt)} crop={t?.photo ? t.crop : str(p.crop)} />
        <div className="tv-wrap tv-hero__grid" data-el-root>
          <div className="tv-hero__copy" data-el-group>
            {t && <span className="tv-tag" data-el="label">{[t.place, `${t.days} ${t.days === 1 ? 'day' : 'days'}`].filter(Boolean).join(', ')}</span>}
            <PageTitle metadata={metadata} el="title">{t ? t.title : str(p.title)}</PageTitle>
            {t && (
              <div className="tv-row" data-el="rows">
                <span className="tv-chip tv-chip--gold"><Ic name="event" />{t.dates}</span>
                <StatusChip t={t} />
              </div>
            )}
            <div className="tv-row" data-el-group>
              <Btn label={str(p.holdLabel)} href="#rooms" metadata={metadata} className="tv-btn--lg" icon="arrow" el="holdLabel" />
              <Btn label={str(p.talkLabel)} href={str(p.secondaryHref)} metadata={metadata} className="tv-btn--lg tv-btn--onphoto" icon="clock" iconFirst el="talkLabel" />
            </div>
          </div>
        </div>
      </section>
    )
  }
  return (
    <section className={cls('tv-hero tv-hero--screen', pad, vis)}>
      <Ph src={src} alt={str(p.alt)} crop={str(p.crop)} />
      <div className="tv-wrap tv-hero__grid" data-el-root>
        <div className="tv-hero__copy" data-el-group>
          {label && <span className="tv-hero__kicker" data-el="label">{label}</span>}
          <PageTitle metadata={metadata} el="title">{str(p.title)}</PageTitle>
          {str(p.text) && <p className="tv-lead" data-el="text">{str(p.text)}</p>}
          <div className="tv-row" data-el-group>
            <Btn label={str(p.primaryLabel)} href={str(p.primaryHref)} metadata={metadata} className="tv-btn--lg" icon="arrow" el="primaryLabel" />
            <Btn label={str(p.secondaryLabel)} href={str(p.secondaryHref)} metadata={metadata} className="tv-btn--lg tv-btn--onphoto" icon="clock" iconFirst el="secondaryLabel" />
          </div>
        </div>
        {t && (
          <Tap to={t.href} className="tv-next" el="trip">
            <Stamp mon={t.mon} day={t.day} />
            <span>
              <small>Next trip</small>
              <b>{t.title}</b>
              <small>{[t.place, t.left !== null && t.group !== null ? `${t.left} of ${t.group} spots left` : ''].filter(Boolean).join('. ')}</small>
            </span>
            <Ic name="arrow" />
          </Tap>
        )}
      </div>
      {src && <Seal text={str(p.sealText)} mark="compass" size={138} />}
    </section>
  )
}

function Perks({ p, metadata, now = new Date(), pad, vis }: Common) {
  // The Trip page's opening paragraph (templates/website/Trip.html): the paragraph, then the next trip's own key facts under it.
  const facts = p.tripFacts === true
  const trip = facts ? tripsOf(metadata, now).next[0] : undefined
  const perks = arr(p.rows).filter((r) => str(r.title))
  const strip = perks.length > 0 && (
    <div className={cls('tv-perks', p.variant !== 'strip' && 'tv-perks--line')} data-el="rows">
      {perks.map((r, i) => (
        <div key={i}>
          <Mark name={str(r.mark) || 'sun'} size={30} />
          <h3>{str(r.title)}</h3>
          <p className="tv-small">{str(r.body)}</p>
        </div>
      ))}
    </div>
  )
  if (p.variant === 'strip') return strip ? <Sec kind="tight" pad={pad} vis={vis}>{strip}</Sec> : null
  return (
    <>
      <Ticker items={arr(p.ticker).map((r) => str(r.text)).filter(Boolean)} />
      <Sec pad={pad} vis={vis}>
        <div className="tv-intro" data-el-group>
          {str(p.label) && <span className="tv-label tv-label--accent" data-el="label">{str(p.label)}</span>}
          <div data-el-group>
            <p className="tv-intro__big" data-el="text">{str(p.text)}</p>
            {!facts && <Who hosts={hostsOf(p.hosts, metadata)} />}
          </div>
          {facts && trip ? (
            <dl className="tv-keyfacts" style={{ gridColumn: '1/-1', marginTop: 'var(--tv-space-6)' }} data-el="facts">
              <div><dt><Ic name="event" />Dates</dt><dd>{trip.dates}</dd></div>
              {trip.place && <div><dt><Ic name="pin" />Place</dt><dd>{trip.place}</dd></div>}
              {trip.group !== null && <div><dt><Ic name="circle" />Group</dt><dd>Up to {trip.group} people</dd></div>}
              {trip.left !== null && <div><dt><Ic name="clock" />Spots left</dt><dd>{trip.left}</dd></div>}
              {trip.from && <div><dt><Ic name="ticket" />From</dt><dd>{trip.from}</dd></div>}
            </dl>
          ) : !facts && strip}
        </div>
      </Sec>
    </>
  )
}

function Statement({ p, pad, vis }: Common) {
  const title = str(p.title)
  if (!title) return null
  if (p.variant === 'plain')
    return (
      <Sec pad={pad} vis={vis}>
        <div className="tv-statement" data-el-group>
          <Mark name={str(p.mark) || 'sun'} size={40} />
          <h2 data-el="title">{title}</h2>
        </div>
      </Sec>
    )
  return (
    <section className={cls('tv-closer tv-closer--quiet', pad, vis)}>
      <Ph src={img(p.image)} alt={str(p.alt)} crop={str(p.crop)} />
      <div className="tv-wrap tv-closer__in" data-el-root>
        <Mark name={str(p.mark) || 'table'} size={44} />
        <h2 data-el="title">{title}</h2>
      </div>
    </section>
  )
}

function Story({ p, metadata, pad, vis }: Common) {
  const paras = arr(p.paragraphs).map((r) => str(r.text)).filter(Boolean)
  const label = str(p.label) && <span className="tv-label tv-label--accent" data-el="label">{str(p.label)}</span>
  if (p.variant === 'short')
    return (
      <Sec pad={pad} vis={vis}>
        <div style={{ maxWidth: '820px' }} className="tv-stack" data-el-group>
          {label}
          <h2 data-el="title">{str(p.title)}</h2>
          {paras[0] && <p className="tv-lead" data-el="paragraphs">{paras[0]}</p>}
        </div>
      </Sec>
    )
  return (
    <Sec pad={pad} vis={vis}>
      <div className="tv-feature" data-el-group>
        <div className="tv-feature__photo" data-el="image">
          <Ph src={img(p.image)} ratio="45" alt={str(p.alt)} crop={str(p.crop)} />
          {str(p.stampMain) && <span className="tv-feature__date"><Stamp mon={str(p.stampTop)} day={str(p.stampMain)} className="tv-stamp--gold" /></span>}
        </div>
        <div className="tv-feature__body" data-el-group>
          {label}
          <h2 data-el="title">{str(p.title)}</h2>
          {paras.map((t, i) => <p key={i} className={i === 0 ? 'tv-lead' : undefined} data-el={`paragraphs.${i}`}>{t}</p>)}
          <Who hosts={hostsOf(p.hosts, metadata)} line={namesOf(hostsOf(p.hosts, metadata))} />
        </div>
      </div>
    </Sec>
  )
}

function Steps({ p, pad, vis }: Common) {
  const steps = arr(p.rows).filter((r) => str(r.title))
  if (steps.length === 0) return null
  const h = <Head label={str(p.label)} title={str(p.title)} />
  if (p.variant === 'rows')
    return (
      <Sec pad={pad} vis={vis}>
        {h}
        <div className="tv-rows" data-el="rows">
          {steps.map((r, i) => (
            <div key={i}>
              <span className="tv-rows__n">{i + 1}</span>
              <div>
                <h3>{str(r.title)}</h3>
                <p>{str(r.body)}</p>
              </div>
            </div>
          ))}
        </div>
      </Sec>
    )
  return (
    <section className={cls('tv-sec tv-sec--deep', pad, vis)} data-ground="deep">
      <div className="tv-wrap" data-el-root>
        {h}
        <hr className="tv-route tv-draw" aria-hidden="true" />
        <ol className="tv-nums" data-el="rows">
          {steps.map((r, i) => (
            <li key={i}>
              <span className="tv-nums__stop">Stop {i + 1} of {steps.length}</span>
              <span className="tv-nums__n">0{i + 1}</span>
              <h3>{str(r.title)}</h3>
              <p className="tv-small">{str(r.body)}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

// ── Trips ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The export's noTrips(): the one empty state that keeps its section, with the letter sign-up. Never sample trips. */
function NoTrips({ metadata, pad, vis }: { metadata?: Props; pad?: string; vis?: string }) {
  return (
    <Sec pad={pad} vis={vis}>
      <Head label="Trips" title="Next dates coming soon" />
      <Empty title="Next dates coming soon" text="We are dreaming up the calendar right now. Leave your email and you will hear before anyone else." letter metadata={metadata} />
    </Sec>
  )
}

function TripFeature({ p, metadata, now = new Date(), pad, vis }: Common) {
  const t = tripsOf(metadata, now).next[0]
  if (!t) return <NoTrips metadata={metadata} pad={pad} vis={vis} />
  const days = arr(p.days).map((r) => str(r.title)).filter(Boolean)
  const chip = <StatusChip t={t} />
  return (
    <Sec pad={pad} vis={vis}>
      <div className="tv-feature" data-el-group>
        <Tap to={t.href} className="tv-feature__photo" el="image">
          <Ph src={t.photo} ratio="45" alt={t.title} crop={t.crop} />
          <span className="tv-feature__date"><Stamp mon={t.mon} day={t.day} yr={t.yr} /></span>
        </Tap>
        <div className="tv-feature__body" data-el-group>
          <span className="tv-label tv-label--accent" data-el="label">Next trip</span>
          <h2 data-el="title">{t.title}</h2>
          {t.line && <p className="tv-lead" data-el="lead">{t.line}</p>}
          <div className="tv-admit" data-el="admit">
            <span>Admit one</span>
            <span className="tv-admit__dots" />
            <span>{t.group !== null ? `${ticketNo(0)} of ${String(t.group).padStart(3, '0')}` : ticketNo(0)}</span>
          </div>
          <dl className="tv-feature__facts" data-el="facts">
            <div><dt><Ic name="event" />Dates</dt><dd>{t.dates}</dd></div>
            {t.place && <div><dt><Ic name="pin" />Place</dt><dd>{t.place}</dd></div>}
            {chip && t.left !== null && <div><dt><Ic name="circle" />Group</dt><dd>{chip}</dd></div>}
            {t.from && <div><dt><Ic name="ticket" />From</dt><dd>{t.from}</dd></div>}
          </dl>
          {days.length > 0 && (
            <ol className="tv-feature__days" data-el="days">
              {days.slice(0, 3).map((d, i) => <li key={i}><span>Day {i + 1}</span>{d}</li>)}
              {days.length > 3 && <li className="tv-muted"><span />and {days.length - 3} more {days.length - 3 === 1 ? 'day' : 'days'}</li>}
            </ol>
          )}
          <div className="tv-row" data-el-group>
            <Tap to={t.href} className="tv-btn tv-btn--lg" el="cta">{TRIP_CTA[t.status]}<Ic name="arrow" /></Tap>
            <Btn label={str(p.talkLabel)} href={str(p.talkHref)} metadata={metadata} className="tv-btn--ghost" el="talkLabel" />
          </div>
        </div>
      </div>
    </Sec>
  )
}

function Trips({ p, metadata, now = new Date(), pad, vis }: Common) {
  const every = tripsOf(metadata, now).next
  if (every.length === 0) return <NoTrips metadata={metadata} pad={pad} vis={vis} />
  // Under the featured trip (the export's Home passes trips.slice(1, 4)): the next three after it, or nothing when it is the only one.
  const T = p.afterFeatured === true ? every.slice(1, 4) : every
  if (T.length === 0) return null
  const v = str(p.variant) || 'rail'
  // Under the featured trip on Home the list is a short teaser, so it offers no month or place filter.
  const filterable = p.afterFeatured === true ? [] : T
  const all = <Btn label={str(p.allLabel)} href={str(p.allHref)} metadata={metadata} className="tv-btn--ghost" icon="arrow" el="allLabel" />
  if (v === 'rail')
    return (
      <section className={cls('tv-sec tv-railsec', pad, vis)} data-ground="canvas">
        <div className="tv-wrap" data-el-root>
          <Head label={str(p.label)} title={str(p.title)} extra={all} />
        </div>
        <div className="tv-rail">{T.map((t, i) => <Poster key={t.id} t={t} i={i} />)}</div>
      </section>
    )
  if (v === 'timeline') {
    const seasons = new Map<string, Trip[]>()
    for (const t of T) seasons.set(t.season, [...(seasons.get(t.season) ?? []), t])
    return (
      <Sec pad={pad} vis={vis}>
        <Head label={str(p.label)} title={str(p.timelineTitle)} />
        <TripFilter T={filterable}>
          {[...seasons.entries()].map(([k, list]) => (
            <div key={k} className="tv-season" data-el={`rows.${k}`} data-fk={groupKeys(list)}>
              <h3>{k}</h3>
              <div className="tv-posters tv-posters--2">{list.map((t, i) => <FItem key={t.id} t={t}><Poster t={t} i={i} /></FItem>)}</div>
            </div>
          ))}
        </TripFilter>
      </Sec>
    )
  }
  let body: ReactNode
  if (v === 'agenda')
    body = (
      <div className="tv-agenda" data-el="rows">
        {T.map((t) => (
          <FItem key={t.id} t={t}><Tap to={t.href} className="">
            <Stamp mon={t.mon} day={t.day} className={t.status === 'past' || t.status === 'closed' ? 'tv-stamp--teal' : undefined} />
            <div>
              <h3>{t.title}</h3>
              <p className="tv-small tv-muted">{[t.place, t.dates, `${t.days} ${t.days === 1 ? 'day' : 'days'}`].filter(Boolean).join('. ')}.</p>
            </div>
            <div className="tv-agenda__end">
              <StatusChip t={t} />
              {t.from && <span className="tv-small">From {t.from}</span>}
            </div>
          </Tap></FItem>
        ))}
      </div>
    )
  else if (v === 'list')
    body = (
      <div className="tv-agenda" data-el="rows">
        {T.map((t) => (
          <FItem key={t.id} t={t}><Tap to={t.href} className="">
            <span style={{ width: '96px' }}><Ph src={t.photo} ratio="43" alt="" crop={t.crop} /></span>
            <div>
              <h3>{t.title}</h3>
              <p className="tv-small tv-muted">{[t.place, t.dates].filter(Boolean).join('. ')}</p>
            </div>
            <div className="tv-agenda__end"><StatusChip t={t} /></div>
          </Tap></FItem>
        ))}
      </div>
    )
  else body = <div className="tv-grid" data-el="rows">{T.map((t) => <FItem key={t.id} t={t}><TripCard t={t} /></FItem>)}</div>
  return (
    <Sec pad={pad} vis={vis}>
      <Head label={str(p.label)} title={str(p.title)} extra={all} />
      <TripFilter T={filterable}>{body}</TripFilter>
    </Sec>
  )
}

function PastTrips({ p, metadata, now = new Date(), pad, vis }: Common) {
  const past = tripsOf(metadata, now).past
  if (past.length === 0) return null
  return (
    <Sec kind="sunken" pad={pad} vis={vis}>
      <Head label={str(p.label)} title={str(p.title)} />
      <div className="tv-posters tv-posters--2" data-el="rows">{past.map((t, i) => <Poster key={t.id} t={t} i={i} />)}</div>
    </Sec>
  )
}

function Places({ p, metadata, now = new Date(), pad, vis }: Common) {
  const P = arr(p.rows).map((r) => ({ name: str(r.name), line: str(r.line), photo: img(r.image), crop: str(r.crop) })).filter((r) => r.name)
  if (P.length === 0) return null
  const next = tripsOf(metadata, now).next
  const count = (name: string) => next.filter((t) => t.place.toLowerCase().includes(name.toLowerCase())).length
  const trips = hrefOf(str(p.tripsHref), metadata)
  const v = str(p.variant) || 'list'
  const h = <Head label={str(p.label)} title={str(p.title)} lead={str(p.lead)} />
  if (v === 'band')
    return (
      <Sec pad={pad} vis={vis}>
        {h}
        <div className="tv-band" data-el="rows">{P.map((r, i) => <BandItem key={i} mark={['wave', 'sun', 'tent'][i % 3]} title={r.name} body={r.line} />)}</div>
      </Sec>
    )
  if (v === 'chapters')
    return (
      <Sec pad={pad} vis={vis}>
        {h}
        <div className="tv-rows" data-el="rows">
          {P.map((r, i) => {
            const n = count(r.name)
            return (
              <div key={i}>
                <span className="tv-rows__n">{i + 1}</span>
                <div className="tv-row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <h3>{r.name}</h3>
                    <p className="tv-small">{r.line}</p>
                  </div>
                  {n > 0 && trips && <a className="tv-btn tv-btn--quiet" href={trips}>{n} {n === 1 ? 'trip' : 'trips'}</a>}
                </div>
              </div>
            )
          })}
        </div>
      </Sec>
    )
  return (
    <Sec pad={pad} vis={vis}>
      {h}
      <div className="tv-posters" data-el="rows">
        {P.map((r, i) => {
          const n = count(r.name)
          return (
            <Tap key={i} to={trips} className="tv-poster">
              <Ph src={r.photo} ratio="45" alt={r.name} crop={r.crop} />
              <span className="tv-poster__chip">{n > 0 && <span className="tv-chip"><Ic name="event" />{n} {n === 1 ? 'trip' : 'trips'}</span>}</span>
              <span className="tv-poster__txt">
                <Mark name={['wave', 'sun', 'palm'][i % 3]} size={28} />
                <b>{r.name}</b>
                <small>{r.line}</small>
              </span>
            </Tap>
          )
        })}
      </div>
    </Sec>
  )
}

// ── Registry ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const navRows = rows({ label: text('Label'), href: text('Where it goes', LINK_HINT) }, 'Menu')
const NAV = [
  { label: 'Trips', href: '~/trips' },
  { label: 'About', href: '~/about' },
  { label: 'Field notes', href: '~/field-notes' },
  { label: 'Gallery', href: '~/gallery' },
  { label: 'Contact', href: '~/contact' },
]

const travelChromeBlocks: Record<string, ComponentConfig> = {
  TravelHeader: block(
    'Travel header',
    { variant: variantField(['bar', 'over']), name: text('Name', 'The Space name is used when the page knows it.'), current: text('Current page', 'The menu label of the page this header sits on.'), nav: navRows, ...links('call', 'Call button') },
    { variant: 'bar', name: 'Travel', current: '', nav: NAV, callLabel: 'Book a call', callHref: '~/book-a-call' },
    Header,
  ),
  TravelPageHead: block(
    'Travel page head',
    { variant: variantField(['photo', 'plain']), label: text('Small label'), title: area('Heading'), text: area('Line under the heading'), ...pic, mark, name: text('Name on the seal', 'The Space name is used when the page knows it.') },
    { variant: 'photo', label: 'Trips', title: 'Every trip on the calendar', text: 'Dates, rooms left and prices, all before you decide anything.', image: photo('cove'), alt: '', crop: '', mark: 'compass', name: 'Travel' },
    PageHead,
  ),
  TravelFooter: block(
    'Travel footer',
    {
      variant: variantField(['full']),
      name: text('Name', 'The Space name is used when the page knows it.'),
      line: area('Closing line'),
      letter: { type: 'select', label: 'The letter', options: [{ label: 'The sign-up form', value: 'form' }, { label: 'A button to the letter section on this page', value: 'link' }] },
      nav: navRows,
      email: text('Email', 'Empty reads the Space business info.'),
      phone: text('Phone', 'Empty reads the Space business info.'),
      city: text('Where', 'Empty reads the Space business info.'),
      follow: rows({ label: text('Label'), href: text('Link') }, 'Follow links'),
      sealOne: text('First seal'),
      sealOneMark: mark,
      sealTwo: text('Second seal'),
      sealTwoMark: mark,
    },
    {
      variant: 'full',
      name: 'Travel',
      line: 'Small trips with good people. Come as you are.',
      letter: 'form',
      nav: NAV,
      email: '',
      phone: '',
      city: '',
      follow: [{ label: 'Instagram', href: '' }, { label: 'YouTube', href: '' }, { label: 'Frequency', href: '' }],
      sealOne: 'Small groups · long tables · slow days · ',
      sealOneMark: 'table',
      sealTwo: 'Made with care · made with Frequency · ',
      sealTwoMark: 'heart',
    },
    Footer,
  ),
  TravelBookBar: block('Travel book bar, phones (live)', { variant: variantField(['bar']) }, { variant: 'bar' }, BookBar),
  Travel404: block(
    'Travel page not found',
    { variant: variantField(['center']), title: text('Heading'), text: area('Line'), ...links('button') },
    { variant: 'center', title: 'Off the map', text: 'Looks like you wandered off the path. Happens to the best of us.', buttonLabel: 'See the trips', buttonHref: '~/trips' },
    NotFound,
  ),
}

const travelOpenBlocks: Record<string, ComponentConfig> = {
  TravelHero: block(
    'Travel hero (live)',
    {
      variant: variantField(['full', 'split', 'stack', 'trip']),
      label: text('Small label'),
      title: area('Heading'),
      text: area('Line under the heading'),
      ...links('primary', 'Main button'),
      ...links('secondary', 'Second button'),
      holdLabel: text('Trip layout: main button'),
      talkLabel: text('Trip layout: second button'),
      ...pic,
      sealText: text('Words round the seal'),
      postcards: rows({ image, crop: text('Photo crop', CROP_HINT), caption: text('Caption') }, 'Postcards for the stack layout'),
      hosts: hostRows,
    },
    {
      variant: 'full',
      label: 'Small group trips, 8 to 12 people',
      title: "Take the time off, we'll handle the rest.",
      text: 'Wake up to the sea. Eat dinner with people who already know your name. Come home lighter than you left. All you have to do is show up.',
      primaryLabel: 'See the trips',
      primaryHref: '~/trips',
      secondaryLabel: 'Book a 15 minute call',
      secondaryHref: '~/book-a-call',
      holdLabel: 'Hold a spot',
      talkLabel: 'Talk first',
      image: photo('cove'),
      alt: 'A small group walking down to a cove at golden hour',
      crop: '',
      sealText: 'Small group trips · 8 to 12 people · since 2022 · ',
      postcards: [
        { image: photo('fire'), crop: '', caption: 'Day 5. Fire on the sand' },
        { image: photo('table'), crop: '', caption: 'Day 1. The long table' },
        { image: photo('cove'), crop: '', caption: 'Day 2. The cove' },
      ],
      hosts: [],
    },
    Hero,
  ),
  TravelPerks: block(
    'Travel perks',
    {
      variant: variantField(['intro', 'strip']),
      label: text('Small label'),
      text: area('Opening paragraph'),
      ticker: rows({ text: text('Phrase') }, 'Phrases on the ticker'),
      rows: rows({ title: text('Title'), body: area('Line'), mark }, 'Perks'),
      hosts: hostRows,
      tripFacts: { type: 'radio', label: 'Show the next trip: dates, place, group, spots left and price', options: [{ label: 'No', value: false }, { label: 'Yes', value: true }] },
    },
    {
      tripFacts: false,
      variant: 'intro',
      label: 'Hi, we are Travel',
      text: 'You know that feeling on day three of a good trip, when your shoulders finally drop? We build the whole week around that. A few places we love, a small group, one long table, and a day in the middle with nothing in it.',
      ticker: ['Small on purpose', 'One long table', 'A local guide', 'Prices up front', 'Talk first', 'A do nothing day'].map((t) => ({ text: t })),
      rows: [
        { title: 'Small on purpose', body: '8 to 12 people. Everyone fits at one table.', mark: 'table' },
        { title: 'Someone who knows the place', body: 'Your guide grew up there and greets you by name.', mark: 'hat' },
        { title: 'No money surprises', body: 'The whole price is on the page before you ask.', mark: 'tag' },
        { title: 'Talk to a human first', body: '15 easy minutes with a host before you decide.', mark: 'heart' },
      ],
      hosts: [],
    },
    Perks,
  ),
  TravelStatement: block(
    'Travel statement',
    { variant: variantField(['photo', 'plain']), title: area('Statement'), ...pic, mark },
    { variant: 'photo', title: 'Twelve seats at one long table. That is the whole idea, and it works.', image: photo('table'), alt: 'Friends sharing dinner at a long table above the sea', crop: '', mark: 'table' },
    Statement,
  ),
  TravelStory: block(
    'Travel story',
    {
      variant: variantField(['long', 'short']),
      label: text('Small label'),
      title: area('Heading'),
      paragraphs: rows({ text: area('Paragraph') }, 'Paragraphs'),
      ...pic,
      stampTop: text('Stamp: small word'),
      stampMain: text('Stamp: big word'),
      hosts: hostRows,
    },
    {
      variant: 'long',
      label: 'Our story',
      title: 'It started with one house and eleven friends.',
      paragraphs: [
        { text: 'In 2022 Marisol rented a house above a cove and talked eleven friends into coming for a week. Nobody wanted to leave. The next spring strangers came instead, and by Wednesday they were not strangers.' },
        { text: 'We still do it the same way. One house, one long table, a guide who grew up down the road, and a day in the middle with nothing in it.' },
        { text: 'We keep it to 12 because that is how many fit at the table.' },
      ],
      image: photo('table'),
      alt: 'Friends at a long table above the sea',
      crop: '28,52,1.2',
      stampTop: 'Since',
      stampMain: '2022',
      hosts: [],
    },
    Story,
  ),
  TravelSteps: block(
    'Travel steps',
    { variant: variantField(['route', 'rows']), label: text('Small label'), title: area('Heading'), rows: rows({ title: text('Title'), body: area('Line') }, 'Steps') },
    {
      variant: 'route',
      label: 'How it works',
      title: 'Four easy steps. That is it.',
      rows: [
        { title: 'Say hi', body: 'Hop on a 15 minute call. Ask us anything. Nobody will sell you a thing.' },
        { title: 'Pick your bed', body: 'Choose a room. A deposit holds it and the rest can wait.' },
        { title: 'Meet everyone', body: 'Join the trip group and wave hello before you have packed a sock.' },
        { title: 'Show up', body: 'Your guide is at the station with your name on a sign. Dinner is at six.' },
      ],
    },
    Steps,
  ),
}

const travelTripBlocks: Record<string, ComponentConfig> = {
  TravelTripFeature: block(
    'Travel next trip (live)',
    {
      variant: variantField(['featured']),
      days: rows({ title: text('Day') }, 'The first days, as the trip page tells them'),
      talkLabel: text('Second button'),
      talkHref: text('Second button: where it goes', LINK_HINT),
    },
    {
      variant: 'featured',
      days: ['Land and exhale', 'The cove', 'Hands in clay', 'Do nothing day', 'Sound on the sand', 'The long walk', 'Last table'].map((t) => ({ title: t })),
      talkLabel: 'Or talk first',
      talkHref: '~/book-a-call',
    },
    TripFeature,
  ),
  TravelTrips: block(
    'Travel trips (live)',
    {
      variant: variantField(['rail', 'cards', 'agenda', 'timeline', 'list']),
      label: text('Small label'),
      title: area('Heading'),
      timelineTitle: area('Heading on the timeline layout'),
      ...links('all', 'Button beside the heading'),
      afterFeatured: { type: 'radio', label: 'Leave out the next trip (it is featured above)', options: [{ label: 'No', value: false }, { label: 'Yes', value: true }] },
    },
    { variant: 'rail', label: 'Trips', title: 'Where to next?', timelineTitle: 'Pick your season', allLabel: 'All trips', allHref: '~/trips', afterFeatured: false },
    Trips,
  ),
  TravelPastTrips: block(
    'Travel past trips (live)',
    { variant: variantField(['strip']), label: text('Small label'), title: area('Heading') },
    { variant: 'strip', label: 'Past trips', title: 'Trips we still talk about' },
    PastTrips,
  ),
  TravelPlaces: block(
    'Travel places',
    {
      variant: variantField(['list', 'band', 'chapters']),
      ...head,
      ...links('trips', 'Link on each place'),
      rows: rows({ name: text('Name'), line: area('Line'), image, crop: text('Photo crop', CROP_HINT) }, 'Places'),
    },
    {
      variant: 'list',
      label: 'Where we go',
      title: 'Places that feel like ours',
      lead: 'We keep going back to the same few spots, because they keep being good.',
      tripsLabel: '',
      tripsHref: '~/trips',
      rows: [
        { name: 'Pacific coast', line: 'A house above a cove. You will hear the water from your bed.', image: photo('cove'), crop: '24,34,1.5' },
        { name: 'High desert', line: "A potter's yard and a sky that goes on forever.", image: photo('arrival'), crop: '46,28,1.7' },
        { name: 'Island shore', line: 'A quiet beach an hour by boat. Phones tend to stay in bags.', image: photo('fire'), crop: '38,26,1.7' },
      ],
    },
    Places,
  ),
}

/** Every Travel block, by the names frequency/travel-presentation.json gives them. */
export const travelBlocks: Record<string, ComponentConfig> = { ...travelChromeBlocks, ...travelOpenBlocks, ...travelTripBlocks, ...travelMoreBlocks }
