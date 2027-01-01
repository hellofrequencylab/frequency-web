import { siteToday } from '@/lib/sites/site-events'
import type { ReactNode } from 'react'
import type { ComponentConfig } from '@/lib/page-editor/types'
import { layoutField, layoutDefault, type LayoutValue } from '@/lib/page-editor/layout'
import { loomImageField } from '@/lib/page-editor/loom-image-field'
import { safeImageSrc } from '@/lib/safe-image-src'
import { slugify } from '@/lib/utils'
import { safeImageUrl, safeUrl } from '@/lib/entity-blocks/block-content'
import { siteLocalHref, type SiteLinkMap } from '@/lib/sites/house-theme'
import { storedWallClock } from '@/lib/sites/site-events'
import { InlineText } from '@/components/sites/inline-text'
import { ROLES, roleVariant as pickVariant, type RoleId } from '@/lib/blocks/roles/roles'
import { presentationDefault } from '@/components/sites/presentation'
import { RoleContactForm, RoleLetterForm } from './role-forms'
import { RoleBgVideo } from './role-video'
import { RoleShopGrid, type RoleShopItem } from './role-shop'
import { readSiteJournalRows } from '@/lib/sites/site-journal'
import { readNewWorldLive } from '@/lib/sites/new-world-live'
import { readSiteRecording } from '@/lib/sites/site-recordings'
import { recordingPickerField } from '@/lib/page-editor/recording-picker-field'
import { AirwavesPlayer } from '@/components/airwaves/player/airwaves-player'
import { RecordingBlockEmbed } from '@/components/airwaves/recording-block-embed'

// ── The seventeen role blocks (docs/THEME-COHESION.md section 2, ADR-1923, LIVE-1858 and LIVE-1859) ─────────────────────────────────
// Hero, Steps, Offerings, Gatherings, Membership, Proof, FAQ and CTA (LIVE-1858), then Statement, Letter, Contact, Stats,
// Shop, Library, People, Gallery and Chapters (LIVE-1859): three structural layouts each. They are the
// block the owner picks; the theme is only the stylesheet around it. Every block emits the same markup on every
// theme: `data-role`, `data-variant` and `data-part` hooks, no theme class, and no colour, font or size of its own.
// The look is components/sites/role-blocks-css.ts, which reads the core token contract and nothing else, so a block
// set on a Nocturne site and the same block set on a Network site differ by token values and presentation only.
//
// Opt-in: nothing here renders unless an owner adds one, and no legacy block is touched. The variant list, labels,
// sample words and parts come from lib/blocks/roles/*.role.json. An empty `variant` means "the theme's default": it
// draws the role's default today and is where a theme manifest will plug its own (LIVE-1861); a variant the owner
// picks is theirs and stays through a theme switch. The live roles (Gatherings, FAQ) read the Space's own rows from
// `puck.metadata.space` when asked and fall back to the words the owner wrote. Server Components, no client script.

