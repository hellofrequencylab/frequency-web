import type { ReactNode } from 'react'
import { Avatar, Ic, LetterForm, Ph, Postcard, Stamp, StatusChip, Tap, hostsOf, tripsOf } from '@/components/page-editor/blocks/travel-parts'
import { cls, rel } from '@/components/page-editor/blocks/midnight'
import { TRAVEL_KIT_CSS } from '@/components/sites/travel-kit-css'
import type { TravelIconName } from '@/components/sites/travel-marks'
import { TRAVEL_SPOTLIGHT_CSS } from '@/components/spotlight/travel-kit-layouts-css'
import type { SpaceContentData } from '@/lib/spaces/content-data'
import type { CommerceProduct } from '@/lib/commerce/types'
import { travelShopRows } from '@/lib/sites/travel-live-from'
import type { TravelKitLayoutId } from '@/lib/spotlight/layouts'
import type { TravelSpotlightContent, TravelSpotlightDoor } from '@/lib/spotlight/travel-kit-content'
import { TRAVEL_SPACE_PAGE_CSS, type TravelSpaceLive } from '@/lib/spotlight/travel-space-page'
import { TRAVEL_TOKENS_CSS } from '@/lib/theme/travel'
import { TRAVEL_OWNER_ACCENT_CSS, travelOwnerAccentVars } from '@/lib/theme/travel-accent'

// THE TRAVEL SPOTLIGHT (LIVE-3233): the six link-in-bio layouts of the design export (ui_kits/spotlight/spotlight.js): Stack,
// Card wall, Story, Calendar first, Shop front and Profile, in Day or Night. The markup follows the export class for class and
// the sheet is the export's own (travel-kit-layouts-css.ts, ported by script). What differs is the content: the export's
// sample trips, shop rows, prices and its "Sample content" footer label are not drawn. Doors come from the feature map, trips
// are the Space's events, faces its team, and a part with no rows is not drawn. The letter door opens the sign-up on this page.
// The Funnel faces ride the caller's root (components/sites/travel-fonts.ts), as on the website.

type C = TravelSpotlightContent

const SHEET = `${TRAVEL_TOKENS_CSS}${TRAVEL_OWNER_ACCENT_CSS}${TRAVEL_KIT_CSS}${TRAVEL_SPOTLIGHT_CSS}`

/** The export's id(): the avatar, the name and the one line. */
function Id({ c, left = false }: { c: C; left?: boolean }) {
  return (
    <div className={cls('sp-id', left && 'sp-id--left')}>
      <Avatar init={c.initial} className="tv-avatar--lg" photo={c.logo} />
      <h1>{c.name}</h1>
      {c.line && <p>{c.line}</p>}
    </div>
  )
}

/** A door's icon. The kit's icon set (components/sites/travel-marks.tsx) holds the icons the website blocks use; the Field notes
 *  door's `page` is the Spotlight's alone, so its symbol is drawn here, path for path from the export's sprite. */
function DoorIcon({ name }: { name: TravelSpotlightDoor['icon'] }) {
  if (name !== 'page') return <Ic name={name as TravelIconName} />
  return (
    <svg className="tv-ic" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4.5" y="3" width="15" height="18" rx="3.5"></rect>
      <path d="M8.5 8h7M8.5 12h7M8.5 16h4"></path>
    </svg>
  )
}

/** The export's rows(): the doors as a list, the first one filled when it leads. */
function Doors({ doors, lead }: { doors: TravelSpotlightDoor[]; lead: boolean }) {
  if (!doors.length) return null
  return (
    <nav className="sp-doors" aria-label="Doors">
      {doors.map((d, i) => (
        <a key={d.id} className={cls('sp-door', lead && i === 0 && 'sp-door--first')} href={d.href} {...rel(d.href)}>
          <DoorIcon name={d.icon} />
          <span>
            <b>{d.label}</b>
            <small>{d.why}</small>
          </span>
          <Ic name="arrow" />
        </a>
      ))}
    </nav>
  )
}

/** The export's `soon`: what stands where the trips would, before the first date is set. The letter line shows only where
 *  the page offers the letter (a member Spotlight has none, LIVE-4911). */
function Soon({ c }: { c: C }) {
  return (
    <div className="tv-empty" style={{ padding: '22px' }}>
      <h3>Next dates coming soon</h3>
      {c.doors.some((d) => d.id === 'letter') && <p className="tv-small">Hop on the letter and you will hear first.</p>}
    </div>
  )
}

