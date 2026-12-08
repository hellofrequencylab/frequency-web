import type { CSSProperties } from 'react'
import { TravelAskForm } from '@/components/sites/travel-forms'
import type { ComponentConfig } from '@/lib/page-editor/types'
import { readTravelLive, travelRows, type TravelLiveRoom, type TravelLiveRow } from '@/lib/sites/travel-live'
import type { SpaceCircleItem } from '@/lib/spaces/content-data'
import { storedWallClock } from '@/lib/sites/site-events'
import { area, arr, cls, hrefOf, image, img, str, text, type Common, type Props } from './midnight'
import { MONTHS, spaceOf } from './network-kit'
import {
  Avatar, BandItem, Btn, CROP_HINT, Empty, Head, Ic, LetterForm, Mark, Ph, Postcard, Sec, Stamp, StatusChip, Tap,
  block, headFields, hostRows, hostsOf, linkFields, markedRows, namesOf, pairRows, photo, picFields, rows, siteName, slugOf, tripsOf, variantField, type Host,
} from './travel-parts'

// ── The Travel block family, second half (LIVE-3231) ────────────────────────────────────────────────────────────────────────
// The inside of a trip, the people, the talk, the stay-close and the close blocks of the design export (ui_kits/site/blocks.js),
// in its markup class for class. See travel.tsx for the family's rules: live rows from the Space, nothing typed for a price,
// nothing drawn for a switched function that is off or has no rows.

const STRONG: CSSProperties = { color: 'var(--tv-text-strong)' }
const live = (metadata: Props | undefined) => readTravelLive(metadata?.space)
const pairs = (v: unknown) => arr(v).map((r) => ({ title: str(r.title), body: str(r.body), mark: str(r.mark) })).filter((r) => r.title)

// ── Inside a trip ───────────────────────────────────────────────────────────────────────────────────────────────────────────