type Props = Record<string, unknown>
type Ctx = { p: Props; metadata?: Props }

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const arr = (v: unknown): Props[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as Props[]) : [])
const img = (v: unknown) => safeImageSrc(safeImageUrl(v) || null)
const lines = (v: unknown) => str(v).split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
const rel = (href: string) => (/^https?:\/\//.test(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {})

/** A link through the site's link map. `~/page` means "this Space's page". Kept as written without a map. */
function hrefOf(raw: string, metadata: Props | undefined): string | null {
  if (!raw) return null
  if (raw.startsWith('#')) return raw
  const links = metadata?.links as SiteLinkMap | undefined
  if (!links) return raw.startsWith('~/') ? `/spaces/space/${raw.slice(2)}` : safeUrl(raw) || (raw.startsWith('/') ? raw : null)
  const own = raw.startsWith('~/') ? `/spaces/${links.slug}/${raw.slice(2)}` : raw
  if (links.contactHref && /^mailto:/i.test(own)) return links.contactHref
  return siteLocalHref(own, links)?.href ?? (/^\/(?:spaces|circles|events|market)(?:\/|[?#]|$)|^\/sign-in(?:[?#]|$)/.test(own) ? `${links.origin}${own}` : null)
}

// ── The shared pieces ────────────────────────────────────────────────────────────────────────

const TONES = ['canvas', 'surface', 'band']

/** The layout a block draws: the owner's pick, else the theme's default for the role, else the role's own. */
const roleVariant = (role: RoleId, picked: unknown, metadata?: Props) => pickVariant(role, picked, presentationDefault(metadata?.theme, role))

function Frame({ role, p, variant, media, children }: { role: RoleId; p: Props; variant: string; media?: boolean; children: ReactNode }) {
  const layout = (p.layout ?? {}) as LayoutValue
  const tone = TONES.includes(str(p.tone)) ? str(p.tone) : undefined
  const space = (v: unknown) => (v && v !== 'default' ? String(v) : undefined)
  return (
    <section
      data-role={role}
      data-variant={variant}
      data-tone={tone}
      data-media={media ? '' : undefined}
      data-flip={p.flip === true ? '' : undefined}
      data-vis={layout.visibility && layout.visibility !== 'all' ? layout.visibility : undefined}
      data-space-top={space(layout.spaceTop)}
      data-space-bottom={space(layout.spaceBottom)}
    >
      <div data-part="inner" data-el-root>{children}</div>
    </section>
  )
}

function Heading({ p, children }: { p: Props; children?: ReactNode }) {
  if (!str(p.eyebrow) && !str(p.title) && !str(p.lead)) return null
  return (
    <div data-part="heading" data-el-group>
      {str(p.eyebrow) && <p data-part="eyebrow" data-el="eyebrow">{str(p.eyebrow)}</p>}
      {str(p.title) && <h2 data-part="title" data-el="title"><InlineText text={str(p.title)} /></h2>}
      {str(p.lead) && <p data-part="lead" data-el="lead">{str(p.lead)}</p>}
      {children}
    </div>
  )
}

function Cta({ label, href, kind, metadata, el }: { label: string; href: string; kind?: 'secondary'; metadata?: Props; el?: string }) {
  const to = label ? hrefOf(href, metadata) : null
  return to ? <a data-part="cta" data-kind={kind} data-el={el} href={to} {...rel(to)}>{label}</a> : null
}

function Actions({ p, metadata, a = 'primary', b = 'secondary' }: Ctx & { a?: string; b?: string }) {
  const first = Cta({ label: str(p[`${a}Label`]), href: str(p[`${a}Href`]), metadata, el: `${a}Label` })
  const second = Cta({ label: str(p[`${b}Label`]), href: str(p[`${b}Href`]), kind: 'secondary', metadata, el: `${b}Label` })
  return first || second ? <div data-part="actions" data-el-group>{first}{second}</div> : null
}

/** Where a photo's crop sits ("50% 30%"): two percentages, or nothing (centred). Anything else is dropped. */
const focusOf = (v: unknown) => (/^\d{1,3}% \d{1,3}%$/.test(str(v)) ? str(v) : undefined)

function Media({ src, alt, focus, el }: { src: string | null; alt?: string; focus?: string; el?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- owner photo on an arbitrary host
  return src ? <figure data-part="media" data-el={el}><img src={src} alt={alt ?? ''} loading="lazy" style={focus ? { objectPosition: focus } : undefined} /></figure> : null
}

/** A name that is a link when it has somewhere to go; the link stretches over the whole item (role-blocks-css). */
function Name({ text, href, metadata }: { text: string; href?: string; metadata?: Props }) {
  const to = href ? hrefOf(href, metadata) : null
  return <h3 data-part="name">{to ? <a href={to} {...rel(to)}>{text}</a> : text}</h3>
}

// ── Hero ───────────────────────────────────────────────────────────────────────────────────

/** The ring of words round the hero photo's seal (LIVE-2517): an SVG circle path the words run along, the id unique per block. */
function Seal({ id, text: words }: { id: string; text: string }) {
  const ring = `seal-${id.replace(/[^\w-]/g, '')}`
  return (
    <span data-part="seal" aria-hidden="true">
      <svg viewBox="0 0 120 120">
        <defs><path id={ring} d="M60 60 m-46 0 a46 46 0 1 1 92 0 a46 46 0 1 1 -92 0" /></defs>
        <text><textPath href={`#${ring}`}>{words}</textPath></text>
      </svg>
    </span>
  )
}

/** The small product print pinned over the hero photo (LIVE-2517): its photo, name and price, a link when it has somewhere to go. */
function Pin({ p, metadata }: Ctx) {
  // An explicit product link follows its current photo, name and price. An unpublished piece has no pin.
  const href = str(p.cardHref)
  const products = readNewWorldLive(spaceOf(metadata))?.products
  const path = href.replace(/^~\//, '/')
  const bound = /^\/shop\/[a-f0-9-]{36}$/.test(path)
  const product = bound ? products?.find((item) => item.path === path) : undefined
  if (bound && !product && isLiveRender(metadata)) return null
  const src = img(product ? product.image : p.cardImage)
  if (!src) return null
  const to = href ? hrefOf(href, metadata) : null
  const label = product?.name ?? str(p.cardLabel)
  const price = product?.price ?? str(p.cardPrice)
  const body = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- owner photo on an arbitrary host */}
      <img src={src} alt="" loading="lazy" />
      {(label || price) && <span data-part="pin-text"><span>{label}</span><span data-part="price">{price}</span></span>}
    </>
  )
  return to ? <a data-part="pin" href={to} aria-label={label || undefined} {...rel(to)}>{body}</a> : <span data-part="pin">{body}</span>
}

/** A short row of true facts under the hero's buttons (LIVE-3164): each a figure or word in the heading face, then what it means. */
function Facts({ p }: { p: Props }) {
  const facts = arr(p.facts).filter((f) => str(f.value) || str(f.label))
  return facts.length ? <ul data-part="facts" data-el="facts">{facts.map((f, i) => <li key={i}>{str(f.value) && <b>{str(f.value)}</b>}{str(f.value) && str(f.label) ? ' ' : ''}{str(f.label)}</li>)}</ul> : null
}

function HeroBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('hero', p.variant, metadata)
  const src = img(p.image)
  const showMedia = variant !== 'glow' && variant !== 'minimal'
  // A pinned print or a seal turns the photo into a stage that holds them (split and centre layouts; the full layout's photo is a backdrop).
  const staged = showMedia && !!src && variant !== 'full' && (!!img(p.cardImage) || !!str(p.seal))
  const photo = showMedia ? <Media src={src} alt={str(p.alt)} focus={focusOf(p.focus)} el={staged ? undefined : 'image'} /> : null
  const media = staged ? <div data-part="stage" data-el="image">{photo}<Pin p={p} metadata={metadata} />{str(p.seal) && <Seal id={str(p.id) || 'hero'} text={str(p.seal)} />}</div> : photo
  return (
    <Frame role="hero" p={p} variant={variant} media={!!src && showMedia}>
      {variant === 'full' && media}
      <div data-part="copy" data-el-group>
        {str(p.eyebrow) && <p data-part="eyebrow" data-el="eyebrow">{str(p.eyebrow)}</p>}
        {str(p.title) && <h1 data-part="title" data-el="title"><InlineText text={str(p.title)} /></h1>}
        {str(p.lead) && <p data-part="lead" data-el="lead">{str(p.lead)}</p>}
        <Actions p={p} metadata={metadata} />
        <Facts p={p} />
      </div>
      {variant !== 'full' && media}
    </Frame>
  )
}

// ── Steps ──────────────────────────────────────────────────────────────────────────────────

function StepsBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('steps', p.variant, metadata)
  const items = arr(p.items).filter((s) => str(s.title) || str(s.body))
  return (
    <Frame role="steps" p={p} variant={variant}>
      <Heading p={p} />
      <ol data-part="list" data-el="items">
        {items.map((s, i) => (
          <li key={i} data-part="item" data-el={`items.${i}`} data-card={variant === 'grid' ? '' : undefined}>
            <span data-part="index">{variant === 'timeline' ? i + 1 : String(i + 1).padStart(2, '0')}</span>
            {str(s.title) && <h3 data-part="name">{str(s.title)}</h3>}
            {str(s.body) && <p data-part="body">{str(s.body)}</p>}
          </li>
        ))}
      </ol>
    </Frame>
  )
}

// ── Offerings ──────────────────────────────────────────────────────────────────────────────

/** An offering that carries more than a name and a line (LIVE-3164): who it is for, what it includes, a note, the practical details and
 *  its own button. Plain offerings keep the plain markup, so a theme that never fills these draws exactly as before. */
const richOffering = (s: Props) => !!(str(s.kicker) || str(s.badge) || lines(s.points).length || str(s.note) || str(s.meta) || str(s.label))

/** The rings a picture-less offering card shows in place of a photo. */
const PLATE = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="12" cy="12" r="3" /><circle cx="12" cy="12" r="7" opacity=".6" /><circle cx="12" cy="12" r="10.5" opacity=".3" /></svg>

function OfferingCard({ s, metadata }: { s: Props; metadata?: Props }) {
  const meta = str(s.meta).split(/\s+·\s+/).filter(Boolean)
  const points = lines(s.points)
  return (
    <>
      <div data-part="art">
        {str(s.badge) && <span data-part="badge">{str(s.badge)}</span>}
        {img(s.image) ? <Media src={img(s.image)} alt={str(s.alt)} focus={focusOf(s.focus)} /> : <span data-part="plate">{PLATE}</span>}
      </div>
      <div data-part="text">
        {str(s.kicker) && <p data-part="kicker">{str(s.kicker)}</p>}
        <Name text={str(s.title)} href={str(s.label) ? undefined : str(s.href)} metadata={metadata} />
        {str(s.body) && <p data-part="body">{str(s.body)}</p>}
        {points.length > 0 && <ul data-part="points">{points.map((t, j) => <li key={j}>{t}</li>)}</ul>}
        {str(s.note) && <p data-part="note">{str(s.noteLabel) && <b>{str(s.noteLabel)}</b>}{str(s.note)}</p>}
      </div>
      {(meta.length > 0 || str(s.sample)) && <p data-part="meta">{meta.map((m, j) => <span key={j}>{m}</span>)}{str(s.sample) && <span data-part="sample">{str(s.sample)}</span>}</p>}
      {str(s.label) ? (
        <div data-part="foot">
          {str(s.price) && <span data-part="price">{str(s.price)}</span>}
          <Cta label={str(s.label)} href={str(s.href)} metadata={metadata} />
        </div>
      ) : str(s.price) ? <span data-part="price">{str(s.price)}</span> : null}
    </>
  )
}

/** One row of the Service menu: the photo when there is one, the name and its line, then the price over the practical
 *  details, and the row's own button. With no button the name links and the link covers the row. */
function MenuRow({ s, metadata }: { s: Props; metadata?: Props }) {
  const meta = str(s.meta).split(/\s+·\s+/).filter(Boolean)
  return (
    <>
      {img(s.image) && <Media src={img(s.image)} alt={str(s.alt)} focus={focusOf(s.focus)} />}
      <div data-part="text">
        {str(s.badge) && <span data-part="badge">{str(s.badge)}</span>}
        <Name text={str(s.title)} href={str(s.label) ? undefined : str(s.href)} metadata={metadata} />
        {str(s.body) && <p data-part="body">{str(s.body)}</p>}
      </div>
      {(str(s.price) || meta.length > 0) && (
        <p data-part="aside">
          {str(s.price) && <span data-part="price">{str(s.price)}</span>}
          {meta.length > 0 && <span data-part="meta">{meta.map((m, j) => <span key={j}>{m}</span>)}</span>}
        </p>
      )}
      {str(s.label) && <Cta label={str(s.label)} href={str(s.href)} kind="secondary" metadata={metadata} />}
    </>
  )
}

/** A group's anchor: the block's id and the group's words, so two menus on one page never share one. */
const groupAnchor = (blockId: string, name: string, i: number) => `menu-${(blockId || 'offerings').replace(/[^\w-]/g, '')}-${slugify(name) || i}`

/** THE SERVICE MENU (LIVE-3856): a long list of services or products read the way a spa or salon menu reads. Rows keep the
 *  order the owner wrote; each `group` word starts a section with its own heading, and with two or more sections a row of
 *  chips at the top jumps straight to each one. Rows with no group sit together at the top, under no heading. */
function OfferingsMenu({ p, items, metadata }: { p: Props; items: Props[]; metadata?: Props }) {
  const groups: { name: string; rows: { s: Props; i: number }[] }[] = []
  items.forEach((s, i) => {
    const name = str(s.group)
    const last = groups[groups.length - 1]
    const same = groups.find((g) => g.name === name)
    if (same) same.rows.push({ s, i })
    else if (last && !last.name && !name) last.rows.push({ s, i })
    else groups.push({ name, rows: [{ s, i }] })
  })
  const named = groups.filter((g) => g.name)
  const id = str(p.id)
  return (
    <>
      {named.length > 1 && (
        <nav data-part="jump" aria-label={str(p.title) ? `${str(p.title).replace(/[*_]/g, '')}: sections` : 'Sections'}>
          {named.map((g, k) => <a key={k} href={`#${groupAnchor(id, g.name, k)}`}>{g.name}</a>)}
        </nav>
      )}
      <div data-part="groups" data-el="items">
        {groups.map((g, k) => (
          <section key={k} data-part="group" id={g.name ? groupAnchor(id, g.name, named.indexOf(g)) : undefined} aria-label={g.name || undefined}>
            {g.name && <h3 data-part="group-title">{g.name}</h3>}
            <ul data-part="list">
              {g.rows.map(({ s, i }) => (
                <li key={i} data-part="item" data-el={`items.${i}`} data-photo={img(s.image) ? '' : undefined}><MenuRow s={s} metadata={metadata} /></li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}

function OfferingsBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('offerings', p.variant, metadata)
  const liveRows = liveAsked(p) ? liveOfferings(metadata) : []
  if (emptyLive(p, metadata, liveRows.length > 0)) return null
  const items = (liveRows.length ? liveRows : arr(p.items)).filter((s) => str(s.title))
  if (variant === 'menu') return (
    <Frame role="offerings" p={p} variant={variant}>
      <Heading p={p}>{str(p.actionLabel) && <div data-part="actions" data-el-group><Cta label={str(p.actionLabel)} href={str(p.actionHref)} kind="secondary" metadata={metadata} el="actionLabel" /></div>}</Heading>
      <OfferingsMenu p={p} items={items} metadata={metadata} />
    </Frame>
  )
  return (
    <Frame role="offerings" p={p} variant={variant}>
      <Heading p={p}>{str(p.actionLabel) && <div data-part="actions" data-el-group><Cta label={str(p.actionLabel)} href={str(p.actionHref)} kind="secondary" metadata={metadata} el="actionLabel" /></div>}</Heading>
      <ul data-part="list" data-el="items">
        {items.map((s, i) => (
          <li key={i} data-part="item" data-el={`items.${i}`} data-card={variant === 'cards' || variant === 'split' ? '' : undefined}>
            {richOffering(s) ? <OfferingCard s={s} metadata={metadata} /> : (
              <>
                <Media src={img(s.image)} alt={str(s.alt)} />
                <div data-part="text">
                  <Name text={str(s.title)} href={str(s.href)} metadata={metadata} />
                  {str(s.body) && <p data-part="body">{str(s.body)}</p>}
                </div>
                {str(s.price) && <span data-part="price">{str(s.price)}</span>}
              </>
            )}
          </li>
        ))}
      </ul>
    </Frame>
  )
}

// ── Live rows for the other roles (BLD-213) ────────────────────────────────────────────────
// A live render carries the Space's own rows in `puck.metadata.space` (lib/spaces/content-data.ts). A role asked to be live
// (the default) draws them; with none it falls back to the words the owner wrote, and a block still showing the sample copy
// draws nothing at all, so no sample number or name ever reaches a live page. The editor canvas has no `space`, so it keeps the sample.
const spaceOf = (metadata: Props | undefined) => metadata?.space as Record<string, unknown> | undefined
const isLiveRender = (metadata: Props | undefined) => !!spaceOf(metadata) && typeof spaceOf(metadata)?.spaceId === 'string'
const liveAsked = (p: Props) => p.live !== false
/** True when this block is the sample copy on a live page and there is nothing real to put in its place. */
const emptyLive = (p: Props, metadata: Props | undefined, haveLive: boolean) => isLiveRender(metadata) && p.sample === true && !haveLive

function liveStats(metadata: Props | undefined) {
  const raw = spaceOf(metadata)?.stats
  if (!Array.isArray(raw)) return []
  return raw
    .filter((s): s is { label: string; value: number } => !!s && typeof (s as { label?: unknown }).label === 'string' && Number.isFinite((s as { value?: unknown }).value) && (s as { value: number }).value > 0)
    .slice(0, 6)
    .map((s) => ({ value: s.value.toLocaleString('en-US'), label: s.label, note: '' }))
}

function liveReviews(metadata: Props | undefined) {
  const raw = (spaceOf(metadata)?.reviews as { latest?: unknown } | undefined)?.latest
  if (!Array.isArray(raw)) return []
  return raw
    .filter((r): r is { body: string; rating: number; author: { displayName: string; avatarUrl: string | null } | null } => !!r && typeof (r as { body?: unknown }).body === 'string' && !!(r as { body: string }).body.trim())
    .slice(0, 6)
    .map((r) => ({ quote: r.body.trim(), name: r.author?.displayName ?? '', role: '', photo: r.author?.avatarUrl ?? '', rating: r.rating }))
}

function liveTeam(metadata: Props | undefined) {
  const raw = spaceOf(metadata)?.team
  if (!Array.isArray(raw)) return []
  return raw
    .filter((m): m is { name: string; role: string; avatarUrl: string | null; handle: string | null } => !!m && typeof (m as { name?: unknown }).name === 'string' && !!(m as { name: string }).name.trim())
    .slice(0, 12)
    .map((m) => ({ name: m.name, role: m.role ? m.role.charAt(0).toUpperCase() + m.role.slice(1) : '', photo: m.avatarUrl ?? '', bio: '', href: m.handle ? `/u/${m.handle}` : '' }))
}

function liveChapters(metadata: Props | undefined) {
  const raw = spaceOf(metadata)?.chapters
  if (!Array.isArray(raw)) return []
  return raw
    .filter((c): c is { name: string; city: string | null; tagline: string | null; slug: string } => !!c && typeof (c as { name?: unknown }).name === 'string' && typeof (c as { slug?: unknown }).slug === 'string')
    .slice(0, 25)
    .map((c) => ({ name: c.name, place: c.city ?? '', body: c.tagline ?? '', image: '', alt: '', href: `/spaces/${c.slug}` }))
}

/** The Space's own address and contact lines, from the one Business Info form (profile-data.ts) every surface reads. */
function liveLocation(metadata: Props | undefined) {
  const prof = spaceOf(metadata)?.profile as Record<string, unknown> | undefined
  if (!prof) return null
  const address = str(prof.address)
  const hours = str(prof.hours).split(/\n+/).map((l) => l.trim())
    .filter(Boolean).join('\n') // one day per line: the value keeps its breaks (role-blocks-css pre-line)
  const items = [
    { label: 'Hours', value: hours },
    { label: 'Phone', value: str(prof.phone) },
    { label: 'Email', value: str(prof.email) },
  ].filter((r) => r.value)
  return address || items.length ? { address, items } : null
}

/** What the Space offers: its live practices, journeys and circles, in that order. */
function liveOfferings(metadata: Props | undefined) {
  const sp = spaceOf(metadata)
  const named = (x: unknown): x is Record<string, unknown> => !!x && typeof (x as { title?: unknown; name?: unknown }).title === 'string' || !!x && typeof (x as { name?: unknown }).name === 'string'
  const list = (v: unknown) => (Array.isArray(v) ? v.filter(named) : [])
  const practices = (sp?.practices as { practices?: unknown; journeys?: unknown } | undefined) ?? {}
  const rows = [
    ...list(practices.practices).map((x) => ({ title: str(x.title), body: str(x.summary), href: `/practices/${str(x.id)}` })),
    ...list(practices.journeys).map((x) => ({ title: str(x.title), body: str(x.summary), href: `/journeys/${str(x.slug)}` })),
    ...list(sp?.community).map((x) => ({ title: str(x.name), body: str(x.about), href: `/circles/${str(x.slug)}` })),
  ]
  return rows.filter((r) => r.title).slice(0, 6).map((r) => ({ ...r, image: '', alt: '', price: '' }))
}

/** The Space's next open booking slots as rows (BLD-213): the public door's open instants, each labelled in the Space's own
 *  clock. A row's title is the slot's length; its link is the booking tab. Nothing about who booked anything is read. */
function liveBooking(metadata: Props | undefined) {
  const booking = spaceOf(metadata)?.booking as { href?: unknown; timezone?: unknown; openings?: unknown } | undefined
  if (!booking || !Array.isArray(booking.openings)) return []
  const timeZone = typeof booking.timezone === 'string' && booking.timezone ? booking.timezone : 'UTC'
  const href = typeof booking.href === 'string' ? booking.href : ''
  const rows: { day: string; time: string; title: string; note: string; href: string }[] = []
  for (const o of booking.openings as Array<{ startsAt?: unknown; slotMinutes?: unknown }>) {
    if (typeof o?.startsAt !== 'string') continue
    const at = new Date(o.startsAt)
    if (Number.isNaN(at.getTime())) continue
    let day = ''
    let time = ''
    try {
      day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric' }).format(at)
      time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(at)
    } catch { continue }
    const minutes = Number(o.slotMinutes)
    rows.push({ day, time, title: Number.isFinite(minutes) && minutes > 0 ? `${minutes} minute session` : 'Open session', note: 'Open', href })
    if (rows.length >= 6) break
  }
  return rows
}

/** The Space's own active products as shop rows (LIVE-3882), read off the live bag the site render attaches: the design
 *  system's ProductCard (name, maker, price, a tag, a line, a monogram when there is no photo). Each links to the
 *  product's page on the website itself (`/shop/<id>`), never to Frequency. Empty until a catalogue is supplied. */
function liveShop(metadata: Props | undefined): Props[] {
  return (readNewWorldLive(spaceOf(metadata))?.products ?? []).slice(0, 24).map((r) => ({
    name: r.name, price: r.price, badge: r.edition || r.tag, detail: r.body,
    category: r.category || r.tag, maker: r.maker, mark: r.mark, focus: r.focus,
    image: r.image ?? '', alt: r.alt || r.name, label: r.kind === 'gift_card' ? 'Choose an amount' : 'View', href: r.path,
  }))
}

/** The Space's packages as booking rows (LIVE-3882): the design system's BookingCard (name, a line, what it holds, the
 *  price under the word Package, a saving as its badge). The first leads when there is more than one. */
function livePackages(metadata: Props | undefined): Props[] {
  const rows = (readNewWorldLive(spaceOf(metadata))?.products ?? []).filter((r) => r.kind === 'package').slice(0, 6)
  return rows.map((r, i) => ({
    title: r.name, body: r.body, includes: r.includes.join('\n'), duration: r.duration, price: r.price, priceLabel: 'Package',
    badge: r.badge, featured: rows.length > 1 && i === 0, label: 'Buy', href: r.path,
  }))
}

/** The Shop role draws the Space's products only when the owner asked (LIVE-3882): a Shop block written before the
 *  role went live keeps its typed products, so no site changes under its owner. A new block starts with it on. */
const shopLiveAsked = (p: Props) => p.live === true
/** The Booking role draws packages in place of open times only when asked. */
const packagesAsked = (p: Props) => p.packages === true && liveAsked(p)

// ── Gatherings ─────────────────────────────────────────────────────────────────────────────

interface EventRow { id: string; slug?: string; title: string; startsAt: string; location?: string | null; isCancelled?: boolean }
const isRow = (e: unknown): e is EventRow => !!e && typeof (e as EventRow).id === 'string' && typeof (e as EventRow).title === 'string' && typeof (e as EventRow).startsAt === 'string'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const clock = (d: Date) => `${d.getUTCHours() % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')}${d.getUTCHours() < 12 ? 'am' : 'pm'}`

/** The Space's upcoming events as rows, soonest first, each start read as the stored wall clock. */
function liveEvents(metadata: Props | undefined, now: Date, count: number) {
  const raw = (metadata?.space as { events?: unknown } | undefined)?.events
  if (!Array.isArray(raw)) return []
  const today = siteToday(now)
    return raw
    .filter(isRow)
    .filter((e) => !e.isCancelled && e.startsAt.slice(0, 10) >= today)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .slice(0, count)
    .map((e) => {
      const d = storedWallClock(e.startsAt)
      return { month: d ? MONTHS[d.getUTCMonth()] : '', day: d ? String(d.getUTCDate()) : '', title: e.title, time: d ? clock(d) : '', place: e.location ?? '', href: e.slug ? `/events/${e.slug}` : '' }
    })
}

function GatheringsBlock({ p, metadata, now = new Date() }: Ctx & { now?: Date }) {
  const variant = roleVariant('gatherings', p.variant, metadata)
  const count = Math.max(1, Math.min(12, Number(p.count) || 6))
  const live = p.live !== false ? liveEvents(metadata, now, count) : []
  const rows = (live.length ? live : arr(p.items).slice(0, count).map((r) => ({ month: str(r.month), day: str(r.day), title: str(r.title), time: str(r.time), place: str(r.place), href: str(r.href) }))).filter((r) => r.title)
  const src = variant === 'split' ? img(p.image) : null
  const list = (
    <ul data-part="list" data-el="items">
      {rows.map((r, i) => (
        <li key={i} data-part="item" data-el={`items.${i}`} data-card={variant === 'rows' ? undefined : ''}>
          <span data-part="date"><b>{r.month}</b><span>{r.day}</span></span>
          <div data-part="text">
            <Name text={r.title} href={r.href} metadata={metadata} />
            {(r.time || r.place) && <p data-part="meta">{[r.time, r.place].filter(Boolean).join(' · ')}</p>}
          </div>
        </li>
      ))}
    </ul>
  )
  // The agenda layout opens with a ribbon of the dates on offer (one chip per gathering, in order), then the rows.
  const ribbon = variant === 'agenda' && rows.length > 0 && (
    <ol data-part="ribbon" aria-hidden="true">
      {rows.map((r, i) => <li key={i} data-part="chip"><b>{r.month}</b><span>{r.day}</span></li>)}
    </ol>
  )
  return (
    <Frame role="gatherings" p={p} variant={variant} media={!!src}>
      <Heading p={p}>{str(p.actionLabel) && <div data-part="actions" data-el-group><Cta label={str(p.actionLabel)} href={str(p.actionHref)} kind="secondary" metadata={metadata} el="actionLabel" /></div>}</Heading>
      <div data-part="side" data-el-group>
        <Media src={src} alt={str(p.alt)} el="image" />
        {ribbon}
        {rows.length ? list : str(p.empty) ? <p data-part="empty" data-el="empty">{str(p.empty)}</p> : null}
      </div>
    </Frame>
  )
}

// ── Membership ─────────────────────────────────────────────────────────────────────────────

/** The Space's own membership tiers as plan rows (LIVE-3880), read off the live bag the site render attaches. Each paid
 *  plan's button joins on the website itself (`/join/<tier>`), so a visitor is never sent to Frequency to join; a free
 *  plan keeps the owner's own link. Empty when the render attached no bag (the editor canvas, a preview). */
function livePlans(metadata: Props | undefined): Props[] {
  const live = readNewWorldLive(spaceOf(metadata))
  if (!live?.plans.on) return []
  return live.plans.rows.map((r) => ({
    name: r.name,
    price: r.amount ?? r.price,
    per: r.per ?? '',
    blurb: r.body,
    features: (r.features ?? []).join('\n'),
    badge: '',
    featured: r.featured,
    label: 'Join',
    href: r.joinPath ?? '',
  }))
}

function MembershipBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('membership', p.variant, metadata)
  const liveRows = liveAsked(p) ? livePlans(metadata) : []
  if (emptyLive(p, metadata, liveRows.length > 0)) return null
  const plans = (liveRows.length ? liveRows : arr(p.items)).filter((s) => str(s.name))
  // The spotlight needs one lead plan; with none marked, the middle plan leads so the layout never draws flat.
  const lead = plans.findIndex((s) => s.featured === true)
  const featured = variant === 'spotlight' && lead < 0 ? Math.floor(plans.length / 2) : lead
  return (
    <Frame role="membership" p={p} variant={variant}>
      <Heading p={p} />
      <ul data-part="list" data-el="items">
        {plans.map((s, i) => {
          const isLead = i === featured
          return (
            <li key={i} data-part="item" data-el={`items.${i}`} data-card={variant === 'table' ? undefined : ''} data-featured={isLead ? '' : undefined}>
              <div data-part="text">
                {str(s.badge) && <span data-part="badge">{str(s.badge)}</span>}
                <h3 data-part="name">{str(s.name)}</h3>
                {str(s.blurb) && <p data-part="body">{str(s.blurb)}</p>}
              </div>
              {lines(s.features).length > 0 && <ul data-part="features">{lines(s.features).map((f, j) => <li key={j}>{f}</li>)}</ul>}
              <div data-part="text">
                {str(s.price) && <p data-part="price">{str(s.price)}{str(s.per) && <> <span data-part="per">{str(s.per)}</span></>}</p>}
                <Cta label={str(s.label)} href={str(s.href)} kind={isLead ? undefined : 'secondary'} metadata={metadata} />
              </div>
            </li>
          )
        })}
      </ul>
    </Frame>
  )
}

// ── Proof ──────────────────────────────────────────────────────────────────────────────────

function ProofBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('proof', p.variant, metadata)
  const liveRows = liveAsked(p) ? liveReviews(metadata) : []
  if (emptyLive(p, metadata, liveRows.length > 0)) return null
  const all = (liveRows.length ? liveRows : arr(p.items)).filter((q) => str(q.quote))
  const items = variant === 'quote' ? all.slice(0, 3) : variant === 'stats' ? all.slice(0, 1) : all
  const stats = variant === 'stats' ? arr(p.stats).filter((s) => str(s.value) && str(s.label)).slice(0, 4) : []
  const stars = (n: unknown) => { const r = Math.round(Number(n)); return r >= 1 && r <= 5 ? r : 0 }
  return (
    <Frame role="proof" p={p} variant={variant}>
      <Heading p={p} />
      <ul data-part="list" data-el="items">
        {items.map((q, i) => (
          <li key={i} data-part="item" data-el={`items.${i}`} data-card={variant === 'wall' ? '' : undefined}>
            <figure data-part="quote">
              {stars(q.rating) > 0 && <span data-part="rating" role="img" aria-label={`${stars(q.rating)} out of 5`}>{'★'.repeat(stars(q.rating))}</span>}
              <blockquote>{str(q.quote)}</blockquote>
              {str(q.name) && (
                <figcaption data-part="person">
                  {img(q.photo) && (
                    // eslint-disable-next-line @next/next/no-img-element -- owner photo on an arbitrary host
                    <img data-part="photo" src={img(q.photo)!} alt="" loading="lazy" />
                  )}
                  <span data-part="who"><b>{str(q.name)}</b>{str(q.role) && <span>{str(q.role)}</span>}</span>
                </figcaption>
              )}
            </figure>
          </li>
        ))}
      </ul>
      {stats.length > 0 && (
        <ul data-part="stats" data-el="stats">
          {stats.map((s, i) => <li key={i} data-part="stat"><b>{str(s.value)}</b><span>{str(s.label)}</span></li>)}
        </ul>
      )}
    </Frame>
  )
}

// ── FAQ ────────────────────────────────────────────────────────────────────────────────────

function FaqBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('faq', p.variant, metadata)
  const space = (metadata?.space as { faqs?: { question: string; answer: string }[] } | undefined)?.faqs
  const liveRows = p.live !== false && Array.isArray(space) ? space.filter((f) => f && str(f.question)).map((f) => ({ question: str(f.question), answer: str(f.answer) })) : []
  const rows = (liveRows.length ? liveRows : arr(p.items).map((f) => ({ question: str(f.question), answer: str(f.answer) }))).filter((f) => f.question)
  return (
    <Frame role="faq" p={p} variant={variant}>
      <Heading p={p}><Actions p={p} metadata={metadata} /></Heading>
      <div data-part="list" data-el="items">
        {rows.map((f, i) => (
          <details key={i} data-part="item" data-el={`items.${i}`} open={p.open === true || undefined}>
            <summary><span data-part="question">{f.question}</span></summary>
            {f.answer && <p data-part="answer">{f.answer}</p>}
          </details>
        ))}
      </div>
    </Frame>
  )
}

// ── CTA ────────────────────────────────────────────────────────────────────────────────────

function CtaBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('cta', p.variant, metadata)
  return (
    <Frame role="cta" p={p} variant={variant}>
      <div data-part="copy" data-el-group>
        {str(p.eyebrow) && <p data-part="eyebrow" data-el="eyebrow">{str(p.eyebrow)}</p>}
        {str(p.title) && <h2 data-part="title" data-el="title"><InlineText text={str(p.title)} /></h2>}
        {str(p.lead) && <p data-part="lead" data-el="lead">{str(p.lead)}</p>}
      </div>
      <Actions p={p} metadata={metadata} />
    </Frame>
  )
}

// ── The nine roles that complete the set (LIVE-1859) ──────────────────────────────────────────

const ctaOf = (p: Props, metadata: Props | undefined) => str(p.actionLabel) ? <div data-part="actions" data-el-group><Cta label={str(p.actionLabel)} href={str(p.actionHref)} kind="secondary" metadata={metadata} el="actionLabel" /></div> : null

// ── Statement ──────────────────────────────────────────────────────────────────────────────

function StatementBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('statement', p.variant, metadata)
  const phrases = variant === 'ticker' ? arr(p.items).filter((s) => str(s.text)) : []
  return (
    <Frame role="statement" p={p} variant={variant}>
      <div data-part="copy" data-el-group>
        {str(p.eyebrow) && <p data-part="eyebrow" data-el="eyebrow">{str(p.eyebrow)}</p>}
        {str(p.title) && <h2 data-part="title" data-el="title"><InlineText text={str(p.title)} /></h2>}
        {str(p.lead) && <p data-part="lead" data-el="lead">{str(p.lead)}</p>}
        <Actions p={p} metadata={metadata} />
      </div>
      {phrases.length > 0 && <ul data-part="list" data-el="items">{phrases.map((s, i) => <li key={i} data-part="item" data-el={`items.${i}`}>{str(s.text)}</li>)}</ul>}
    </Frame>
  )
}

// ── Letter ─────────────────────────────────────────────────────────────────────────────────

function LetterBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('letter', p.variant, metadata)
  return (
    <Frame role="letter" p={p} variant={variant}>
      <div data-part="copy" data-el-group data-card={variant === 'card' ? '' : undefined}>
        <div data-part="text" data-el-group>
          {str(p.eyebrow) && <p data-part="eyebrow" data-el="eyebrow">{str(p.eyebrow)}</p>}
          {str(p.title) && <h2 data-part="title" data-el="title"><InlineText text={str(p.title)} /></h2>}
          {str(p.lead) && <p data-part="lead" data-el="lead">{str(p.lead)}</p>}
        </div>
        <div data-part="side" data-el-group>
          {p.form === true ? <RoleLetterForm slug={slugOf(metadata)} label={str(p.field)} buttonLabel={str(p.primaryLabel)} /> : <Actions p={p} metadata={metadata} b="none" />}
          {str(p.note) && <p data-part="note" data-el="note">{str(p.note)}</p>}
        </div>
      </div>
    </Frame>
  )
}

// ── Contact ────────────────────────────────────────────────────────────────────────────────
// Details and a way in, never a form of its own: the message section writes the lead and emails the owner.

/** The Space's slug for a form's lead door; null on the editor canvas, where the form is inert. */
const slugOf = (metadata: Props | undefined) => (isLiveRender(metadata) ? (metadata?.links as SiteLinkMap | undefined)?.slug ?? null : null)

function ContactRows({ rows, metadata }: { rows: Props[]; metadata?: Props }) {
  return (
    <ul data-part="list" data-el="items">
      {rows.map((r, i) => {
        const to = str(r.href) ? hrefOf(str(r.href), metadata) : null
        return (
          <li key={i} data-part="item" data-el={`items.${i}`}>
            <span data-part="meta">{str(r.label)}</span>
            <span data-part="value">{to ? <a href={to} {...rel(to)}>{str(r.value)}</a> : str(r.value)}</span>
          </li>
        )
      })}
    </ul>
  )
}

function ContactBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('contact', p.variant, metadata)
  const rows = arr(p.items).filter((r) => str(r.label) && str(r.value))
  // With the form on (LIVE-2517) the details sit under the heading and the form takes the side: the message goes straight to the
  // Space's lead door instead of through a button to another page.
  if (p.form === true) {
    return (
      <Frame role="contact" p={p} variant={variant}>
        <div data-part="copy" data-el-group>
          <Heading p={p} />
          {rows.length > 0 && <ContactRows rows={rows} metadata={metadata} />}
          {str(p.note) && <p data-part="note" data-el="note">{str(p.note)}</p>}
        </div>
        <div data-part="side" data-el="form" data-card=""><RoleContactForm slug={slugOf(metadata)} buttonLabel={str(p.primaryLabel)} topics={lines(p.topics)} /></div>
      </Frame>
    )
  }
  return (
    <Frame role="contact" p={p} variant={variant}>
      <Heading p={p}><Actions p={p} metadata={metadata} /></Heading>
      {(rows.length > 0 || str(p.note)) && (
        <div data-part="side" data-el-group data-card={variant === 'card' ? '' : undefined}>
          {rows.length > 0 && <ContactRows rows={rows} metadata={metadata} />}
          {str(p.note) && <p data-part="note" data-el="note">{str(p.note)}</p>}
        </div>
      )}
    </Frame>
  )
}

// ── Stats ──────────────────────────────────────────────────────────────────────────────────

function StatsBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('stats', p.variant, metadata)
  const liveRows = liveAsked(p) ? liveStats(metadata) : []
  if (emptyLive(p, metadata, liveRows.length > 0)) return null
  const items = (liveRows.length ? liveRows : arr(p.items)).filter((s) => str(s.value) && str(s.label)).slice(0, 6)
  return (
    <Frame role="stats" p={p} variant={variant}>
      <Heading p={p} />
      <ul data-part="list" data-el="items">
        {items.map((s, i) => (
          <li key={i} data-part="item" data-el={`items.${i}`} data-card={variant === 'cards' ? '' : undefined}>
            <b data-part="value">{str(s.value)}</b>
            <span data-part="label">{str(s.label)}</span>
            {str(s.note) && <span data-part="meta">{str(s.note)}</span>}
          </li>
        ))}
      </ul>
    </Frame>
  )
}