/** The export's cal(): the next two trips, each a date stamp, its name and how many spots are left. */
function Cal({ c }: { c: C }) {
  if (!c.trips.length) return <Soon c={c} />
  return (
    <div className="sp-cal">
      {c.trips.slice(0, 2).map((t) => (
        <Tap key={t.id} to={t.href} className="tv-card">
          <Stamp mon={t.mon} day={t.day} />
          <div>
            <h3>{t.title}</h3>
            <StatusChip t={t} />
          </div>
        </Tap>
      ))}
    </div>
  )
}

/** The sign-up the letter door opens, and the export's footer line (its "Sample content" label never ships). */
function Tail({ c }: { c: C }) {
  return (
    <>
      {c.doors.some((d) => d.id === 'letter') && (
        <div>
          <LetterForm metadata={c.letterSlug ? { links: { slug: c.letterSlug } } : undefined} anchor />
        </div>
      )}
      <div className="sp-foot">
        <span>Made with Frequency</span>
      </div>
    </>
  )
}

function body(look: string, c: C): ReactNode {
  const empty = c.trips.length === 0
  const without = (id: string) => c.doors.filter((d) => d.id !== id)
  switch (look) {
    case 'card-wall':
      return (
        <>
          <Id c={c} />
          {c.doors.length > 0 && (
            <nav className="sp-wall" aria-label="Doors">
              {c.doors.map((d) => (
                <a key={d.id} href={d.href} {...rel(d.href)}>
                  <Postcard src={d.photo} crop={d.crop} caption={d.label} />
                </a>
              ))}
            </nav>
          )}
          <Tail c={c} />
        </>
      )
    case 'story':
      return (
        <>
          <div className="sp-story">
            <Ph src={c.cover} ratio="45" />
            <div className="sp-story__note">
              <span className="tv-label tv-label--accent">{c.name}</span>
              <h1 style={{ marginTop: '8px' }}>{c.headline}</h1>
            </div>
          </div>
          {c.about && <p>{c.about}</p>}
          <Doors doors={c.doors} lead={false} />
          <Tail c={c} />
        </>
      )
    case 'calendar-first':
      return (
        <>
          <Id c={c} left />
          <div className="tv-stack">
            <span className="tv-label tv-label--accent">Upcoming trips</span>
            <Cal c={c} />
          </div>
          <Doors doors={without('trips')} lead={false} />
          <Tail c={c} />
        </>
      )
    case 'shop-front':
      return (
        <>
          <Id c={c} left />
          {c.gift && (
            <a className="tv-card" href={c.gift.href} {...rel(c.gift.href)} style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="tv-trip__body">
                <div className="tv-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <span className="tv-label">Gift card</span>
                  <Stamp mon="Any" day="trip" className="tv-stamp--gold" />
                </div>
                <h3>Gift a trip</h3>
              </div>
              <dl className="tv-stub tv-perf" style={{ margin: 0, gridTemplateColumns: '1fr auto' }}>
                <div>
                  <dt>They pick the dates</dt>
                  <dd>From {c.gift.amount}</dd>
                </div>
              </dl>
            </a>
          )}
          {c.shop.length > 0 && (
            <div className="sp-shop">
              {c.shop.slice(0, 2).map((p) => (
                <Tap key={p.id} to={p.href} className="tv-prod">
                  <Ph src={p.image} ratio="11" alt={p.name} />
                  <h3>{p.name}</h3>
                </Tap>
              ))}
            </div>
          )}
          <Doors doors={without('gift')} lead={false} />
          <Tail c={c} />
        </>
      )
    case 'profile': {
      const [first, ...rest] = c.doors
      const who = c.hosts.map((h) => h.name)
      const names = who.length > 1 ? `${who.slice(0, -1).join(', ')} and ${who[who.length - 1]}` : (who[0] ?? '')
      const words = [c.about, names && `Run by ${names}.`].filter(Boolean).join(' ')
      return (
        <>
          <Id c={c} />
          {words && <p style={{ textAlign: 'center' }}>{words}</p>}
          {c.hosts.length > 0 && (
            <div className="tv-faces" style={{ justifyContent: 'center' }}>
              {c.hosts.map((h, i) => (
                <Avatar key={i} init={h.init} className={h.guide ? 'tv-avatar--gold' : ''} photo={h.photo} />
              ))}
            </div>
          )}
          {first && <a className="tv-btn tv-btn--lg tv-btn--block" href={first.href} {...rel(first.href)}>{first.label}</a>}
          {rest.length > 0 && (
            <div className="sp-links">
              {rest.map((d) => (
                <a key={d.id} href={d.href} {...rel(d.href)}>{d.label}</a>
              ))}
            </div>
          )}
          <Tail c={c} />
        </>
      )
    }
    default:
      return (
        <>
          <Id c={c} />
          {empty && <Soon c={c} />}
          <Doors doors={c.doors} lead={!empty} />
          <Tail c={c} />
        </>
      )
  }
}