function Itinerary({ p, pad, vis }: Common) {
  const days = pairs(p.rows)
  if (days.length === 0)
    return (
      <Sec pad={pad} vis={vis}>
        <Head label={str(p.label)} title={str(p.emptyHeading)} />
        <Empty title={str(p.emptyTitle)} text={str(p.emptyText)} />
      </Sec>
    )
  return (
    <Sec pad={pad} vis={vis}>
      <div className="tv-itinwrap" data-el-group>
        <div data-el-group>
          <Head label={str(p.label)} title={str(p.title)} lead={str(p.lead)} />
          <div className="tv-itin" data-el="rows">
            <hr className="tv-route tv-route--v" />
            {days.map((d, i) => (
              <div key={i} className="tv-day">
                <span className="tv-day__n"><Mark name={d.mark || 'sun'} size={24} /></span>
                <div>
                  <span className="tv-label">Day {i + 1}</span>
                  <h3>{d.title}</h3>
                  <p>{d.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <aside className="tv-itin__aside" data-el-group>
          <Ph src={img(p.image)} ratio="45" alt={str(p.alt)} crop={str(p.crop)} el="image" />
          {(str(p.noteStrong) || str(p.noteText)) && (
            <div className="tv-card tv-card--pad tv-itin__note" data-el="noteText">
              <Mark name="flame" size={26} />
              <p className="tv-small">
                {str(p.noteStrong) && <strong>{str(p.noteStrong)}</strong>} {str(p.noteText)}
              </p>
            </div>
          )}
        </aside>
      </div>
    </Sec>
  )
}

function Included({ p, pad, vis }: Common) {
  const yes = arr(p.included).map((r) => str(r.title)).filter(Boolean)
  const no = arr(p.excluded).map((r) => str(r.title)).filter(Boolean)
  if (yes.length === 0 && no.length === 0) return null
  const li = (list: string[], icon: 'check' | 'close') => list.map((x, i) => <li key={i}><Ic name={icon} /><span>{x}</span></li>)
  return (
    <Sec pad={pad} vis={vis}>
      <Head label={str(p.label)} title={str(p.title)} lead={str(p.lead)} />
      <div className="tv-incl" data-el-group>
        {yes.length > 0 && (
          <div className="tv-card tv-card--pad" data-el="included">
            <h2 className="tv-t-sm">{str(p.includedTitle)}</h2>
            <ul className="tv-ticks">{li(yes, 'check')}</ul>
          </div>
        )}
        {no.length > 0 && (
          <div className="tv-card tv-card--pad" data-el="excluded">
            <h2 className="tv-t-sm">{str(p.excludedTitle)}</h2>
            <ul className="tv-ticks tv-ticks--no">{li(no, 'close')}</ul>
          </div>
        )}
      </div>
    </Sec>
  )
}

const ROOM_CTA: Record<TravelLiveRoom['status'], string> = { open: 'Hold this room', few: 'Hold this room', soldout: 'Join the waitlist', closed: 'Sales closed', past: 'Trip finished' }

/** The rooms of the next trip: its ticket tiers, each with the tier's own price label. No tiers yet says so and offers the letter;
 *  a deposit tier adds the two-payment note under the rooms. Nothing here is typed by the owner but the headings. */
function Rooms({ p, metadata, now = new Date(), pad, vis }: Common) {
  const bag = live(metadata)
  const rooms = travelRows(bag?.rooms)
  if (rooms.length === 0)
    return (
      <Sec id="rooms" kind="sunken" pad={pad} vis={vis}>
        <Head label={str(p.label)} title={str(p.emptyHeading)} />
        <Empty title={str(p.emptyTitle)} text={str(p.emptyText)} letter metadata={metadata} />
      </Sec>
    )
  const tripPast = (tripsOf(metadata, now).next[0]?.status ?? 'open') === 'past'
  const allPast = tripPast || rooms.every((r) => r.status === 'past')
  const deposit = bag?.deposit
  return (
    <Sec id="rooms" kind="sunken" pad={pad} vis={vis}>
      <Head label={str(p.label)} title={allPast ? str(p.pastTitle) : str(p.title)} lead={str(p.lead)} />
      <div className="tv-grid" data-el="rows">
        {rooms.map((r) => {
          const st = allPast ? 'past' : r.status
          return (
            <article key={r.id} className="tv-card tv-room">
              <Ph src={img(r.image ?? '')} ratio="43" alt={r.name} />
              <div className="tv-room__body">
                <div className="tv-row" style={{ justifyContent: 'space-between' }}><h3>{r.name}</h3></div>
                {r.meta && <p className="tv-small tv-muted tv-meta"><Mark name="bed" size={20} />{r.meta}</p>}
                <div className="tv-room__price">{r.price}</div>
              </div>
              <div className="tv-room__foot tv-perf">
                <StatusChip t={{ status: st, left: r.left, group: r.of }} />
                <Btn label={ROOM_CTA[st]} href={r.href ?? ''} metadata={metadata} className={cls(st === 'soldout' && 'tv-btn--quiet', 'tv-btn--block')} off={st === 'closed' || st === 'past'} />
              </div>
            </article>
          )
        })}
      </div>
      {p.variant === 'deposit' && !allPast && deposit?.on === true && str(deposit.amount) && (
        <div className="tv-holdnote" data-el="holdNote">
          <b>1</b>
          <p><strong>Hold your spot with {str(deposit.amount)} today.</strong> The bed is yours the second it lands.</p>
          <b>2</b>
          <p><strong>Pay the rest by {str(deposit.due)}.</strong> We will nudge you 14 days before. Both payments show on your receipt.</p>
        </div>
      )}
    </Sec>
  )
}

function BeforeYouGo({ p, metadata, pad, vis }: Common) {
  if (live(metadata)?.travelerForm?.on !== true) return null
  const items = pairs(p.rows)
  return (
    <Sec pad={pad} vis={vis}>
      <div className="tv-split" style={{ alignItems: 'start' }} data-el-group>
        <div data-el-group>
          <Head label={str(p.label)} title={str(p.title)} lead={str(p.lead)} />
          <dl className="tv-iconlist" data-el="rows">
            {items.map((x, i) => (
              <div key={i}>
                <span className="tv-tile"><Mark name={x.mark || ['bowl', 'train', 'heart'][i % 3]} size={24} /></span>
                <div><dt>{x.title}</dt><dd>{x.body}</dd></div>
              </div>
            ))}
          </dl>
        </div>
        <aside className="tv-card tv-card--pad tv-stack tv-private" data-el-group>
          <Ic name="shield" />
          <h3 className="tv-t-sm" data-el="privateTitle">{str(p.privateTitle)}</h3>
          <p className="tv-small" data-el="privateText">{str(p.privateText)}</p>
          <hr className="tv-route" />
          {str(p.privateNote) && <p className="tv-xs tv-muted" data-el="privateNote"><Ic name="clock" /> {str(p.privateNote)}</p>}
        </aside>
      </div>
    </Sec>
  )
}

function FirstDay({ p, pad, vis }: Common) {
  const items = pairs(p.rows)
  if (items.length === 0) return null
  return (
    <Sec pad={pad} vis={vis}>
      <div className="tv-feature tv-feature--flip" data-el-group>
        <div className="tv-feature__body" data-el-group>
          {str(p.label) && <span className="tv-label tv-label--accent" data-el="label">{str(p.label)}</span>}
          <h2 data-el="title">{str(p.title)}</h2>
          {str(p.lead) && <p className="tv-lead" data-el="lead">{str(p.lead)}</p>}
          <dl className="tv-iconlist" data-el="rows">
            {items.map((x, i) => (
              <div key={i}>
                <span className="tv-tile"><Mark name={x.mark || ['table', 'train', 'hat', 'heart'][i % 4]} size={24} /></span>
                <div><dt>{x.title}</dt><dd>{x.body}</dd></div>
              </div>
            ))}
          </dl>
        </div>
        <div className="tv-feature__photo" data-el="image"><Ph src={img(p.image)} ratio="45" alt={str(p.alt)} crop={str(p.crop)} /></div>
      </div>
    </Sec>
  )
}

function GettingThere({ p, pad, vis }: Common) {
  const items = pairs(p.rows)
  if (items.length === 0) return null
  return (
    <Sec pad={pad} vis={vis}>
      <Head label={str(p.label)} title={str(p.title)} lead={str(p.lead)} />
      <div className="tv-band" data-el="rows">{items.map((g, i) => <BandItem key={i} mark={g.mark || ['train', 'pin', 'palm'][i % 3]} title={g.title} body={g.body} />)}</div>
    </Sec>
  )
}

/** A QR that is a drawing: the real one arrives by email the day before. */
function Arrival({ p, metadata, now = new Date(), pad, vis }: Common) {
  if (live(metadata)?.checkin?.on !== true) return null
  const t = tripsOf(metadata, now).next[0]
  return (
    <Sec kind="sunken" pad={pad} vis={vis}>
      <div className="tv-split" style={{ alignItems: 'center' }} data-el-group>
        <div className="tv-stack" data-el-group>
          {str(p.label) && <span className="tv-label tv-label--accent" data-el="label">{str(p.label)}</span>}
          <h2 className="tv-t-md" data-el="title">{str(p.title)}</h2>
          {str(p.text) && <p data-el="text">{str(p.text)}</p>}
        </div>
        <article className="tv-card tv-welcome" style={{ justifySelf: 'center' }} data-el-group>
          {str(p.cardLabel) && <span className="tv-label" data-el="cardLabel">{str(p.cardLabel)}</span>}
          {str(p.cardTitle) && <h3 className="tv-t-sm" data-el="cardTitle">{str(p.cardTitle)}</h3>}
          <div className="tv-qr" role="img" aria-label="QR code, shown as a drawing" />
          {t && <p className="tv-small tv-muted" data-el="trip">{[t.title, t.dates].filter(Boolean).join('. ')}</p>}
        </article>
      </div>
    </Sec>
  )
}

// ── People ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function Hosts({ p, metadata, pad, vis }: Common) {
  const hosts = hostsOf(p.hosts, metadata)
  if (hosts.length === 0) return null
  const h = <Head label={str(p.label)} title={str(p.title)} lead={str(p.lead)} />
  if (p.variant === 'grid')
    return (
      <Sec pad={pad} vis={vis}>
        <Head label={str(p.gridLabel)} title={str(p.gridTitle)} />
        <div className="tv-grid tv-grid--4" data-el="hosts">
          {hosts.map((x, i) => (
            <div key={i} className="tv-host tv-host--row">
              <Avatar init={x.init} className={x.guide ? 'tv-avatar--gold' : undefined} photo={x.photo} />
              <div>
                <strong>{x.name}</strong>
                <div className="tv-xs tv-muted">{x.role}</div>
              </div>
            </div>
          ))}
        </div>
      </Sec>
    )
  return (
    <Sec pad={pad} vis={vis}>
      <div className="tv-people" data-el-group>
        <div className="tv-people__photo" data-el="image"><Ph src={img(p.image)} ratio="45" alt={str(p.alt)} crop={str(p.crop)} /></div>
        <div data-el-group>
          {h}
          <div className="tv-people__list" data-el="hosts">
            {hosts.map((x, i) => (
              <div key={i} className="tv-person">
                <Avatar init={x.init} className={x.guide ? 'tv-avatar--gold' : undefined} photo={x.photo} />
                <div>
                  <div className="tv-row" style={{ gap: '10px' }}>
                    <h3 className="tv-t-sm">{x.name}</h3>
                    <span className={cls('tv-chip', x.guide && 'tv-chip--gold')}><Ic name={x.guide ? 'compass' : 'user'} />{x.role}</span>
                  </div>
                  {x.bio && <p className="tv-small">{x.bio}</p>}
                </div>
              </div>
            ))}
          </div>
          <Btn label={str(p.buttonLabel)} href={str(p.buttonHref)} metadata={metadata} className="tv-btn--ghost" icon="arrow" style={{ marginTop: '20px' }} el="buttonLabel" />
        </div>
      </div>
    </Sec>
  )
}

function Partners({ p, pad, vis }: Common) {
  const items = pairs(p.rows)
  if (items.length === 0) return null
  return (
    <Sec kind="sunken" pad={pad} vis={vis}>
      <Head label={str(p.label)} title={str(p.title)} lead={str(p.lead)} />
      <div className="tv-band" data-el="rows">{items.map((x, i) => <BandItem key={i} mark={x.mark || ['tent', 'sun', 'wave'][i % 3]} title={x.title} body={x.body} />)}</div>
    </Sec>
  )
}

/** The trip group: the Space's first circle, its member count and the door into it. First names only; no member is named here. */
function Group({ p, metadata, pad, vis }: Common) {
  const circle = ((metadata?.space as { community?: SpaceCircleItem[] } | undefined)?.community ?? []).find((c) => c.name?.trim())
  if (!circle) return null
  const count = circle.memberCount
  const hello = [count > 0 ? `${count} ${count === 1 ? 'traveler has' : 'travelers have'} said hello.` : '', str(p.note)].filter(Boolean).join(' ')
  return (
    <Sec pad={pad} vis={vis}>
      <div className="tv-split" style={{ alignItems: 'center' }} data-el-group>
        <div className="tv-stack" data-el-group>
          {str(p.label) && <span className="tv-label tv-label--accent" data-el="label">{str(p.label)}</span>}
          <h2 className="tv-t-md" data-el="title">{str(p.title)}</h2>
          {str(p.text) && <p data-el="text">{str(p.text)}</p>}
        </div>
        <article className="tv-card tv-card--pad tv-stack" data-ground="card" data-el-group>
          <h3 className="tv-t-xs" data-el="name">{circle.name.trim()}</h3>
          {hello && <p className="tv-small tv-muted" data-el="note">{hello}</p>}
          <Btn label={str(p.buttonLabel)} href={`/circles/${circle.slug}`} metadata={metadata} className="tv-btn--quiet" el="buttonLabel" />
        </article>
      </div>
    </Sec>
  )
}

function Postcards({ p, metadata, now = new Date(), pad, vis }: Common) {
  const v = str(p.variant) || 'wall'
  if (v === 'figures') {
    const trips = tripsOf(metadata, now)
    const all = [...trips.next, ...trips.past]
    const figs = [
      { n: Math.max(0, ...all.map((t) => t.group ?? 0)), label: 'travelers at most' },
      { n: all.length, label: 'trips on the calendar so far' },
      { n: hostsOf(p.hosts, metadata).length, label: 'hosts and guides' },
    ].filter((f) => f.n > 0)
    if (figs.length === 0) return null
    return (
      <Sec pad={pad} vis={vis}>
        <Head label={str(p.figuresLabel)} title={str(p.figuresTitle)} lead={str(p.figuresLead)} />
        <div className="tv-figs" data-el="figures">{figs.map((f, i) => <div key={i}><b>{f.n}</b><span>{f.label}</span></div>)}</div>
      </Sec>
    )
  }
  const reviews = (spaceOf(metadata)?.reviews?.latest ?? []).filter((r) => r.body?.trim())
  const fromReviews = reviews.map((r) => {
    const d = storedWallClock((r as { createdAt?: string }).createdAt ?? null)
    return { quote: r.body.trim(), who: r.author?.displayName ?? '', trip: '', mon: d ? MONTHS[d.getUTCMonth()] : '', day: d ? String(d.getUTCDate()).padStart(2, '0') : '' }
  })
  const own = arr(p.rows).map((r) => ({ quote: str(r.quote), who: str(r.who), trip: str(r.trip), mon: str(r.mon), day: str(r.day) })).filter((r) => r.quote)
  const N = fromReviews.length ? fromReviews : own
  if (N.length === 0) return null
  const note = (n: (typeof N)[number], i: number) => (
    <article key={i} className="tv-note tv-note--card">
      <div className="tv-note__msg">
        <p>{n.quote}</p>
        {[n.who, n.trip].filter(Boolean).join(', ') && <span className="tv-meta"><Mark name="heart" size={16} />{[n.who, n.trip].filter(Boolean).join(', ')}</span>}
      </div>
      <div className="tv-note__addr">
        <span className="tv-cancel">
          <span className="tv-postage"><Mark name={['wave', 'sun', 'palm', 'flame', 'tent'][n.quote.length % 5]} size={26} /></span>
          {n.mon && n.day && <Stamp mon={n.mon} day={n.day} />}
        </span>
        <span className="tv-note__lines"><i>{str(p.addressLine)}</i><i /><i /></span>
      </div>
    </article>
  )
  if (v === 'quote')
    return (
      <Sec pad={pad} vis={vis}>
        <figure className="tv-quote" style={{ margin: 0 }} data-el="rows.0">
          <Mark name="arrow" size={36} />
          <blockquote>{N[0].quote}</blockquote>
          {[N[0].who, N[0].trip].filter(Boolean).join(', ') && <figcaption className="tv-row"><span className="tv-small">{[N[0].who, N[0].trip].filter(Boolean).join(', ')}</span></figcaption>}
        </figure>
      </Sec>
    )
  return (
    <Sec pad={pad} vis={vis}>
      <Head label={str(p.label)} title={str(p.title)} lead={str(p.lead)} />
      <div className="tv-voices" data-el-group>
        <figure className="tv-voices__big" data-el="rows.0">
          <Mark name="arrow" size={36} />
          <blockquote>{N[0].quote}</blockquote>
          {[N[0].who, N[0].trip].filter(Boolean).join(', ') && <figcaption className="tv-row"><span className="tv-meta"><Mark name="heart" size={16} />{[N[0].who, N[0].trip].filter(Boolean).join(', ')}</span></figcaption>}
        </figure>
        {N.length > 1 && <div className="tv-voices__rest" data-el="rows">{N.slice(1, 4).map((n, i) => note(n, i + 1))}</div>}
      </div>
    </Sec>
  )
}

function Gallery({ p, pad, vis }: Common) {
  const frames = arr(p.images).map((f) => ({ src: img(f.image), alt: str(f.alt), crop: str(f.crop) })).filter((f) => f.src)
  if (frames.length === 0) return null
  const v = str(p.variant) || 'mosaic'
  const h = <Head label={str(p.label)} title={str(p.title)} />
  const caption = str(p.caption)
  if (v === 'mosaic')
    return (
      <Sec pad={pad} vis={vis}>
        {h}
        <div className="tv-mosaic" data-el="images">{frames.slice(0, 6).map((f, i) => <Ph key={i} src={f.src} alt={f.alt} crop={f.crop} />)}</div>
      </Sec>
    )
  if (v === 'carousel')
    return (
      <section className={cls('tv-sec', pad, vis)}>
        <div className="tv-wrap" data-el-root>{h}</div>
        <div className="tv-carousel">{frames.slice(0, 6).map((f, i) => <Postcard key={i} src={f.src} crop={f.crop} caption={[`Frame ${i + 1}`, caption].filter(Boolean).join('. ')} />)}</div>
      </section>
    )
  return (
    <Sec pad={pad} vis={vis}>
      {h}
      <div className="tv-stack" style={{ gap: '28px' }} data-el-group>
        <div className="tv-sheet" data-el="images">
          {frames.map((f, i) => <Ph key={i} src={f.src} ratio="32" alt={f.alt} crop={f.crop} />)}
          <div className="tv-sheet__cap">
            {caption && <span>{caption}</span>}
            <span>{frames.length} {frames.length === 1 ? 'frame' : 'frames'}</span>
          </div>
        </div>
      </div>
    </Sec>
  )
}

// ── Talk ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Talk first: the Space's booking door. The day and time picker is the booking product's own, so the card hands the visitor to it. */
function Call({ p, metadata, pad, vis }: Common) {
  const booking = spaceOf(metadata)?.booking
  if (booking?.enabled !== true || !booking.href) return null
  const host = hostsOf(p.hosts, metadata)[0] as Host | undefined
  const minutes = str(p.minutes) || '15'
  const what = pairs(p.rows)
  const who = (
    <div className="tv-host tv-host--row" data-el="hosts">
      {host && <Avatar init={host.init} photo={host.photo} />}
      <div>
        <strong style={STRONG}>{host ? `${minutes} minutes with ${host.name}` : `${minutes} minutes with a host`}</strong>
        <div className="tv-xs tv-muted">{str(p.whoLine)}</div>
      </div>
    </div>
  )
  return (
    <Sec kind="sunken" pad={pad} vis={vis}>
      <div className="tv-split" data-el-group>
        <div className="tv-stack" style={{ gap: '20px' }} data-el-group>
          {str(p.label) && <span className="tv-label tv-label--accent" data-el="label">{str(p.label)}</span>}
          <h2 className="tv-t-md" data-el="title">{str(p.title)}</h2>
          {str(p.text) && <p data-el="text">{str(p.text)}</p>}
          {p.variant === 'page' && what.length > 0 && (
            <div className="tv-rows" data-el="rows">
              {what.map((w, i) => (
                <div key={i}>
                  <span className="tv-rows__n"><Ic name={(['message', 'check', 'clock'] as const)[i % 3]} /></span>
                  <div><h3>{w.title}</h3><p className="tv-small">{w.body}</p></div>
                </div>
              ))}
            </div>
          )}
        </div>
        <article className="tv-card tv-card--pad tv-stack" data-ground="canvas" style={{ gap: '20px' }} data-el-group>
          {who}
          <hr className="tv-route" aria-hidden="true" />
          <div className="tv-picker" data-el="buttonLabel"><Btn label={str(p.buttonLabel)} href={booking.href ?? ''} metadata={metadata} className="tv-btn--block" /></div>
        </article>
      </div>
    </Sec>
  )
}

function Ask({ p, metadata, pad, vis }: Common) {
  const info = (metadata?.space as { profile?: { email?: string; phone?: string; address?: string } } | undefined)?.profile
  const host = hostsOf(p.hosts, metadata)[0] as Host | undefined
  const reply = host && str(p.replyTime) && (
    <div className="tv-reply" data-el="replyTime">
      <Avatar init={host.init} className="tv-avatar--sm" photo={host.photo} />
      <p className="tv-small"><strong style={STRONG}>{host.name} writes back within {str(p.replyTime)}.</strong> {str(p.replyNote)}</p>
    </div>
  )
  const email = str(p.email) || str(info?.email)
  const phone = str(p.phone) || str(info?.phone)
  const city = str(p.city) || str(info?.address)
  if (p.variant === 'card')
    return (
      <Sec pad={pad} vis={vis}>
        <article className="tv-card tv-card--pad" style={{ maxWidth: '520px', display: 'grid', gap: '16px' }} data-el-group>
          <h2 className="tv-t-sm" data-el="title">{str(p.title)}</h2>
          {reply}
          {(email || phone) && (
            <dl className="tv-facts" style={{ gridTemplateColumns: '1fr' }} data-el="email">
              {email && <div><dt>Email</dt><dd>{email}</dd></div>}
              {phone && <div><dt>Phone</dt><dd>{phone}</dd></div>}
            </dl>
          )}
          <Btn label={str(p.buttonLabel)} href={str(p.buttonHref)} metadata={metadata} className="tv-btn--quiet" el="buttonLabel" />
        </article>
      </Sec>
    )
  return (
    <Sec pad={pad} vis={vis}>
      <div className="tv-split" data-el-group>
        <div className="tv-stack" style={{ gap: '20px' }} data-el-group>
          <Head label={str(p.label)} title={str(p.title)} lead={str(p.lead)} flush />
          {reply}
          {(email || phone || city) && (
            <dl className="tv-facts" data-el="email">
              {email && <div><dt>Email</dt><dd>{email}</dd></div>}
              {phone && <div><dt>Phone</dt><dd>{phone}</dd></div>}
              {city && <div><dt>Where</dt><dd>{city}</dd></div>}
            </dl>
          )}
        </div>
        <TravelAskForm slug={slugOf(metadata)} title={str(p.formTitle)} sub={str(p.formSub)} nameLabel="First name" emailLabel="Email" questionLabel="Your question" questionPlaceholder="Ask anything" buttonLabel={str(p.buttonLabel)} done={str(p.done)} />
      </div>
    </Sec>
  )
}

function Faq({ p, metadata, pad, vis }: Common) {
  const fromSpace = (spaceOf(metadata)?.faqs ?? []).map((f) => ({ question: str(f.question), answer: str(f.answer) }))
  const own = arr(p.rows).map((r) => ({ question: str(r.question), answer: str(r.answer) }))
  const rowsIn = (fromSpace.length ? fromSpace : own).filter((f) => f.question && f.answer)
  if (rowsIn.length === 0) return null
  const h = <Head label={str(p.label)} title={str(p.title)} />
  if (p.variant === 'accordion')
    return (
      <Sec pad={pad} vis={vis}>
        {h}
        <div style={{ maxWidth: '820px' }} data-el="rows">
          {rowsIn.map((f, i) => (
            <details key={i} className="tv-acc" open={i === 0}>
              <summary>{f.question}<Ic name="plus" /></summary>
              <p>{f.answer}</p>
            </details>
          ))}
        </div>
      </Sec>
    )
  return (
    <Sec pad={pad} vis={vis}>
      {h}
      <div className="tv-faq2" data-el="rows">
        {rowsIn.map((f, i) => (
          <div key={i}>
            <h3>{f.question}</h3>
            <p className="tv-small">{f.answer}</p>
          </div>
        ))}
      </div>
    </Sec>
  )
}

function Business({ p, metadata, pad, vis }: Common) {
  const info = (metadata?.space as { profile?: { address?: string } } | undefined)?.profile
  const facts = arr(p.rows)
    .map((r, i) => ({ label: str(r.label), value: str(r.value) || (/^based in$/i.test(str(r.label)) ? str(info?.address) : ''), icon: (['shield', 'pin', 'event', 'circle'] as const)[i % 4] }))
    .filter((r) => r.label && r.value)
  if (facts.length === 0) return null
  return (
    <Sec kind="tight" pad={pad} vis={vis}>
      <dl className="tv-facts" data-el="rows">
        {facts.map((b, i) => (
          <div key={i}>
            <dt><Ic name={b.icon} />{b.label}</dt>
            <dd>{b.value}</dd>
          </div>
        ))}
      </dl>
    </Sec>
  )
}

// ── Stay close ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

function Letter({ p, metadata, pad, vis }: Common) {
  const form = <LetterForm metadata={metadata} anchor />
  if (p.variant === 'inline')
    return (
      <Sec kind="tight" pad={pad} vis={vis}>
        <div style={{ maxWidth: '560px' }} data-el-group>
          {str(p.inlineTitle) && <h2 className="tv-t-xs" style={{ marginBottom: '12px' }} data-el="inlineTitle">{str(p.inlineTitle)}</h2>}
          <div style={{ display: 'contents' }} data-el="form">{form}</div>
        </div>
      </Sec>
    )
  return (
    <Sec pad={pad} vis={vis}>
      <div className="tv-envelope" data-el-group>
        <div className="tv-envelope__in" data-el-group>
          <div className="tv-stack" data-el-group>
            {str(p.label) && <span className="tv-label tv-label--accent" data-el="label">{str(p.label)}</span>}
            <h2 data-el="title">{str(p.title)}</h2>
            {str(p.text) && <p data-el="text">{str(p.text)}</p>}
          </div>
          <div data-el="form">{form}</div>
          <span className="tv-envelope__stamp" aria-hidden="true">
            <span className="tv-postage"><Mark name="letter" size={26} /></span>
            <Stamp mon={str(p.stampTop) || 'By'} day={str(p.stampMain) || 'air'} className="tv-stamp--teal" />
          </span>
        </div>
      </div>
    </Sec>
  )
}

function Journal({ p, metadata, pad, vis }: Common) {
  const P = travelRows(live(metadata)?.posts)
  if (P.length === 0)
    return (
      <Sec pad={pad} vis={vis}>
        <Head label={str(p.label)} title={str(p.emptyHeading)} />
        <Empty title={str(p.emptyTitle)} text={str(p.emptyText)} />
      </Sec>
    )
  const row = (r: TravelLiveRow, i: number) => (
    <Tap key={i} to={hrefOf(r.href ?? '', metadata)} className="tv-post">
      <div>
        {r.meta && <span className="tv-label">{r.meta}</span>}
        <h3>{r.name}</h3>
        {r.body && <p className="tv-small">{r.body}</p>}
      </div>
      <Ph src={img(r.image ?? '')} ratio="43" alt={r.name} />
    </Tap>
  )
  if (p.variant === 'featured') {
    const f = P[0]
    return (
      <Sec pad={pad} vis={vis}>
        <Tap to={hrefOf(f.href ?? '', metadata)} className="tv-feature tv-feature--link" el="rows">
          <div className="tv-feature__photo"><Ph src={img(f.image ?? '')} ratio="43" alt={f.name} /></div>
          <div className="tv-feature__body">
            {f.meta && <span className="tv-label tv-label--accent">{f.meta}</span>}
            <h2 className="tv-t-md">{f.name}</h2>
            {f.body && <p className="tv-lead">{f.body}</p>}
            {str(p.buttonLabel) && <span className="tv-btn tv-btn--ghost" style={{ justifySelf: 'start' }}>{str(p.buttonLabel)} <Ic name="arrow" /></span>}
          </div>
        </Tap>
      </Sec>
    )
  }
  return (
    <Sec pad={pad} vis={vis}>
      <Head label={str(p.label)} title={str(p.title)} />
      <div data-el="rows">{P.map(row)}</div>
    </Sec>
  )
}

function Prep({ p, metadata, pad, vis }: Common) {
  const journeys = spaceOf(metadata)?.practices?.journeys ?? []
  if (journeys.length === 0) return null
  const prep = pairs(p.rows).map((x, i) => ({ ...x, mark: x.mark || ['sun', 'palm', 'letter'][i % 3] }))
  if (prep.length === 0) return null
  return (
    <Sec pad={pad} vis={vis}>
      <Head label={str(p.label)} title={str(p.title)} lead={str(p.lead)} />
      <div className="tv-steps" data-el="rows">
        <hr className="tv-route" />
        {prep.map((x, i) => (
          <div key={i} className="tv-station tv-station--ic">
            <span className="tv-tile"><Mark name={x.mark} size={26} /></span>
            <h3>{x.title}</h3>
            <p className="tv-small">{x.body}</p>
          </div>
        ))}
      </div>
      <Btn label={str(p.buttonLabel)} href={`/journeys/${journeys[0].slug}`} metadata={metadata} className="tv-btn--ghost" icon="arrow" style={{ marginTop: '24px' }} el="buttonLabel" />
    </Sec>
  )
}

function Alumni({ p, metadata, pad, vis }: Common) {
  const plans = travelRows(live(metadata)?.plans)
  if (plans.length === 0) return null
  const plan = (r: TravelLiveRow, el?: string) => (
    <article className="tv-card tv-room" data-el={el}>
      <div className="tv-room__body">
        <h3>{r.name}</h3>
        {r.price && <div className="tv-room__price">{r.price}</div>}
        <ul className="tv-ticks">
          {r.body.split(' · ').filter(Boolean).map((x, i) => <li key={i}><Ic name="check" /><span className="tv-small">{x}</span></li>)}
        </ul>
      </div>
      <div className="tv-room__foot tv-perf">
        <Btn label={`Join ${r.name.toLowerCase()}`} href={r.href ?? ''} metadata={metadata} className="tv-btn--quiet tv-btn--block" />
      </div>
    </article>
  )
  if (p.variant === 'tiers')
    return (
      <Sec kind="sunken" pad={pad} vis={vis}>
        <Head label={str(p.label)} title={str(p.title)} />
        <div className="tv-grid tv-grid--plans" style={{ maxWidth: '900px' }} data-el="rows">{plans.map((r) => <div key={r.id} style={{ display: 'contents' }}>{plan(r)}</div>)}</div>
      </Sec>
    )
  return (
    <Sec kind="sunken" pad={pad} vis={vis}>
      <div className="tv-split" style={{ alignItems: 'center' }} data-el-group>
        <div className="tv-stack" data-el-group>
          {str(p.label) && <span className="tv-label tv-label--accent" data-el="label">{str(p.label)}</span>}
          <h2 className="tv-t-md" data-el="title">{str(p.title)}</h2>
          {str(p.text) && <p data-el="text">{str(p.text)}</p>}
        </div>
        {plan(plans[0], 'rows')}
      </div>
    </Sec>
  )
}

function Gift({ p, metadata, pad, vis }: Common) {
  const gift = live(metadata)?.gift
  const amounts = gift?.on === true && Array.isArray(gift.amounts) ? gift.amounts.map((a) => str(a)).filter(Boolean) : []
  if (amounts.length === 0) return null
  const to = gift?.href ?? str(p.buttonHref)
  const featured = amounts[Math.min(1, amounts.length - 1)]
  return (
    <Sec pad={pad} vis={vis}>
      <div className="tv-split" style={{ alignItems: 'center' }} data-el-group>
        <article className="tv-card tv-giftcard" data-ground="deep" style={{ maxWidth: '480px' }} data-el-group>
          <div className="tv-trip__body" style={{ minHeight: '170px' }} data-el-group>
            <div className="tv-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} data-el-group>
              {str(p.cardLabel) && <span className="tv-label" data-el="cardLabel">{str(p.cardLabel)}</span>}
              <Stamp mon={str(p.stampTop) || 'Any'} day={str(p.stampMain) || 'trip'} className="tv-stamp--gold" />
            </div>
            <h3 data-el="name">{siteName(p, metadata)}</h3>
          </div>
          <dl className="tv-stub tv-perf" style={{ margin: 0, gridTemplateColumns: '1fr auto' }} data-el-group>
            {str(p.cardFor) && <div data-el="cardFor"><dt>For</dt><dd>{str(p.cardFor)}</dd></div>}
            <div data-el="amounts"><dt>Value</dt><dd>{featured}</dd></div>
          </dl>
        </article>
        <div className="tv-stack" style={{ gap: '18px' }} data-el-group>
          {str(p.label) && <span className="tv-label tv-label--accent" data-el="label">{str(p.label)}</span>}
          <h2 className="tv-t-md" data-el="title">{str(p.title)}</h2>
          {str(p.text) && <p data-el="text">{str(p.text)}</p>}
          <div className="tv-row" data-el="amounts">
            {amounts.map((a, i) => <Tap key={i} to={hrefOf(to, metadata)} className="tv-btn tv-btn--quiet">{a}</Tap>)}
          </div>
          <Btn label={str(p.buttonLabel)} href={to} metadata={metadata} style={{ justifySelf: 'start' }} el="buttonLabel" />
        </div>
      </div>
    </Sec>
  )
}

function Shop({ p, metadata, pad, vis }: Common) {
  const P = travelRows(live(metadata)?.shop)
  if (P.length === 0) return null
  const c = (r: TravelLiveRow, el?: string) => (
    <Tap to={hrefOf(r.href ?? '', metadata)} className="tv-prod" el={el}>
      <Ph src={img(r.image ?? '')} ratio="11" alt={r.name} />
      <div>
        <h3>{r.name}</h3>
        {r.meta && <p className="tv-small tv-muted">{r.meta}</p>}
        {r.price && <p style={{ ...STRONG, fontWeight: 600, marginTop: '4px' }}>{r.price}</p>}
      </div>
    </Tap>
  )
  if (p.variant === 'featured') {
    const f = P[0]
    return (
      <Sec pad={pad} vis={vis}>
        <div className="tv-split" style={{ alignItems: 'center' }} data-el-group>
          <Ph src={img(f.image ?? '')} ratio="43" alt={f.name} el="image" />
          <div className="tv-stack" data-el-group>
            {str(p.featuredLabel) && <span className="tv-label tv-label--accent" data-el="featuredLabel">{str(p.featuredLabel)}</span>}
            <h2 className="tv-t-md" data-el="title">{f.name}</h2>
            {(f.body || f.meta) && <p data-el="text">{f.body || f.meta}</p>}
            {f.price && <p style={{ ...STRONG, fontWeight: 600 }} data-el="price">{f.price}</p>}
            <Btn label={str(p.buttonLabel)} href={f.href ?? ''} metadata={metadata} className="tv-btn--quiet" style={{ justifySelf: 'start' }} el="buttonLabel" />
          </div>
        </div>
      </Sec>
    )
  }
  return (
    <Sec pad={pad} vis={vis}>
      <Head label={str(p.label)} title={str(p.title)} lead={str(p.lead)} />
      <div className="tv-grid tv-grid--4" data-el="rows">{P.map((r) => <div key={r.id} style={{ display: 'contents' }}>{c(r)}</div>)}</div>
    </Sec>
  )
}

// ── Close ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function Close({ p, metadata, now = new Date(), pad, vis }: Common) {
  const t = tripsOf(metadata, now).next[0]
  const hosts = hostsOf(p.hosts, metadata)
  const title = str(p.title)
  if (!title) return null
  const line = [
    t ? `The table is set for ${t.mon} ${Number(t.day)}.` : '',
    t && t.left !== null ? `${t.left} ${t.left === 1 ? 'seat' : 'seats'} left.` : '',
    hosts.length ? `Come meet ${namesOf(hosts)}.` : '',
    str(p.text),
  ]
    .filter(Boolean)
    .join(' ')
  const to = t?.href ?? str(p.primaryHref)
  const primary = <Btn label={str(p.primaryLabel)} href={to} metadata={metadata} className="tv-btn--lg" icon="arrow" el="primaryLabel" />
  if (p.variant === 'center')
    return (
      <Sec pad={pad} vis={vis}>
        <div className="tv-center" data-el-group>
          <Mark name="compass" size={40} />
          <h2 data-el="title">{title}</h2>
          {line && <p data-el="text">{line}</p>}
          {primary}
        </div>
      </Sec>
    )
  return (
    <section className={cls('tv-closer', pad, vis)}>
      <Ph src={img(p.image)} alt={str(p.alt)} crop={str(p.crop)} />
      <div className="tv-wrap tv-closer__in" data-el-root>
        {t && t.left !== null && t.group !== null && (
          <div className="tv-admit tv-admit--photo" data-el="admit">
            <span>Boarding {t.mon} {t.day}</span>
            <span className="tv-admit__dots" />
            <span>{t.left} of {t.group} seats left</span>
          </div>
        )}
        <h2 data-el="title">{title}</h2>
        {line && <p data-el="text">{line}</p>}
        <div className="tv-row" data-el-group>
          {primary}
          <Btn label={str(p.secondaryLabel)} href={str(p.secondaryHref)} metadata={metadata} className="tv-btn--lg tv-btn--onphoto" icon="clock" iconFirst el="secondaryLabel" />
        </div>
      </div>
    </section>
  )
}

// ── Registry ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const travelMoreBlocks: Record<string, ComponentConfig> = {
  TravelItinerary: block(
    'Travel itinerary',
    {
      variant: variantField(['days']),
      ...headFields,
      rows: markedRows('Days'),
      ...picFields,
      noteStrong: text('Note: the bold start'),
      noteText: area('Note: the rest'),
      emptyHeading: text('Heading with no days yet'),
      emptyTitle: text('Empty state: title'),
      emptyText: area('Empty state: line'),
    },
    {
      variant: 'days',
      label: 'Itinerary',
      title: 'How the week feels',
      lead: 'Loose on purpose. Day 4 has nothing in it, and it might be your favorite.',
      rows: [
        { title: 'Land and exhale', body: 'Tomás picks you up at 3. Drop your bag, walk down to the water, then your first dinner at the long table.', mark: 'train' },
        { title: 'The cove', body: 'A slow swim, a picnic on the rocks and an afternoon with absolutely nothing in it.', mark: 'wave' },
        { title: 'Hands in clay', body: 'Half a day with a potter in the next town. You get muddy. You keep what you make.', mark: 'bowl' },
        { title: 'Do nothing day', body: 'Sleep in. Read. Wander the headland. Or tag along on the market run if you feel like it.', mark: 'hat' },
        { title: 'Sound on the sand', body: 'Lie on the beach at dusk and let the sound wash over you. Then a fire.', mark: 'flame' },
        { title: 'The long walk', body: 'Nine easy miles of coast path with a packed lunch. The van follows for tired legs.', mark: 'steps' },
        { title: 'Last table', body: 'Pack slowly. One more long lunch, lots of hugs, then rides to the station by 2.', mark: 'table' },
      ],
      image: photo('table'),
      alt: 'Dinner at the long table',
      crop: '50,60,1.15',
      noteStrong: 'Evenings are the best part.',
      noteText: 'Dinner starts at six and nobody clears the table until someone finally asks.',
      emptyHeading: 'Day by day',
      emptyTitle: 'The day by day is on its way',
      emptyText: 'Your hosts are finishing the plan. Book a call and they will walk you through it.',
    },
    Itinerary,
  ),
  TravelIncluded: block(
    'Travel included',
    { variant: variantField(['split']), ...headFields, includedTitle: text('First card heading'), included: pairRows('What is included'), excludedTitle: text('Second card heading'), excluded: pairRows('What is not') },
    {
      variant: 'split',
      label: 'What you get',
      title: 'What is covered, and what is not',
      lead: 'No surprises at checkout. If you do not see it here, just ask.',
      includedTitle: 'What is included',
      included: ['Seven nights in the bed you pick', 'Every breakfast and dinner, plus four lunches', 'All the sessions, the clay and the rides around', 'A lift to and from the station'].map((t) => ({ title: t, body: '' })),
      excludedTitle: 'What is not',
      excluded: ['Getting yourself to the station', 'Travel insurance', 'Three lunches on your free days'].map((t) => ({ title: t, body: '' })),
    },
    Included,
  ),
  TravelRooms: block(
    'Travel rooms and prices (live)',
    {
      variant: variantField(['tiers', 'deposit']),
      ...headFields,
      pastTitle: text('Heading once the trip has been'),
      emptyHeading: text('Heading with no rooms yet'),
      emptyTitle: text('Empty state: title'),
      emptyText: area('Empty state: line'),
      holdNote: area('Deposit note: holding the spot', 'The deposit amount itself is read from the deposit tier.'),
      balanceNote: area('Deposit note: paying the rest', 'The due date itself is read from the balance tier.'),
    },
    {
      variant: 'tiers',
      label: 'Rooms and prices',
      title: 'Pick your bed',
      lead: 'Every price is for one person, and it is the whole price.',
      pastTitle: 'This trip has been',
      emptyHeading: 'Rooms and prices',
      emptyTitle: 'Rooms open soon',
      emptyText: 'Prices go up here the day booking opens. Get the letter and you will hear first.',
      holdNote: 'The bed is yours the second it lands.',
      balanceNote: 'We will nudge you 14 days before. Both payments show on your receipt.',
    },
    Rooms,
  ),
  TravelBeforeYouGo: block(
    'Travel before you go (switched)',
    { variant: variantField(['rows']), ...headFields, rows: markedRows('What we ask, and why'), privateTitle: text('Privacy card: heading'), privateText: area('Privacy card: line'), privateNote: text('Privacy card: small line') },
    {
      variant: 'rows',
      label: 'Before you go',
      title: 'Three things we will ask, and why',
      lead: 'Once you book we send a short traveler form. Four minutes, tops.',
      rows: [
        { title: 'Food', body: 'Allergies and anything you would rather not eat, so the kitchen has you covered.', mark: 'bowl' },
        { title: 'Getting there', body: 'When you land, so Tomás is waiting.', mark: 'train' },
        { title: 'Anything else', body: 'Whatever would help us look after you. Only your two hosts ever see it.', mark: 'heart' },
      ],
      privateTitle: 'Your answers stay private',
      privateText: 'Only your two hosts read the traveler form. Nothing from it appears on the site, in the group or in any email.',
      privateNote: 'About 4 minutes. You can change your answers until 7 days before the trip.',
    },
    BeforeYouGo,
  ),
  TravelFirstDay: block(
    'Travel first day',
    { variant: variantField(['card']), label: text('Small label'), title: area('Heading'), lead: area('Line under the heading'), rows: markedRows('What the day holds'), ...picFields },
    {
      variant: 'card',
      label: 'What to expect',
      title: 'Your first day',
      lead: 'You step off the train a little tired, and someone is already smiling and saying your name.',
      rows: [
        { title: 'Who will be there', body: '8 to 12 people. Most of them came alone too.', mark: 'table' },
        { title: 'The timing', body: 'Roll in by 3. Dinner is at 6.', mark: 'train' },
        { title: 'What to pack', body: 'Swim things, something warm, shoes you can walk in.', mark: 'hat' },
        { title: 'Who meets you', body: 'Tomás, at the station, holding a sign with your first name on it.', mark: 'heart' },
      ],
      image: photo('arrival'),
      alt: 'A guide greeting a traveler on a small train platform',
      crop: '',
    },
    FirstDay,
  ),
  TravelGettingThere: block(
    'Travel getting there',
    { variant: variantField(['rows']), label: text('Small label'), title: area('Heading'), lead: area('Line under the heading'), rows: markedRows('Ways to arrive') },
    {
      variant: 'rows',
      label: 'Getting there',
      title: 'Easier than it sounds',
      lead: '',
      rows: [
        { title: 'By train', body: 'The station is 20 minutes from the house. We meet the 2:40 train.', mark: 'train' },
        { title: 'By car', body: 'There is room for 6 cars at the house. Just tell us on the traveler form.', mark: 'pin' },
        { title: 'By air', body: 'The nearest airport is 90 minutes away. We can help you share a ride.', mark: 'palm' },
      ],
    },
    GettingThere,
  ),
  TravelArrival: block(
    'Travel arrival (switched)',
    { variant: variantField(['card']), label: text('Small label'), title: area('Heading'), text: area('Line'), cardLabel: text('Card: small label'), cardTitle: text('Card: heading') },
    {
      variant: 'card',
      label: 'Arrival',
      title: 'Show this card. That is the whole check-in.',
      text: 'Your welcome card lands in your inbox the day before. Tomás scans it at the station, takes your bag, and you are in.',
      cardLabel: 'Welcome card',
      cardTitle: 'Welcome',
    },
    Arrival,
  ),
  TravelHosts: block(
    'Travel hosts (live)',
    {
      variant: variantField(['hosts', 'grid']),
      ...headFields,
      gridLabel: text('Grid: small label'),
      gridTitle: area('Grid: heading'),
      hosts: hostRows,
      ...picFields,
      ...linkFields('button'),
    },
    {
      variant: 'hosts',
      label: 'Your hosts',
      title: 'You will know us by day one',
      lead: 'Two hosts come along with you. Your local guide already lives there.',
      gridLabel: 'The team',
      gridTitle: 'The faces you will see',
      hosts: [],
      image: photo('host'),
      alt: 'A host laughing in warm light',
      crop: '',
      buttonLabel: 'More about us',
      buttonHref: '~/about',
    },
    Hosts,
  ),
  TravelPartners: block(
    'Travel local partners',
    { variant: variantField(['band']), ...headFields, rows: markedRows('Partners') },
    {
      variant: 'band',
      label: 'Local partners',
      title: 'The people who make it feel like home',
      lead: 'We work with the same few locals every year, and we pay them directly.',
      rows: [
        { title: 'The pottery', body: 'A real working studio in the next town. We pay their day rate, not a cut.', mark: 'tent' },
        { title: 'The kitchen garden', body: 'Most of what lands on your plate grew within 10 miles.', mark: 'sun' },
        { title: 'The boat', body: 'A family boat for cove day, if the weather is feeling friendly.', mark: 'wave' },
      ],
    },
    Partners,
  ),
  TravelGroup: block(
    'Travel trip group (switched)',
    { variant: variantField(['card']), label: text('Small label'), title: area('Heading'), text: area('Line'), note: text('Line under the count'), buttonLabel: text('Button', 'It opens the group. The group itself is the Space circle.') },
    {
      variant: 'card',
      label: 'Meet your group',
      title: 'Walk in already knowing a few faces',
      text: 'The trip group opens 30 days before. Say hi, share a ride, ask what shoes everyone is bringing.',
      note: 'First names only.',
      buttonLabel: 'Open after you book',
    },
    Group,
  ),
  TravelPostcards: block(
    'Travel traveler notes (live)',
    {
      variant: variantField(['wall', 'quote', 'figures']),
      ...headFields,
      figuresLabel: text('Figures: small label'),
      figuresTitle: area('Figures: heading'),
      figuresLead: area('Figures: line'),
      addressLine: text('Line on the postcard'),
      rows: rows({ quote: area('What they said'), who: text('First name'), trip: text('Trip'), mon: text('Stamp: month', 'Like Oct.'), day: text('Stamp: day', 'Like 17.') }, 'Notes: used until the Space has reviews'),
      hosts: hostRows,
    },
    {
      variant: 'wall',
      label: 'Traveler notes',
      title: 'What people say on the ride home',
      lead: '',
      figuresLabel: 'In numbers',
      figuresTitle: 'Small on purpose',
      figuresLead: 'Only numbers the Space can count. Nothing is typed in.',
      addressLine: 'To anyone thinking about it',
      rows: [],
      hosts: [],
    },
    Postcards,
  ),
  TravelGallery: block(
    'Travel gallery',
    {
      variant: variantField(['mosaic', 'sheet', 'carousel']),
      label: text('Small label'),
      title: area('Heading'),
      caption: text('Caption', 'Like the trip the photos are from.'),
      images: rows({ image, alt: text('Photo description'), crop: text('Photo crop', CROP_HINT) }, 'Photos'),
    },
    { variant: 'mosaic', label: 'Gallery', title: 'How it actually looked', caption: '', images: [] },
    Gallery,
  ),
  TravelCall: block(
    'Travel book a call (switched)',
    {
      variant: variantField(['card', 'page']),
      label: text('Small label'),
      title: area('Heading'),
      text: area('Line'),
      minutes: text('Minutes', 'How long the call runs.'),
      whoLine: text('Line under the host'),
      rows: pairRows('What happens on the call'),
      buttonLabel: text('Button', 'It opens the booking page of the Space, where the days and times are.'),
      hosts: hostRows,
    },
    {
      variant: 'card',
      label: 'Talk first',
      title: 'Big decision? Come chat first.',
      text: '15 minutes, one host, all your questions. Nobody will sell you anything. You will hang up feeling lighter either way.',
      minutes: '15',
      whoLine: 'On video. Free. Come exactly as you are.',
      rows: [
        { title: 'You ask', body: 'Dates, rooms, food, coming alone, whether you are fit enough. All of it.' },
        { title: 'We tell you straight', body: 'If this trip is not the one for you, we will say so. Kindly.' },
        { title: 'You sleep on it', body: 'No payment on the call. We send a short recap so you can think it over.' },
      ],
      buttonLabel: 'Pick a time',
      hosts: [],
    },
    Call,
  ),
  TravelAsk: block(
    'Travel ask a question',
    {
      variant: variantField(['form', 'card']),
      ...headFields,
      replyTime: text('Reply time', 'Like one working day. Shown beside the first host.'),
      replyNote: text('Line after the reply time'),
      email: text('Email', 'The Space email is used when empty.'),
      phone: text('Phone', 'The Space phone is used when empty.'),
      city: text('Where', 'The Space address is used when empty.'),
      formTitle: text('Form: heading'),
      formSub: text('Form: line'),
      done: text('Form: line once it is sent'),
      ...linkFields('button'),
      hosts: hostRows,
    },
    {
      variant: 'form',
      label: 'Ask a question',
      title: 'Not sure yet? Ask us.',
      lead: 'No question is too small or too awkward. Coming alone, food, money, fitness. We have heard it all.',
      replyTime: 'one working day',
      replyNote: 'A human, promise.',
      email: '',
      phone: '',
      city: '',
      formTitle: 'Drop us a line',
      formSub: 'A real person reads it.',
      done: 'Got it. We will write back soon.',
      buttonLabel: 'Send my question',
      buttonHref: '~/contact',
      hosts: [],
    },
    Ask,
  ),
  TravelFaq: block(
    'Travel questions (live)',
    {
      variant: variantField(['two-column', 'accordion']),
      label: text('Small label'),
      title: area('Heading'),
      rows: rows({ question: text('Question'), answer: area('Answer') }, 'Questions: used until the Space has its own'),
    },
    { variant: 'two-column', label: 'Questions', title: 'Things people ask us', rows: [] },
    Faq,
  ),
  TravelBusiness: block(
    'Travel business details',
    { variant: variantField(['strip']), rows: rows({ label: text('Label'), value: text('Value', 'A row with no value is not drawn. "Based in" reads the Space address when empty.') }, 'Details') },
    {
      variant: 'strip',
      rows: [
        { label: 'Seller of travel', value: '' },
        { label: 'Based in', value: '' },
        { label: 'Running trips since', value: '' },
        { label: 'Group size', value: '' },
      ],
    },
    Business,
  ),
  TravelLetter: block(
    'Travel letter sign-up',
    {
      variant: variantField(['band', 'inline']),
      label: text('Small label'),
      title: area('Heading'),
      text: area('Line'),
      inlineTitle: text('Inline: heading'),
      stampTop: text('Stamp: top word'),
      stampMain: text('Stamp: main word'),
    },
    {
      variant: 'band',
      label: 'The letter',
      title: 'Want first dibs on new dates?',
      text: 'One short, friendly letter a month. Trips usually fill from this list before they ever reach the site.',
      inlineTitle: 'Get the letter',
      stampTop: 'By',
      stampMain: 'air',
    },
    Letter,
  ),
  TravelJournal: block(
    'Travel field notes (live)',
    {
      variant: variantField(['list', 'featured']),
      label: text('Small label'),
      title: area('Heading'),
      buttonLabel: text('Featured: button'),
      emptyHeading: text('Heading with no notes yet'),
      emptyTitle: text('Empty state: title'),
      emptyText: area('Empty state: line'),
    },
    {
      variant: 'list',
      label: 'Field notes',
      title: 'Stories from the road',
      buttonLabel: 'Read the note',
      emptyHeading: 'Notes from the road',
      emptyTitle: 'No field notes yet',
      emptyText: 'The first one goes up after the next trip.',
    },
    Journal,
  ),
  TravelPrep: block(
    'Travel prep program (switched)',
    { variant: variantField(['route']), ...headFields, rows: markedRows('Steps'), buttonLabel: text('Button', 'It opens the first program of the Space.') },
    {
      variant: 'route',
      label: 'Get ready',
      title: 'Ease in, ease out',
      lead: 'A short prep program, five minutes a day. Totally optional, and yours to keep.',
      rows: [
        { title: '21 days before', body: 'Five quiet minutes each morning, to start slowing down.', mark: 'sun' },
        { title: 'On the trip', body: 'Nothing to do. The days carry you.', mark: 'palm' },
        { title: '14 days after', body: 'A short evening note, so the calm sticks around.', mark: 'letter' },
      ],
      buttonLabel: 'Open the program',
    },
    Prep,
  ),
  TravelAlumni: block(
    'Travel alumni (switched)',
    { variant: variantField(['card', 'tiers']), label: text('Small label'), title: area('Heading'), text: area('Line') },
    {
      variant: 'card',
      label: 'Alumni',
      title: 'Miss the table? Stay close.',
      text: 'For anyone who has traveled with us. You hear about new dates early, and the group chat never closes.',
    },
    Alumni,
  ),
  TravelGift: block(
    'Travel gift a trip (switched)',
    {
      variant: variantField(['featured']),
      label: text('Small label'),
      title: area('Heading'),
      text: area('Line'),
      cardLabel: text('Card: small label'),
      cardFor: text('Card: who it is for'),
      stampTop: text('Stamp: top word'),
      stampMain: text('Stamp: main word'),
      name: text('Name on the card', 'The Space name is used when the page knows it.'),
      ...linkFields('button'),
    },
    {
      variant: 'featured',
      label: 'Gift a trip',
      title: 'Give someone a week to breathe',
      text: 'Give someone a week to breathe. They pick the dates.',
      cardLabel: 'Gift card',
      cardFor: 'Someone who really needs this',
      stampTop: 'Any',
      stampMain: 'trip',
      name: 'Travel',
      buttonLabel: 'Buy a gift card',
      buttonHref: '~/gift',
    },
    Gift,
  ),
  TravelShop: block(
    'Travel shop (switched)',
    { variant: variantField(['grid', 'featured']), ...headFields, featuredLabel: text('Featured: small label'), buttonLabel: text('Featured: button') },
    { variant: 'grid', label: 'Shop', title: 'A little something to take home', lead: '', featuredLabel: 'From the shop', buttonLabel: 'Add to bag' },
    Shop,
  ),
  TravelClose: block(
    'Travel closing band',
    {
      variant: variantField(['band', 'center']),
      title: area('Heading'),
      text: area('Line', 'The next trip date, the seats left and the host names are added in front when the Space has them.'),
      ...linkFields('primary', 'First button'),
      ...linkFields('secondary', 'Second button'),
      ...picFields,
      hosts: hostRows,
    },
    {
      variant: 'band',
      title: 'There is a seat with your name on it.',
      text: '',
      primaryLabel: 'See the trip',
      primaryHref: '~/trips',
      secondaryLabel: 'Or talk first',
      secondaryHref: '~/book-a-call',
      image: photo('fire'),
      alt: 'Friends around a fire on a beach at dusk',
      crop: '',
      hosts: [],
    },
    Close,
  ),
}