// ── Shop ───────────────────────────────────────────────────────────────────────────────────

/** A product's picture: its photo, or its initials as a monogram when it has none and carries a mark. */
function ProductMedia({ s }: { s: Props }) {
  const src = img(s.image)
  if (src) return <Media src={src} alt={str(s.alt)} focus={focusOf(s.focus)} />
  return str(s.mark) ? <figure data-part="media" data-monogram=""><span data-part="mark" aria-hidden="true">{str(s.mark)}</span></figure> : null
}

function ShopBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('shop', p.variant, metadata)
  // The Space's own active products when asked (LIVE-3882), each sold on its own page of the site; else the products the
  // owner typed. A live page holding only the sample copy draws nothing.
  const liveRows = shopLiveAsked(p) ? liveShop(metadata) : []
  if (emptyLive(p, metadata, liveRows.length > 0)) return null
  const items = (liveRows.length ? liveRows : arr(p.items)).filter((s) => str(s.name))
  // With the filters on (LIVE-2517) the list is the one client piece: tabs by category, the count and a price sort over the same items.
  if (p.filters === true) {
    const rows: RoleShopItem[] = items.map((s, index) => ({
      itemIndex: liveRows.length ? undefined : index,
      name: str(s.name), price: str(s.price), badge: str(s.badge), detail: str(s.detail), category: str(s.category),
      image: img(s.image), alt: str(s.alt), focus: focusOf(s.focus) ?? null, href: str(s.href) ? hrefOf(str(s.href), metadata) : null,
      maker: str(s.maker), mark: str(s.mark), label: str(s.label),
    }))
    return (
      <Frame role="shop" p={p} variant={variant}>
        <Heading p={p}>{ctaOf(p, metadata)}</Heading>
        <RoleShopGrid items={rows} card={variant !== 'list'} />
      </Frame>
    )
  }
  return (
    <Frame role="shop" p={p} variant={variant}>
      <Heading p={p}>{ctaOf(p, metadata)}</Heading>
      <ul data-part="list" data-el="items">
        {items.map((s, i) => {
          const to = str(s.href) ? hrefOf(str(s.href), metadata) : null
          return (
            <li key={i} data-part="item" data-el={`items.${i}`} data-card={variant === 'list' ? undefined : ''}>
              <ProductMedia s={s} />
              <div data-part="text">
                {str(s.badge) && <span data-part="badge">{str(s.badge)}</span>}
                <Name text={str(s.name)} href={str(s.href)} metadata={metadata} />
                {str(s.maker) && <p data-part="maker">{str(s.maker)}</p>}
                {str(s.detail) && <p data-part="meta">{str(s.detail)}</p>}
              </div>
              {str(s.price) && <span data-part="price">{str(s.price)}</span>}
              {to && str(s.label) && <span data-part="go" aria-hidden="true">{str(s.label)}</span>}
            </li>
          )
        })}
      </ul>
    </Frame>
  )
}