/** `accent` is the owner's brand accent: Lagoon or none draws the export as is, anything else re-inks the accent (LIVE-3570). */
export function TravelKitSpotlightLayout({ layout, content, accent }: { layout: TravelKitLayoutId; content: TravelSpotlightContent; accent?: string | null }) {
  const look = layout.split(':')[1] ?? 'stack'
  return (
    <div>
      <style>{SHEET}</style>
      <div data-house-theme="travel" data-time={content.mode === 'night' ? 'night' : undefined} data-layout={layout} style={{ minHeight: '100vh', ...travelOwnerAccentVars(accent) }}>
        <div style={{ width: '100%', maxWidth: '480px', minHeight: '100vh', margin: '0 auto', display: 'grid' }}>
          <div className="sp tv">{body(look, content)}</div>
        </div>
      </div>
    </div>
  )
}

/** The Space's live read as the Spotlight draws it: its events as trips, its team as faces, and which doors have rows behind
 *  them. `origin` is `https://host` on a website host and '' on the app, so a link never leaves for the wrong site. `products`
 *  is the Space's public catalog, read only while its shop is on (LIVE-4913): the cheapest gift card and the first products,
 *  picked by the same rule as the website (lib/sites/travel-live-from.ts travelShopRows). */
export function travelSpaceLive(data: SpaceContentData, origin: string, now: Date, products: readonly CommerceProduct[] = []): TravelSpaceLive {
  const metadata = { space: data, links: origin ? { origin } : undefined }
  const at = (href: string | null | undefined) => (href ? (href.startsWith('/') ? `${origin}${href}` : href) : null)
  const { cards, amounts, shop } = travelShopRows(products)
  const card = cards[0]
  return {
    gift: card && amounts[0] ? { amount: amounts[0], href: at(`/market/${card.id}`)! } : null,
    shop: shop.slice(0, 4).map((p) => ({ id: p.id, name: p.name, image: p.image, href: at(p.href) })),
    trips: tripsOf(metadata, now).next.map((t) => ({ id: t.id, title: t.title, mon: t.mon, day: t.day, status: t.status, left: t.left, group: t.group, href: at(t.href) })),
    hosts: hostsOf(undefined, metadata).map((h) => ({ name: h.name, init: h.init, photo: h.photo, guide: h.guide })),
    about: data.aboutShort ?? '',
    bookHref: data.booking?.enabled ? at(data.booking.href) : null,
    circles: (data.community?.length ?? 0) > 0,
    reviews: (data.reviews?.count ?? 0) > 0,
    programs: (data.practices?.journeys.length ?? 0) > 0,
  }
}

/** The Travel header band of the Space page (ui_kits/space/index.html `.sx-band`): the cover, the avatar over its lower edge,
 *  the name and the line. `action` is the Space page's own button (Follow), which stays Frequency's. Theme fence: this band
 *  and the cards in the tab body (`.sx-body`) are all the theme dresses. */
export function TravelSpaceBand({ name, line, cover, logo, mode, action }: { name: string; line: string | null; cover: string | null; logo: string | null; mode: 'day' | 'night'; action?: ReactNode }) {
  return (
    <div>
      <style>{`${TRAVEL_TOKENS_CSS}${TRAVEL_KIT_CSS}${TRAVEL_SPACE_PAGE_CSS}`}</style>
      <header className="sx-band tv" data-house-theme="travel" data-time={mode === 'night' ? 'night' : undefined}>
        <Ph src={cover} ratio="169" alt="" />
        <div className="sx-id">
          <Avatar init={name.trim().charAt(0).toUpperCase()} className="tv-avatar--lg" photo={logo} />
          <div>
            <h1>{name}</h1>
            {line && <p style={{ marginTop: '6px' }}>{line}</p>}
          </div>
          {action}
        </div>
      </header>
    </div>
  )
}