// ── Library ────────────────────────────────────────────────────────────────────────────────

/** The Space's own journal as library rows (LIVE-3883), read off the rows the site render attaches
 *  (lib/sites/site-journal.ts): the team's posts, then its Journeys and Practices. Each row links to its reading page
 *  on the website itself (`/journal/<slug>`). Empty when the render attached none (the editor canvas, a preview). */
function liveLibrary(metadata: Props | undefined): Props[] {
  return readSiteJournalRows(spaceOf(metadata)).map((r) => ({ ...r }))
}

function LibraryBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('library', p.variant, metadata)
  const liveRows = liveAsked(p) ? liveLibrary(metadata) : []
  if (emptyLive(p, metadata, liveRows.length > 0)) return null
  const items = (liveRows.length ? liveRows : arr(p.items)).filter((s) => str(s.title))
  return (
    <Frame role="library" p={p} variant={variant}>
      <Heading p={p}>{ctaOf(p, metadata)}</Heading>
      <ul data-part="list" data-el="items">
        {items.map((s, i) => (
          <li key={i} data-part="item" data-el={`items.${i}`} data-card={variant === 'list' ? undefined : ''}>
            <Media src={img(s.image)} alt={str(s.alt)} />
            <div data-part="text">
              {str(s.kind) && <span data-part="kind">{str(s.kind)}</span>}
              <Name text={str(s.title)} href={str(s.href)} metadata={metadata} />
              {str(s.excerpt) && <p data-part="body">{str(s.excerpt)}</p>}
              {str(s.meta) && <p data-part="meta">{str(s.meta)}</p>}
            </div>
          </li>
        ))}
      </ul>
    </Frame>
  )
}

// ── People ─────────────────────────────────────────────────────────────────────────────────

function PeopleBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('people', p.variant, metadata)
  const liveRows = liveAsked(p) ? liveTeam(metadata) : []
  if (emptyLive(p, metadata, liveRows.length > 0)) return null
  const all = (liveRows.length ? liveRows : arr(p.items)).filter((s) => str(s.name))
  const items = variant === 'founder' ? all.slice(0, 1) : all
  return (
    <Frame role="people" p={p} variant={variant}>
      <Heading p={p} />
      <ul data-part="list" data-el="items">
        {items.map((s, i) => (
          <li key={i} data-part="item" data-el={`items.${i}`} data-card={variant === 'grid' ? '' : undefined}>
            <Media src={img(s.photo)} alt={str(s.name)} />
            <div data-part="text">
              <Name text={str(s.name)} href={str(s.href)} metadata={metadata} />
              {str(s.role) && <p data-part="role">{str(s.role)}</p>}
              {str(s.bio) && <p data-part="body">{str(s.bio)}</p>}
            </div>
          </li>
        ))}
      </ul>
    </Frame>
  )
}

// ── Gallery ────────────────────────────────────────────────────────────────────────────────

function GalleryBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('gallery', p.variant, metadata)
  const items = arr(p.items).filter((s) => img(s.image) || str(s.caption))
  return (
    <Frame role="gallery" p={p} variant={variant}>
      <Heading p={p}>{ctaOf(p, metadata)}</Heading>
      <ul data-part="list" data-el="items">
        {items.map((s, i) => (
          <li key={i} data-part="item" data-el={`items.${i}`}>
            {img(s.image) && img(s.video) ? (
              <figure data-part="media" data-video="">
                {/* eslint-disable-next-line @next/next/no-img-element -- owner photo on an arbitrary host */}
                <img src={img(s.image)!} alt={str(s.alt) || str(s.caption)} loading="lazy" style={focusOf(s.focus) ? { objectPosition: focusOf(s.focus)! } : undefined} />
                <RoleBgVideo mp4={img(s.video)!} webm={img(s.videoWebm)} poster={img(s.image)} focus={focusOf(s.focus) ?? null} />
              </figure>
            ) : img(s.image) ? <Media src={img(s.image)} alt={str(s.alt) || str(s.caption)} focus={focusOf(s.focus)} /> : <figure data-part="media" />}
            {str(s.caption) && <p data-part="caption">{str(s.caption)}</p>}
          </li>
        ))}
      </ul>
    </Frame>
  )
}

// ── Chapters ───────────────────────────────────────────────────────────────────────────────

function ChaptersBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('chapters', p.variant, metadata)
  const liveRows = liveAsked(p) ? liveChapters(metadata) : []
  if (emptyLive(p, metadata, liveRows.length > 0)) return null
  const items = (liveRows.length ? liveRows : arr(p.items)).filter((s) => str(s.name))
  return (
    <Frame role="chapters" p={p} variant={variant}>
      <Heading p={p}>{ctaOf(p, metadata)}</Heading>
      <ul data-part="list" data-el="items">
        {items.map((s, i) => (
          <li key={i} data-part="item" data-el={`items.${i}`} data-card={variant === 'grid' ? '' : undefined}>
            <Media src={img(s.image)} alt={str(s.alt)} />
            <div data-part="text">
              <Name text={str(s.name)} href={str(s.href)} metadata={metadata} />
              {str(s.place) && <p data-part="meta">{str(s.place)}</p>}
              {str(s.body) && <p data-part="body">{str(s.body)}</p>}
            </div>
          </li>
        ))}
      </ul>
    </Frame>
  )
}

// ── The five roles the block builder names that the set lacked (BLD-210, docs/EDITOR-NEXT.md) ─────────────────
// Words the owner writes, in the same parts every theme styles. Live rows (next openings, the Space's hours) arrive
// with BLD-213; until then an owner types them, so nothing here states a number the owner did not write.

function FirstVisitBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('firstvisit', p.variant, metadata)
  const items = arr(p.items).filter((s) => str(s.title) || str(s.body))
  return (
    <Frame role="firstvisit" p={p} variant={variant}>
      <Heading p={p} />
      <ol data-part="list" data-el="items">
        {items.map((s, i) => (
          <li key={i} data-part="item" data-el={`items.${i}`} data-card={variant === 'grid' ? '' : undefined}>
            <span data-part="index">{i + 1}</span>
            <div data-part="text">
              {str(s.title) && <h3 data-part="name">{str(s.title)}</h3>}
              {str(s.body) && <p data-part="body">{str(s.body)}</p>}
            </div>
          </li>
        ))}
      </ol>
    </Frame>
  )
}

/** A booking row that is a package (LIVE-3882): it has a price or a list of what it holds. */
const isPackageRow = (s: Props) => !!str(s.price) || lines(s.includes).length > 0

function BookingBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('booking', p.variant, metadata)
  // The Space's packages when asked (LIVE-3882), each bought on its own page of the site; else the Space's own openings
  // when it publishes availability (BLD-213); else the owner's typed rows. A live page holding only the sample copy draws nothing.
  const live = packagesAsked(p) ? livePackages(metadata) : liveAsked(p) && p.packages !== true ? liveBooking(metadata) : []
  if (emptyLive(p, metadata, live.length > 0)) return null
  const items = (live.length ? live : arr(p.items).filter((s) => str(s.title))).slice(0, 6) as Props[]
  // One package leads at most: the first one marked.
  const lead = items.findIndex((s) => s.featured === true && isPackageRow(s))
  return (
    <Frame role="booking" p={p} variant={variant}>
      <Heading p={p}>{ctaOf(p, metadata)}</Heading>
      <ul data-part="list" data-el="items">
        {items.map((s, i) => {
          const to = str(s.href) ? hrefOf(str(s.href), metadata) : null
          if (isPackageRow(s)) return (
            <li key={i} data-part="item" data-el={`items.${i}`} data-kind="package" data-featured={i === lead ? '' : undefined} data-card={variant === 'cards' ? '' : undefined}>
              <div data-part="text">
                {str(s.badge) && <span data-part="badge">{str(s.badge)}</span>}
                <Name text={str(s.title)} href={str(s.href)} metadata={metadata} />
                {str(s.body) && <p data-part="body">{str(s.body)}</p>}
              </div>
              {lines(s.includes).length > 0 && (
                <ul data-part="includes">
                  {lines(s.includes).map((l, n) => <li key={n} data-part="include">{l}</li>)}
                </ul>
              )}
              <div data-part="cost">
                {str(s.priceLabel) && <span data-part="pricelabel">{str(s.priceLabel)}</span>}
                {str(s.price) && <b data-part="price">{str(s.price)}</b>}
                {str(s.duration) && <span data-part="duration">{str(s.duration)}</span>}
              </div>
              {to && <span data-part="go" aria-hidden="true">{str(s.label) || '→'}</span>}
            </li>
          )
          return (
            <li key={i} data-part="item" data-el={`items.${i}`} data-card={variant === 'cards' ? '' : undefined}>
              <div data-part="when">
                {str(s.day) && <b data-part="day">{str(s.day)}</b>}
                {str(s.time) && <span data-part="time">{str(s.time)}</span>}
              </div>
              <div data-part="text">
                <Name text={str(s.title)} href={str(s.href)} metadata={metadata} />
                {str(s.note) && <p data-part="meta">{str(s.note)}</p>}
              </div>
              {to && <span data-part="go" aria-hidden="true">→</span>}
            </li>
          )
        })}
      </ul>
    </Frame>
  )
}

function LocationsBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('locations', p.variant, metadata)
  const src = img(p.image)
  const live = liveAsked(p) ? liveLocation(metadata) : null
  if (emptyLive(p, metadata, !!live)) return null
  const rows = (live ? live.items : arr(p.items)).filter((r) => str(r.label) && str(r.value))
  const address = live?.address || str(p.address)
  return (
    <Frame role="locations" p={p} variant={variant} media={!!src && variant === 'split'}>
      <div data-part="copy" data-el-group>
        <Heading p={p} />
        {address && <address data-part="address" data-el="address">{address}</address>}
        {rows.length > 0 && (
          <ul data-part="list" data-el="items">
            {rows.map((r, i) => (
              <li key={i} data-part="item" data-el={`items.${i}`}><span data-part="meta">{str(r.label)}</span><span data-part="value">{str(r.value)}</span></li>
            ))}
          </ul>
        )}
        {str(p.areas) && !(live && p.sample === true) && <p data-part="note" data-el="areas">{str(p.areas)}</p>}
        <Actions p={p} metadata={metadata} />
      </div>
      {variant === 'split' && <Media src={src} alt={str(p.alt)} el="image" />}
    </Frame>
  )
}

function BusinessBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('business', p.variant, metadata)
  const items = arr(p.items).filter((s) => str(s.name))
  return (
    <Frame role="business" p={p} variant={variant}>
      <Heading p={p} />
      <ul data-part="list" data-el="items">
        {items.map((s, i) => (
          <li key={i} data-part="item" data-el={`items.${i}`} data-card={variant === 'grid' ? '' : undefined}>
            <h3 data-part="name">{str(s.name)}</h3>
            {str(s.body) && <p data-part="body">{str(s.body)}</p>}
          </li>
        ))}
      </ul>
    </Frame>
  )
}

// ── Give (LIVE-4896) ─────────────────────────────────────────────────────────────────────────

/** "25, 50, 100" as whole-dollar amounts: positive, at most six, no repeats. */
function giveAmounts(v: unknown): number[] {
  const seen = new Set<number>()
  for (const part of str(v).split(/[,\s]+/)) {
    const n = Math.round(Number(part.replace(/^\$/, '')))
    if (Number.isFinite(n) && n > 0 && n <= 1_000_000) seen.add(n)
    if (seen.size >= 6) break
  }
  return [...seen]
}

/** The Theme Kit feature map's Give role (Donations): the owner's words, a few amounts and one button, each opening the
 *  website's own Give page (LIVE-4895), with the amount picked when a chip is pressed. On a live website it draws only
 *  while the Space has an open fund that can take a gift (the link map's giveHref), or a page of its own named give;
 *  on the Space page it draws nothing, because the Space page has its own Donate tab. On the editor canvas it draws. */
function GiveBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('give', p.variant, metadata)
  const links = metadata?.links as SiteLinkMap | undefined
  const target = links ? links.giveHref ?? (links.pages.includes('give') ? `${links.siteBase}/give` : null) : isLiveRender(metadata) ? null : '/give'
  if (!target) return null
  const amounts = giveAmounts(p.amounts)
  const label = str(p.primaryLabel) || 'Give'
  const chipHref = (dollars: number) => (links?.giveHref ? `${links.giveHref}?amount=${dollars * 100}` : target)
  return (
    <Frame role="give" p={p} variant={variant}>
      <div data-part="copy" data-el-group>
        {str(p.eyebrow) && <p data-part="eyebrow" data-el="eyebrow">{str(p.eyebrow)}</p>}
        {str(p.title) && <h2 data-part="title" data-el="title"><InlineText text={str(p.title)} /></h2>}
        {str(p.lead) && <p data-part="lead" data-el="lead">{str(p.lead)}</p>}
      </div>
      <div data-part="actions" data-el-group>
        {amounts.length > 0 && (
          <ul data-part="amounts" data-el="amounts">
            {amounts.map((d) => <li key={d}><a data-part="amount" href={chipHref(d)}>{`$${d.toLocaleString('en-US')}`}</a></li>)}
          </ul>
        )}
        <a data-part="cta" data-el="primaryLabel" href={target}>{label}</a>
      </div>
    </Frame>
  )
}

// ── Recording (LIVE-4933) ────────────────────────────────────────────────────────────────────

/** The Theme Kit handoff's Recording player role: the owner's words and one Airwaves recording, played on the website.
 *  On a live website the site render resolved the recording as a stranger (lib/sites/site-recordings-load.ts): a
 *  public one plays from the media door on Frequency's origin, a Members or paid one shows its title and a locked note,
 *  and one that is gone or not picked draws nothing. Where the render attached nothing (the editor canvas, a preview),
 *  the gated player island asks the route itself, so the owner hears what they picked. */
function RecordingBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('recording', p.variant, metadata)
  const id = str(p.recordingId)
  const live = isLiveRender(metadata)
  const transcript = p.transcript !== false
  const resolved = id ? readSiteRecording(spaceOf(metadata), id) : null
  if (live && (!id || resolved === null)) return null
  let player: ReactNode
  if (!id) player = <p data-part="notice">Pick a recording to play it here.</p>
  else if (resolved === undefined || resolved === null) player = <RecordingBlockEmbed recordingId={id} showTranscript={transcript} />
  else if (resolved.status === 'locked') {
    player = (
      <div data-part="notice">
        <strong>{resolved.title}</strong>
        <span>{resolved.reason === 'access' ? 'This recording needs access you do not have right now.' : resolved.mediaKind === 'video' ? 'Join this space to watch.' : 'Join this space to listen.'}</span>
      </div>
    )
  } else {
    const origin = (metadata?.links as SiteLinkMap | undefined)?.origin ?? ''
    const r = resolved.recording
    const src = r.src.startsWith('/') ? `${origin}${r.src}` : r.src
    player = <AirwavesPlayer {...r} src={src} transcript={transcript ? r.transcript : undefined} />
  }
  return (
    <Frame role="recording" p={p} variant={variant}>
      <Heading p={p} />
      <div data-part="player" data-el="recordingId">{player}</div>
    </Frame>
  )
}

function StoryBlock({ p, metadata }: Ctx) {
  const variant = roleVariant('story', p.variant, metadata)
  const src = img(p.image)
  const lines = arr(p.items).filter((s) => str(s.text))
  return (
    <Frame role="story" p={p} variant={variant} media={!!src && variant === 'split'}>
      <div data-part="copy" data-el-group>
        {/* eslint-disable-next-line @next/next/no-img-element -- owner photo on an arbitrary host */}
        {img(p.portrait) && <img data-part="portrait" data-el="portrait" src={img(p.portrait)!} alt="" loading="lazy" />}
        <Heading p={p} />
        {lines.length > 0 && <div data-part="lines" data-el="items">{lines.map((s, i) => <p key={i} data-part="body" data-el={`items.${i}`}>{str(s.text)}</p>)}</div>}
        {str(p.quote) && <blockquote data-part="quote" data-el="quote">{str(p.quote)}</blockquote>}
        {str(p.note) && <p data-part="note" data-el="note" data-tone={str(p.noteTone) === 'exploratory' ? 'exploratory' : undefined}>{str(p.noteLabel) && <b>{str(p.noteLabel)}</b>}{str(p.note)}</p>}
        <Actions p={p} metadata={metadata} />
      </div>
      {variant === 'split' && (str(p.caption) && src ? (
        <figure data-part="figure" data-el="image">
          <Media src={src} alt={str(p.alt)} focus={focusOf(p.focus)} />
          <figcaption data-part="caption" data-el="caption">{str(p.caption)}</figcaption>
        </figure>
      ) : <Media src={src} alt={str(p.alt)} focus={focusOf(p.focus)} el="image" />)}
    </Frame>
  )
}

// ── Registration ───────────────────────────────────────────────────────────────────────────

const text = (label: string, hint?: string) => ({ type: 'text', label, ...(hint ? { hint } : {}) }) as const
const area = (label: string, hint?: string) => ({ type: 'textarea', label, ...(hint ? { hint } : {}) }) as const
const image = { ...loomImageField, label: 'Photo' }
const VOICE_HINT = 'Wrap a word in *stars* to set it in the theme\'s italic voice.'
const LINK_HINT = 'Start with ~/ for a page of this site, like ~/book.'
const yesNo = (label: string) => ({ type: 'radio', label, options: [{ label: 'Yes', value: true }, { label: 'No', value: false }] }) as const
const toneField = { type: 'select', label: 'Ground', options: [{ label: 'Theme default', value: '' }, { label: 'Page', value: 'canvas' }, { label: 'Soft', value: 'surface' }, { label: 'Band', value: 'band' }] } as const
const variantField = (role: RoleId) => ({
  type: 'select',
  label: 'Layout',
  options: [{ label: 'Theme default', value: '' }, ...Object.entries(ROLES[role].variants).map(([value, v]) => ({ label: v.label, value }))],
}) as const
const head = { eyebrow: text('Small label'), title: area('Heading', VOICE_HINT), lead: area('Line under the heading') }
const action = { actionLabel: text('Button beside the heading'), actionHref: text('Button beside the heading: where it goes', LINK_HINT) }

function role(id: RoleId, fields: Record<string, unknown>, Comp: (args: Ctx & { now?: Date }) => ReactNode, extra: Props = {}): ComponentConfig {
  const defaults: Props = { ...ROLES[id].sample }
  delete defaults.sample
  return {
    label: ROLES[id].label,
    fields: { variant: variantField(id), ...fields, tone: toneField, layout: layoutField },
    defaultProps: { variant: '', tone: '', ...defaults, ...extra, layout: layoutDefault },
    render: (props: Props & { puck?: { metadata?: Props } }) => <Comp p={props} metadata={props.puck?.metadata} />,
  } as ComponentConfig
}

export const rolesComponents: Record<string, ComponentConfig> = {
  [ROLES.hero.type]: role('hero', {
    ...head,
    image, alt: text('Photo description', 'For screen readers.'), focus: text('Photo crop', 'Where the crop sits, like 50% 30%. Leave empty for the middle.'),
    flip: { type: 'radio', label: 'Photo side (beside the words)', options: [{ label: 'Right', value: false }, { label: 'Left', value: true }] },
    primaryLabel: text('Main button'), primaryHref: text('Main button: where it goes', LINK_HINT),
    secondaryLabel: text('Second button'), secondaryHref: text('Second button: where it goes', LINK_HINT),
    cardImage: { ...loomImageField, label: 'Small print over the photo (optional)' }, cardLabel: text('Small print: name'), cardPrice: text('Small print: price'), cardHref: text('Small print: where it goes', LINK_HINT),
    seal: text('Words round the seal on the photo (optional)', 'They run round a circle, so end with a dot and a space.'),
    facts: { type: 'array', label: 'Facts under the buttons (optional)', hint: 'True and short, like 90 min · Integrated massage.', arrayFields: { value: text('Figure or word'), label: text('What it means') } },
  }, HeroBlock, { flip: false }),
  [ROLES.steps.type]: role('steps', {
    ...head,
    items: { type: 'array', label: 'Steps', arrayFields: { title: text('Name'), body: area('Words') } },
  }, StepsBlock),
  [ROLES.offerings.type]: role('offerings', {
    ...head, ...action,
    live: yesNo('Use the Space\'s own practices, journeys and circles'),
    items: { type: 'array', label: 'Offerings', arrayFields: {
      image, alt: text('Photo description', 'For screen readers.'), title: text('Name'), body: area('Line under the name'), price: text('Price'), href: text('Link', LINK_HINT),
      kicker: text('Who it is for (optional)', 'A few words above the name.'), badge: text('Badge (optional)'),
      points: area('What it includes (optional)', 'One per line.'), noteLabel: text('Note heading (optional)'), note: area('Note (optional)'),
      meta: text('Details (optional)', 'Separate them with a dot, like 90 min · In person.'), sample: text('Sample tag (optional)', 'For a price or time that is still a placeholder.'),
      label: text('Button (optional)', 'Shows a button with the price beside it.'),
    } },
  }, OfferingsBlock),
  [ROLES.gatherings.type]: role('gatherings', {
    ...head, ...action,
    live: yesNo('Use the Space\'s own upcoming events'),
    count: { type: 'number', label: 'How many to show', min: 1, max: 12 },
    image, alt: text('Photo description', 'List beside a photo only.'),
    empty: area('Line when there are no dates yet'),
    items: { type: 'array', label: 'Dates', hint: 'Used when the Space has no upcoming events of its own.', arrayFields: { month: text('Month'), day: text('Day'), title: text('Name'), time: text('Time'), place: text('Place'), href: text('Link', LINK_HINT) } },
  }, GatheringsBlock),
  [ROLES.membership.type]: role('membership', {
    ...head,
    items: { type: 'array', label: 'Plans', hint: 'Mark one as the lead plan. The spotlight layout needs one.', arrayFields: { name: text('Name'), blurb: area('Line under the name'), price: text('Price'), per: text('After the price', 'Like / month.'), features: area('What it includes', 'One per line.'), badge: text('Badge'), featured: yesNo('Lead plan'), label: text('Button'), href: text('Link', LINK_HINT) } },
  }, MembershipBlock),
  [ROLES.proof.type]: role('proof', {
    live: yesNo('Use the Space\'s own reviews'),
    ...head,
    items: { type: 'array', label: 'Quotes', arrayFields: { quote: area('Quote'), name: text('Name'), role: text('Role'), photo: { ...loomImageField, label: 'Face' }, rating: { type: 'number', label: 'Stars (1 to 5)', min: 1, max: 5 } } },
    stats: { type: 'array', label: 'Figures (quote beside figures only)', hint: 'Real numbers only.', arrayFields: { value: text('Number'), label: text('What it counts') } },
  }, ProofBlock),
  [ROLES.faq.type]: role('faq', {
    ...head,
    live: yesNo('Use the Space\'s own questions'),
    open: yesNo('Show every answer (no tapping to open)'),
    primaryLabel: text('Button under the heading'), primaryHref: text('Button under the heading: where it goes', LINK_HINT),
    items: { type: 'array', label: 'Questions', hint: 'Used when the Space has no questions of its own.', arrayFields: { question: text('Question'), answer: area('Answer') } },
  }, FaqBlock),
  [ROLES.cta.type]: role('cta', {
    ...head,
    primaryLabel: text('Main button'), primaryHref: text('Main button: where it goes', LINK_HINT),
    secondaryLabel: text('Second button'), secondaryHref: text('Second button: where it goes', LINK_HINT),
  }, CtaBlock),
  [ROLES.statement.type]: role('statement', {
    eyebrow: text('Small label'), title: area('Statement', VOICE_HINT), lead: area('Line under the statement'),
    items: { type: 'array', label: 'Short phrases (line layout only)', arrayFields: { text: text('Phrase') } },
    primaryLabel: text('Main button'), primaryHref: text('Main button: where it goes', LINK_HINT),
    secondaryLabel: text('Second button'), secondaryHref: text('Second button: where it goes', LINK_HINT),
  }, StatementBlock),
  [ROLES.letter.type]: role('letter', {
    eyebrow: text('Small label'), title: area('Heading', VOICE_HINT), lead: area('Line under the heading'),
    primaryLabel: text('Button'), primaryHref: text('Button: where it goes', LINK_HINT),
    form: yesNo('Take the email right here (a sign-up form in place of the button link)'),
    field: text('Label over the email box (form only)'),
    note: text('Small print under the button'),
  }, LetterBlock),
  [ROLES.contact.type]: role('contact', {
    ...head,
    items: { type: 'array', label: 'Details', hint: 'An email address in a link goes through the site\'s own contact page when it has one.', arrayFields: { label: text('Label'), value: text('Detail'), href: text('Link', LINK_HINT) } },
    primaryLabel: text('Main button'), primaryHref: text('Main button: where it goes', LINK_HINT),
    secondaryLabel: text('Second button'), secondaryHref: text('Second button: where it goes', LINK_HINT),
    form: yesNo('Take messages right here (a contact form; the main button names its send button)'),
    topics: area('Topics to pick from (form only)', 'One per line. Leave empty for no topic box.'),
    note: text('Small print'),
  }, ContactBlock),
  [ROLES.stats.type]: role('stats', {
    live: yesNo('Use the Space\'s own figures'),
    ...head,
    items: { type: 'array', label: 'Figures', hint: 'Real numbers only.', arrayFields: { value: text('Number'), label: text('What it counts'), note: text('Small line') } },
  }, StatsBlock),
  [ROLES.shop.type]: role('shop', {
    live: yesNo('Use the Space\'s own products (each one is sold on its own page of this site)'),
    ...head, ...action,
    filters: yesNo('Let people sort the products (tabs by category, and a price sort)'),
    items: { type: 'array', label: 'Products', arrayFields: { image, alt: text('Photo description', 'For screen readers.'), focus: text('Photo crop', 'Where the crop sits, like 50% 30%. Leave empty for the middle.'), name: text('Name'), price: text('Price'), badge: text('Badge'), detail: text('Line under the name', 'Material, size or finish.'), category: text('Category', 'Used for the tabs, like Belts.'), maker: text('Maker (optional)'), mark: text('Initials when there is no photo (optional)', 'Two letters, drawn as a monogram.'), label: text('Button words (optional)', 'Shown when the product has a link, like View.'), href: text('Link', LINK_HINT) } },
  }, ShopBlock, { live: true }),
  [ROLES.library.type]: role('library', {
    live: yesNo('Use the Space\'s own posts, Journeys and Practices'),
    ...head, ...action,
    items: { type: 'array', label: 'Things to watch, read or do', arrayFields: { image, alt: text('Photo description', 'For screen readers.'), title: text('Name'), kind: text('Kind'), excerpt: area('A line or two about it'), meta: text('Length or detail'), href: text('Link', LINK_HINT) } },
  }, LibraryBlock),
  [ROLES.people.type]: role('people', {
    live: yesNo('Use the Space\'s own team'),
    ...head,
    items: { type: 'array', label: 'People', hint: 'The one-person layout shows the first.', arrayFields: { photo: { ...loomImageField, label: 'Photo' }, name: text('Name'), role: text('Role'), bio: area('A few words'), href: text('Link', LINK_HINT) } },
  }, PeopleBlock),
  [ROLES.gallery.type]: role('gallery', {
    ...head, ...action,
    items: { type: 'array', label: 'Photos', arrayFields: { image, alt: text('Photo description', 'For screen readers.'), focus: text('Photo crop', 'Where the crop sits, like 50% 30%. Leave empty for the middle.'), caption: text('Caption'), video: text('Background video (MP4)', 'Optional. A short silent clip that loops over the photo. The photo shows while it loads and for anyone who turns motion off.'), videoWebm: text('Background video (WebM)', 'Optional. A smaller copy of the same clip, used where the browser can play it.') } },
  }, GalleryBlock),
  [ROLES.chapters.type]: role('chapters', {
    live: yesNo('Use the Space\'s own chapters'),
    ...head, ...action,
    items: { type: 'array', label: 'Groups', arrayFields: { image, alt: text('Photo description', 'For screen readers.'), name: text('Name'), place: text('Place'), body: area('Line under the name'), href: text('Link', LINK_HINT) } },
  }, ChaptersBlock),
  [ROLES.firstvisit.type]: role('firstvisit', {
    ...head,
    items: { type: 'array', label: 'Steps of a first visit', hint: 'Who is there, how long, what to bring, what happens at the door.', arrayFields: { title: text('Name'), body: area('Words') } },
  }, FirstVisitBlock),
  [ROLES.booking.type]: role('booking', {
    ...head, ...action,
    packages: yesNo('Show the Space\'s packages (each one is bought on its own page of this site)'),
    items: { type: 'array', label: 'Open times or packages', hint: 'Type the times that have room, or a package with its price and what it holds. They are your words until the Space\'s own are connected.', arrayFields: {
      day: text('Day'), time: text('Time'), title: text('Name'), note: text('Small line'), href: text('Link', LINK_HINT),
      body: area('Package: line under the name'), includes: area('Package: what it holds', 'One per line.'), duration: text('Package: how long it runs'),
      price: text('Package: price'), priceLabel: text('Package: word over the price', 'Like Package.'), badge: text('Package: badge'),
      featured: yesNo('Package: lead with this one'), label: text('Package: button words'),
    } },
  }, BookingBlock, { packages: false }),
  [ROLES.locations.type]: role('locations', {
    ...head,
    live: yesNo('Use the Space\'s own address, hours and contact lines'),
    address: text('Address'),
    items: { type: 'array', label: 'Details', arrayFields: { label: text('Label'), value: text('Detail') } },
    areas: area('Neighbourhoods people come from'),
    image, alt: text('Photo description', 'For screen readers.'),
    primaryLabel: text('Button'), primaryHref: text('Button: where it goes', LINK_HINT),
  }, LocationsBlock),
  [ROLES.business.type]: role('business', {
    ...head,
    items: { type: 'array', label: 'Tools', arrayFields: { name: text('Name'), body: area('Line under the name') } },
  }, BusinessBlock),
  [ROLES.give.type]: role('give', {
    ...head,
    amounts: text('Amounts to suggest', 'Whole dollars, separated by commas, like 25, 50, 100.'),
    primaryLabel: text('Button', 'Opens your Give page. Leave empty for Give.'),
  }, GiveBlock),
  [ROLES.recording.type]: role('recording', {
    recordingId: { ...recordingPickerField, label: 'Recording' },
    ...head,
    transcript: yesNo('Show the words of the recording under the player, when it has them'),
  }, RecordingBlock, { recordingId: '', transcript: true }),
  [ROLES.story.type]: role('story', {
    ...head,
    items: { type: 'array', label: 'Lines of the story', arrayFields: { text: area('Words') } },
    quote: area('The line by the door'),
    noteLabel: text('Note heading (optional)'), note: area('Note under the story (optional)'),
    noteTone: { type: 'select', label: 'Note kind', options: [{ label: 'Plain', value: '' }, { label: 'Exploratory (not a claim)', value: 'exploratory' }] },
    portrait: { ...loomImageField, label: 'Small round portrait beside the words (optional)' },
    image, alt: text('Photo description', 'For screen readers.'), focus: text('Photo crop', 'Where the crop sits, like 50% 30%. Leave empty for the middle.'),
    caption: text('Caption under the photo (optional)'),
    flip: { type: 'radio', label: 'Photo side (beside the words)', options: [{ label: 'Right', value: false }, { label: 'Left', value: true }] },
    primaryLabel: text('Main button'), primaryHref: text('Main button: where it goes', LINK_HINT),
    secondaryLabel: text('Second button'), secondaryHref: text('Second button: where it goes', LINK_HINT),
  }, StoryBlock),
}

export const ROLE_CATEGORY_COMPONENTS = Object.keys(rolesComponents)

/** True when the Space has its own rows for this role (the same readers the live render uses). */
export function roleHasSpaceRows(id: RoleId, metadata: Props | undefined, now: Date): boolean {
  switch (id) {
    case 'gatherings': return liveEvents(metadata, now, 1).length > 0
    case 'faq': { const faqs = (metadata?.space as { faqs?: unknown } | undefined)?.faqs; return Array.isArray(faqs) && faqs.some((f) => !!f && !!str((f as Props).question)) }
    case 'offerings': return liveOfferings(metadata).length > 0
    case 'proof': return liveReviews(metadata).length > 0
    case 'stats': return liveStats(metadata).length > 0
    case 'people': return liveTeam(metadata).length > 0
    case 'chapters': return liveChapters(metadata).length > 0
    case 'booking': return liveBooking(metadata).length > 0 || livePackages(metadata).length > 0
    case 'locations': return liveLocation(metadata) !== null
    case 'shop': return liveShop(metadata).length > 0
    case 'library': return liveLibrary(metadata).length > 0
    case 'membership': return livePlans(metadata).length > 0
    default: return false
  }
}

/** The visitor gate as one question (BLD-304): does this role block draw nothing for a visitor? True for the sample copy
 *  of a live role on a live page when the Space has no rows of its own to put in its place (the `emptyLive` rule every
 *  live role renderer applies). The host still sees it on the canvas, flagged as sample. */
export function roleDrawsNothingForVisitor(id: RoleId, props: Props, metadata: Props | undefined, now = new Date()): boolean {
  return emptyLive(props, metadata, roleHasSpaceRows(id, metadata, now))
}

/** The metadata an Add-sheet preview renders with (BLD-202): the Space's own rows when this role is live and the Space has
 *  some, else no Space at all, so the block draws its flagged sample instead of an empty live section. */
export function rolePreviewMetadata(id: RoleId, metadata: Props | undefined, now = new Date()): Props | undefined {
  if (ROLES[id].live && roleHasSpaceRows(id, metadata, now)) return metadata
  if (!metadata || !('space' in metadata)) return metadata
  const { space: _space, ...rest } = metadata
  return rest
}

/** The rows a role would send in an email (BLD-302): the Space's own rows when the role is live and the Space has some,
 *  else the rows the owner wrote. The same precedence the send-time data-block resolver uses (a live value wins, the
 *  stored snapshot stays when the row is gone), read once so the email lens shows what the send will fix. */
export function roleRowsAtSend(id: RoleId, p: Props, metadata: Props | undefined, now = new Date()): Props[] {
  const stored = arr(p.items)
  if (!ROLES[id].live || !liveAsked(p) || (id === 'shop' && !shopLiveAsked(p))) return stored
  const live: Props[] = (() => {
    switch (id) {
      case 'gatherings': return liveEvents(metadata, now, Math.max(1, Math.min(12, Number(p.count) || 6)))
      case 'offerings': return liveOfferings(metadata)
      case 'proof': return liveReviews(metadata)
      case 'stats': return liveStats(metadata)
      case 'people': return liveTeam(metadata)
      case 'chapters': return liveChapters(metadata)
      case 'shop': return liveShop(metadata)
      case 'membership': return livePlans(metadata)
      default: return []
    }
  })()
  return live.length ? live : stored
}
