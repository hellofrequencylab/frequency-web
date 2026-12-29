'use client'
/* eslint-disable @next/next/no-img-element -- kit art and the owner's stored product photos are plain files on public/ and Supabase storage, never routed through /_next/image (PERF-012) */
// THE PUBLIC CONSCIOUS COPPER ARMORY SITE, CLIENT HALF (LIVE-3171). The design export's website template
// (templates/website/Website.jsx) as real pages: Shop (home), About, Product, Checkout, Contact, What's On, Join the
// list, and Book, Membership, Groups and Library while the Space has them. Every page is its own address, so links work
// without script and every page is indexable.
//
// REAL PARTS ONLY. The shop, events, plans, groups, library and services are the Space's own, read on the server
// (copper-armory-public.tsx). The design's sample products, reviews, stats, team and plans are never drawn. The cart is a
// local claim list in this browser; a piece that pays by card hands off to its real Frequency checkout, any other is claimed by message, so this page never
// asks for a card. The contact and newsletter forms post through the public contact door (submitContactForm), which
// answers for real.
import * as React from 'react'
import { KitPage } from './kit-section'
import { submitContactForm } from '@/app/(main)/spaces/[slug]/contact-form-actions'
import {
  Accordion, Button, CartDrawer, CartLineItem, ChapterCard, Closer, ContactForm, EmptyState, EventRow, FeatureCard, Hero, LibraryCard,
  LocationPanel, NewsletterSignup, OfferCard, PhotoGrid, PlanCard, ProductCard, ProductGallery, Section, Select, StatRow, Statement,
  SiteFooter, SiteHeader, StepList, StockBadge, StorySplit, TextLink, type SubmitResult,
} from './copper-armory-kit'
import {
  CCA_ASSETS, CCA_BOOK_FACTS, CCA_CARE_FAQ, CCA_EDU, CCA_ETHOS, CCA_FINGER_MAP, CCA_GALLERY, CCA_PRODUCT_DETAILS, CCA_STEPS,
  COPPER_ARMORY_LABEL, copperArmoryHref, type CopperArmoryPage,
} from './copper-armory-pages'

export interface CcaProduct { id: string; name: string; description: string; category: string; priceCents: number; images: string[]; stock: number | null; href: string
  /** The piece pays by card on its Frequency page; false while that page is not public or the Space takes no card payments,
   *  and the claim goes to the forge as a message instead. */
  payable: boolean }
export interface CcaEvent { id: string; day: string; date: string; time: string; title: string; place: string; href: string }
export interface CcaPlan { id: string; name: string; price: string; per: string; blurb: string; features: string[]; href: string }
export interface CcaGroup { id: string; name: string; place: string; body: string; image: string | null; href: string }
export interface CcaLibraryItem { id: string; title: string; kind: string; meta: string; image: string | null; href: string }
export interface CcaService { id: string; name: string; line: string; price: string; length: string }
export interface CcaLink { label: string; href: string; external?: boolean }

export interface CopperArmorySiteProps {
  page: CopperArmoryPage
  slug: string
  siteBase: string
  mode: 'night' | 'day'
  corners: 'sharp' | 'forged' | 'soft'
  spacing: 'tight' | 'standard' | 'roomy'
  header: 'bar' | 'pill'
  footer: 'full' | 'minimal'
  products: CcaProduct[]
  events: CcaEvent[]
  plans: CcaPlan[]
  groups: CcaGroup[]
  library: CcaLibraryItem[]
  services: CcaService[]
  /** The Space's real booking page on Frequency, when it takes bookings. */
  bookHref: string | null
  /** The site's header button (the Space's own CTA, "Become a member" by default). */
  cta: CcaLink | null
  /** The Join pill: the Space on Frequency. */
  join: CcaLink
  contact: { place: string; email: string | null; phone: string | null; hours: string | null }
}

const A = CCA_ASSETS
const caps: React.CSSProperties = { fontFamily: 'var(--ca-font-display)', fontWeight: 500, letterSpacing: 'var(--ca-ls-label)', textTransform: 'uppercase' }
const cardBox: React.CSSProperties = { background: 'var(--ca-surface-card)', border: '1px solid var(--ca-border-subtle)', borderRadius: 'var(--ca-radius-lg)', boxShadow: 'var(--ca-shadow-card)' }
const grid = (min: number): React.CSSProperties => ({ display: 'grid', gridTemplateColumns: `repeat(auto-fill,minmax(min(100%,${min}px),1fr))`, gap: 'var(--ca-grid-gap)' })
const split: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,340px),1fr))', gap: '32px 56px', alignItems: 'start' }
const lede: React.CSSProperties = { margin: 0, fontWeight: 300, fontSize: 'clamp(20px,2.4vw,var(--ca-fs-lede))', lineHeight: 1.34, textWrap: 'pretty' }
const slim: React.CSSProperties = { paddingTop: 'clamp(48px,7vw,80px)', paddingBottom: 'clamp(40px,6vw,64px)' }
const stepBtn: React.CSSProperties = { width: 48, height: 50, padding: 0, fontFamily: 'var(--ca-font-display)', fontSize: 'var(--ca-fs-tab)', color: 'var(--ca-text-heading)', background: 'none', border: 0, cursor: 'pointer' }
const money = (cents: number) => (cents ? '$' + (cents / 100).toFixed(2) : 'Free')
const anvil = <img src={A + 'icons/anvil.webp'} alt="" style={{ height: 40 }} />
const SHIP_LINE = 'Made to order. Shipped to you, or picked up and fitted at a pop-up.'

/** The badge a product earns from its real stock: never a made-up count. */
function stockOf(p: CcaProduct): { status: 'limited' | 'inStock' | 'soldOut'; badge: string | null; sub?: string } {
  if (p.stock === 0) return { status: 'soldOut', badge: 'Sold Out' }
  if (p.stock != null && p.stock <= 5) return { status: 'limited', badge: `${p.stock} Left`, sub: '(Small batch)' }
  return { status: 'inStock', badge: null }
}

interface CartItem { id: string; name: string; image: string; category: string; priceCents: number; qty: number; href: string; payable?: boolean }

// The cart is a claim list in this browser's storage, read through useSyncExternalStore so the server render (an empty
// cart) and the first client render agree, and two tabs stay in step through the storage event.
const CART_EVENT = 'cca-cart'
const subscribeCart = (fn: () => void) => { window.addEventListener('storage', fn); window.addEventListener(CART_EVENT, fn); return () => { window.removeEventListener('storage', fn); window.removeEventListener(CART_EVENT, fn) } }
const noSubscribe = () => () => {}

function useCart(slug: string) {
  const key = `cca-cart-${slug}`
  const raw = React.useSyncExternalStore(subscribeCart, () => { try { return localStorage.getItem(key) ?? '[]' } catch { return '[]' } }, () => '[]')
  const cart = React.useMemo<CartItem[]>(() => {
    try {
      const v = JSON.parse(raw) as unknown
      return Array.isArray(v) ? v.filter((i): i is CartItem => !!i && typeof i === 'object' && typeof (i as CartItem).id === 'string') : []
    } catch { return [] }
  }, [raw])
  const setCart = React.useCallback((next: (cc: CartItem[]) => CartItem[]) => {
    let current: CartItem[] = []
    try { const v = JSON.parse(localStorage.getItem(key) ?? '[]') as unknown; if (Array.isArray(v)) current = v as CartItem[] } catch { /* a broken saved cart starts empty */ }
    try { localStorage.setItem(key, JSON.stringify(next(current))) } catch { /* private mode: nothing is kept */ }
    window.dispatchEvent(new Event(CART_EVENT))
  }, [key])
  return { cart, setCart }
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '6px 0', fontSize: strong ? 'var(--ca-fs-price)' : 'var(--ca-fs-body)', fontWeight: strong ? 700 : 400, color: strong ? 'var(--ca-text-heading)' : 'var(--ca-text-body)' }}><span>{label}</span><span>{value}</span></div>
}

export function CopperArmorySite(props: CopperArmorySiteProps) {
  const { page, slug, siteBase, products, events, plans, groups, library, services, bookHref, cta, join, contact } = props
  const href = (p: CopperArmoryPage, anchor?: string) => copperArmoryHref(siteBase, p, anchor)
  const { cart, setCart } = useCart(slug)
  const [open, setOpen] = React.useState(false)
  const [cat, setCat] = React.useState('All')
  const [sort, setSort] = React.useState('Featured')
  const [hover, setHover] = React.useState<string | null>(null)
  // The product page reads its piece from ?id= (the site is cached per address, so the query is read in the browser).
  const pid = React.useSyncExternalStore(noSubscribe, () => (page === 'product' ? new URLSearchParams(window.location.search).get('id') : null), () => null)

  // Forms post through the public contact door; its own answer decides success.
  const letter = async (email: string, company: string): Promise<SubmitResult> => {
    const r = await submitContactForm({ slug, name: '', email, phone: '', message: '', optIn: true, company })
    return r.ok ? true : r.error
  }
  const message = async (v: { name: string; email: string; message: string; optIn: boolean; company: string }): Promise<SubmitResult> => {
    const r = await submitContactForm({ slug, name: v.name, email: v.email, phone: '', message: v.message, optIn: v.optIn, company: v.company })
    return r.ok ? true : r.error
  }

  // A claim the site cannot take by card goes to the forge through the same door: a Deal and an email to the owner, with
  // every claimed piece, its quantity and price, and the buyer's sizing note in the message.
  const claim = async (v: { name: string; email: string; message: string; optIn: boolean; company: string }, pieces: CartItem[]): Promise<SubmitResult> => {
    const list = pieces.map((i) => `${i.qty} x ${i.name} (${money(i.priceCents * i.qty)})`).join('\n')
    const r = await submitContactForm({ slug, name: v.name, email: v.email, phone: '', message: `Claim from the website:\n${list}\n\n${v.message}`, optIn: v.optIn, company: v.company })
    if (!r.ok) return r.error
    setCart((cc) => cc.filter((i) => !pieces.some((p) => p.id === i.id)))
    return true
  }

  const PAGES: CopperArmoryPage[] = (['home', 'about', 'book', 'whats-on', 'membership', 'groups', 'library', 'contact'] as CopperArmoryPage[]).filter((p) =>
    p === 'book' ? services.length > 0 : p === 'whats-on' ? events.length > 0 : p === 'membership' ? plans.length > 0 : p === 'groups' ? groups.length > 0 : p === 'library' ? library.length > 0 : true)
  const LINKS = PAGES.length > 5 ? PAGES.slice(0, 4).concat(['contact']) : PAGES
  const byLabel = new Map<string, CopperArmoryPage>([...PAGES, 'join'].map((p) => [COPPER_ARMORY_LABEL[p as CopperArmoryPage], p as CopperArmoryPage]))
  const hrefFor = (label: string) => href(byLabel.get(label) ?? 'home')
  const active = page === 'product' || page === 'checkout' ? 'Shop' : COPPER_ARMORY_LABEL[page]

  const subtotal = cart.reduce((s, i) => s + i.priceCents * i.qty, 0)
  const add = (p: CcaProduct, qty: number) => {
    setCart((cc) => {
      const k = cc.findIndex((i) => i.id === p.id)
      return k >= 0 ? cc.map((i, x) => (x === k ? { ...i, qty: i.qty + qty } : i)) : cc.concat({ id: p.id, name: p.name, image: p.images[0] ?? '', category: p.category, priceCents: p.priceCents, qty, href: p.href, payable: p.payable })
    })
    setOpen(true)
  }
  const setQty = (n: number, q: number) => setCart((cc) => cc.map((i, k) => (k === n ? { ...i, qty: Math.max(1, q) } : i)))
  const remove = (n: number) => setCart((cc) => cc.filter((_i, k) => k !== n))

  const cats = ['All'].concat(products.map((p) => p.category).filter((x, i, a) => a.indexOf(x) === i))
  let items = products.filter((p) => cat === 'All' || p.category === cat)
  if (sort !== 'Featured') items = items.slice().sort((a, b) => (sort === 'Price, low to high' ? a.priceCents - b.priceCents : b.priceCents - a.priceCents))
  const product = products.find((p) => p.id === pid) ?? products[0] ?? null
  const features = products.filter((p) => p.images[0] && stockOf(p).status !== 'soldOut').slice(0, 3)
  const productHref = (p: CcaProduct) => `${href('product')}?id=${encodeURIComponent(p.id)}`

  let ti = 0
  const tones = () => (ti++ % 2 ? 'sunken' as const : undefined)
  const head = (t: React.ReactNode, l: React.ReactNode) => <Hero style={slim} texture={A + 'textures/wood-dark.webp'} title={t} lede={l} />
  const letterBlock = () => <Section tone={tones()} label="Newsletter"><NewsletterSignup title="Stay in the Loop" blurb="A short note when something is coming up. Nothing else." onSubmit={letter} style={{ maxWidth: 560 }} /></Section>
  const card = (p: CcaProduct) => {
    const s = stockOf(p)
    const go = () => { window.location.href = productHref(p) }
    return <ProductCard key={p.id} category={p.category} image={p.images[0]} name={p.name} description={p.description} price={money(p.priceCents)} status={s.status} badge={s.badge ?? undefined} badgeSub={s.sub} cta={s.status === 'soldOut' ? 'Get Notified' : 'Claim Yours'} onCta={go} onQuickView={go} onOpen={go} />
  }
  const eventList = (list: CcaEvent[]) => <div style={{ ...cardBox, overflow: 'hidden' }}>{list.map((e, i) => <EventRow key={e.id} day={e.day} date={e.date} time={e.time} title={e.title} place={e.place} style={i ? undefined : { borderTop: 0 }} onCta={() => { window.location.href = e.href }} />)}</div>
  const eventsBlock = events.length ? <Section tone={tones()} label="What is on" title="Pop-Ups & Fittings">{eventList(events)}</Section> : null
  const bookFacts = <div style={{ ...grid(240), marginTop: 'var(--ca-space-6)' }}>{CCA_BOOK_FACTS.map((f) => <div key={f.title}><h3 style={{ ...caps, margin: '0 0 6px', fontSize: 'var(--ca-fs-card-title)', color: 'var(--ca-text-accent)' }}>{f.title}</h3><p style={{ margin: 0 }}>{f.body}</p></div>)}</div>
  const ic = (i: { icon: string }) => A + i.icon + (props.mode === 'day' ? '.svg' : '.webp')

  let screen: React.ReactNode
  if (page === 'home') {
    screen = <div>
      <Hero mediaWidth={600} texture={A + 'textures/wood-dark.webp'} title="Forged for grounding, built for life."
        media={features.length ? <div style={{ display: 'grid', gridTemplateColumns: features.length > 1 ? '1.4fr 1fr' : '1fr', gridTemplateRows: features.length > 2 ? '1fr 1fr' : '1fr', aspectRatio: features.length > 1 ? '1.25 / 1' : '1 / 1.05', gap: 'var(--ca-space-3)' }}>{features.map((f, k) => {
          const s = stockOf(f)
          return <a key={f.id} href={productHref(f)} style={{ position: 'relative', display: 'block', gridRow: k === 0 && features.length > 2 ? 'span 2' : undefined, minWidth: 0, minHeight: 0, borderRadius: 'var(--ca-radius-lg)', overflow: 'hidden', background: 'var(--ca-forge-950)', border: '1px solid var(--ca-copper-600)', boxShadow: 'var(--ca-shadow-lift)', textDecoration: 'none' }}>
            <img src={f.images[0]} alt={f.name} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
            {s.badge && k === 0 ? <StockBadge tone={s.status} sublabel={s.sub} style={{ position: 'absolute', top: 10, right: 10 }}>{s.badge}</StockBadge> : null}
            <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: '0 12px', padding: k === 0 ? '40px 14px 12px' : '26px 10px 8px', background: 'linear-gradient(180deg,transparent,color-mix(in srgb,var(--ca-forge-950) 92%,transparent) 62%)' }}>
              <span style={{ fontWeight: 700, fontSize: k === 0 ? 'clamp(18px,4.6vw,var(--ca-fs-card-title))' : 'clamp(14px,3.6vw,20px)', lineHeight: 1.15, color: 'var(--ca-cream-100)', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflow: 'hidden' }}>{f.name}</span>
              <span style={{ fontWeight: 700, fontSize: k === 0 ? 'clamp(18px,4.6vw,var(--ca-fs-price))' : 'clamp(14px,3.6vw,20px)', color: 'var(--ca-copper-300)' }}>{money(f.priceCents)}</span>
            </span>
          </a>
        })}</div> : <img src={A + 'products/twin-spiral-table.webp'} alt="A hand-coiled twin spiral copper cuff on a wooden table" style={{ display: 'block', width: '100%', aspectRatio: '1 / 1.05', objectFit: 'cover', borderRadius: 'var(--ca-radius-lg)', border: '1px solid var(--ca-copper-600)', boxShadow: 'var(--ca-shadow-lift)' }} />}
        lede={<span><span style={{ display: 'block', ...caps, fontSize: 'var(--ca-fs-small)', letterSpacing: '.14em', color: 'var(--ca-text-accent)', marginBottom: 8 }}>{contact.place}</span>Hand-coiled, 10-gauge bare copper, custom-fitted for physical connection.</span>}>
        <Button href="#armory">Explore the Armory</Button>
        {cta ? <Button variant="quiet" href={cta.href} external={cta.external}>{cta.label}</Button> : null}
        <span style={{ display: 'flex', alignItems: 'center', gap: 24 }}><TextLink href="#how-it-works">How it works</TextLink><TextLink href={join.href}>{join.label}</TextLink></span>
      </Hero>
      <Section id="armory" tone={tones()} label="Shop" title="The Armory">{products.length ? <React.Fragment>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: '16px 32px', marginBottom: 'var(--ca-space-6)', paddingBottom: 16, borderBottom: '1px solid var(--ca-border-subtle)' }}>
          <div role="tablist" aria-label="Categories" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 28px' }}>{cats.map((x) => { const on = x === cat; return <button key={x} role="tab" aria-selected={on} type="button" onClick={() => setCat(x)} onMouseEnter={() => setHover(x)} onMouseLeave={() => setHover(null)} style={{ ...caps, minHeight: 44, padding: 0, fontSize: 'var(--ca-fs-tab)', background: 'none', border: 0, borderBottom: '2px solid ' + (on ? 'var(--ca-copper-400)' : 'transparent'), color: on || hover === x ? 'var(--ca-text-accent)' : 'var(--ca-text-body)', cursor: 'pointer' }}>{x}</button> })}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}><span style={{ fontSize: 'var(--ca-fs-small)', color: 'var(--ca-text-muted)', whiteSpace: 'nowrap' }}>{items.length} shown</span><Select options={['Featured', 'Price, low to high', 'Price, high to low']} value={sort} onChange={setSort} style={{ minWidth: 210 }} /></div>
        </div>
        <div style={grid(270)}>{items.map(card)}</div>
      </React.Fragment> : <EmptyState action={<TextLink href={href('join')}>Join the list</TextLink>}>The next batch is on the anvil. Join the list and you hear first.</EmptyState>}</Section>
      <Section tone={tones()} label="Ring guide" title="The Finger Map" aside={products.length ? <TextLink href="#armory">Shop the Armory</TextLink> : undefined}><div style={{ ...split, alignItems: 'center' }}>
        <img src={A + 'brand/finger-map.webp'} alt="The Finger Map: an open hand with a copper ring on each finger, labelled Index, Middle, Ring, Pinky and Thumb" style={{ width: '100%', maxWidth: 560, aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: 'var(--ca-radius-md)', border: '1px solid var(--ca-border-subtle)', boxShadow: 'var(--ca-shadow-card)' }} />
        <div><p style={{ ...lede, margin: '0 0 var(--ca-space-5)' }}>Activate your potential. Each finger carries its own intent, so choose where your copper sits.</p><StepList variant="list" numbered={false} items={CCA_FINGER_MAP} /></div>
      </div></Section>
      <Section tone={tones()} label="Who it is for"><Statement>For people who wear their metal every day, and want it shaped to their own arm, hand or finger by a smith who stands behind it for life.</Statement></Section>
      <Section id="how-it-works" tone={tones()} label="How it works" title="From Coil to Wrist"><StepList items={CCA_STEPS} /></Section>
      {plans.length ? <Section tone={tones()} label="Memberships" title="Ways to Belong"><div style={grid(260)}>{plans.map((p, i) => <PlanCard key={p.id} name={p.name} price={p.price} per={p.per} blurb={p.blurb} features={p.features} featured={plans.length > 1 && i === 1} cta="Join" onCta={() => { window.location.href = p.href }} />)}</div></Section> : null}
      <Section tone={tones()} label="Questions" title="Living With Copper"><Accordion items={CCA_CARE_FAQ} style={{ maxWidth: 860 }} /></Section>
      <Closer icon={anvil} line="Forged for you. Worn for life." primary="Explore the Armory" primaryHref="#armory" secondary="Message the forge" secondaryHref={href('contact', 'contact')} />
    </div>
  } else if (page === 'product') {
    screen = <div>
      <section data-theme-section="kit-product-panel" data-el-root style={{ padding: '32px var(--ca-page-inset) var(--ca-sp-section)' }}>
        <div data-el="back" style={{ marginBottom: 24 }}><TextLink href={href('home', 'armory')}>Back to the Armory</TextLink></div>
        {product ? <ProductPanel key={product.id} p={product} add={add} contactHref={href('contact', 'contact')} letter={letter} /> : <EmptyState action={<TextLink href={href('join')}>Join the list</TextLink>}>Nothing in the Armory right now. The next batch is on the anvil.</EmptyState>}
      </section>
      {product && products.length > 1 ? <Section tone="sunken" label="More from the shop" aside={<TextLink href={href('home', 'armory')}>See the shop</TextLink>}><div style={grid(270)}>{products.filter((x) => x.id !== product.id).slice(0, 3).map(card)}</div></Section> : null}
    </div>
  } else if (page === 'checkout') {
    // A piece that pays by card hands off to its Frequency page; any other is claimed by message (CcaProduct.payable). A
    // cart saved before payable existed counts as a claim, so it never opens a page that might 404.
    const unpaid = cart.filter((i) => !(i.payable && products.find((p) => p.id === i.id)?.payable))
    screen = cart.length ? <Section id="checkout" tone="sunken" label="Checkout" title="Claim Your Hardware"><div style={{ ...split, gap: '40px 56px' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0, maxWidth: '56ch' }}>
        <h3 style={{ ...caps, margin: 0, fontSize: 'var(--ca-fs-card-title)', color: 'var(--ca-text-heading)' }}>How you pay</h3>
        {unpaid.length
          ? <React.Fragment>
            <p style={lede}>Send your claim to the forge. A smith writes back with your fit, shipping or pickup at a pop-up, and how to pay.</p>
            <ContactForm cta="Send My Claim" success="Claim received. A smith will write back." optIn="Email me restock and pop-up dates" messageHint="Your wrist, bicep or finger measurement in inches, or anything the forge should know." onSubmit={(v) => claim(v, unpaid)} />
          </React.Fragment>
          : <React.Fragment>
            <p style={lede}>Each piece checks out on Frequency, where you choose shipping or pickup at a pop-up and pay by card. Your card never touches this page.</p>
            <p style={{ margin: 0, color: 'var(--ca-text-muted)' }}>For custom sizing, add your wrist, bicep or finger measurement in inches when you check out, or <TextLink href={href('contact', 'contact')} style={{ fontSize: 'inherit' }}>message the forge</TextLink>.</p>
          </React.Fragment>}
      </div>
      <aside style={{ ...cardBox, padding: 'var(--ca-card-pad-lg)', minWidth: 0 }}>
        <h3 style={{ ...caps, margin: 0, fontSize: 'var(--ca-fs-card-title)', color: 'var(--ca-text-heading)' }}>Your Hardware</h3>
        {cart.map((it, i) => <div key={it.id}>
          <CartLineItem image={it.image} name={it.name} meta={it.category} price={money(it.priceCents * it.qty)} qty={it.qty} onQty={(q) => setQty(i, q)} onRemove={() => remove(i)} />
          {unpaid.includes(it) ? null : <Button block size="sm" href={it.href} style={{ margin: '4px 0 12px' }}>Pay for this piece</Button>}
        </div>)}
        <div style={{ padding: '16px 0 0', borderTop: '1px solid var(--ca-border-subtle)' }}><Row strong label="Subtotal" value={money(subtotal)} /><div style={{ fontSize: 'var(--ca-fs-small)', color: 'var(--ca-text-muted)' }}>{unpaid.length ? 'Shipping, if any, comes with the reply.' : 'Shipping, if any, is shown at checkout before you pay.'}</div></div>
      </aside>
    </div></Section> : <Section label="Checkout" title="Nothing Claimed Yet"><Button href={href('home', 'armory')}>Explore the Armory</Button></Section>
  } else if (page === 'whats-on') {
    screen = <div>{head("What's Happening", 'Pop-ups, fitting days and workshops. Save a spot with a name and an email.')}
      <Section tone={tones()} label="Agenda" title="Coming Up">{events.length ? eventList(events) : <EmptyState action={<TextLink href={href('join')}>Join the list</TextLink>}>No dates on the calendar yet. Join the list and you hear first.</EmptyState>}</Section>
      {letterBlock()}
    </div>
  } else if (page === 'membership') {
    screen = <div>{head('Membership', 'Ways to belong, side by side with their prices.')}
      <Section tone={tones()} label="Plans" title="Ways to Belong"><div style={grid(260)}>{plans.map((p, i) => <PlanCard key={p.id} name={p.name} price={p.price} per={p.per} blurb={p.blurb} features={p.features} featured={plans.length > 1 && i === 1} cta="Join" onCta={() => { window.location.href = p.href }} />)}</div></Section>
      <Closer icon={anvil} line="Pick the plan that fits." primary="Message the Forge" primaryHref={href('contact', 'contact')} />
    </div>
  } else if (page === 'groups') {
    screen = <div>{head('Groups', 'Every group we run, and where each one meets.')}
      <Section tone={tones()} label="Find your people" title="A Group Near You"><div style={grid(260)}>{groups.map((g) => <ChapterCard key={g.id} name={g.name} place={g.place} body={g.body} image={g.image ?? undefined} cta="See the group" onOpen={() => { window.location.href = g.href }} />)}</div></Section>
      {letterBlock()}
    </div>
  } else if (page === 'library') {
    screen = <div>{head('Library', 'Guides, posts and recordings.')}
      <Section tone={tones()} label="Read" title="Guides & Practices"><div style={grid(320)}>{library.map((l) => <LibraryCard key={l.id} title={l.title} kind={l.kind} meta={l.meta} image={l.image ?? undefined} onOpen={() => { window.location.href = l.href }} />)}</div></Section>
      {letterBlock()}
    </div>
  } else if (page === 'join') {
    screen = <div><Hero texture={A + 'textures/wood-dark.webp'} title="Get the restock call." lede="Small batches drop on Fridays. The list hears first." />{letterBlock()}</div>
  } else if (page === 'about') {
    screen = <div>
      <Hero embers texture={A + 'textures/wood-dark.webp'} sparks={A + 'textures/sparks.webp'} title={<span>Our Ethos<br />The Forge &amp; The Guarantee</span>} lede={`Hand-coiled, hand-hammered bare copper, made to order in ${contact.place}.`} />
      <Section tone={tones()} label="The story"><StorySplit paragraphs={['Every piece we forge is an agreement. We do not mass-produce.', `We hammer, coil, and finish each item by hand in ${contact.place}, to act as a lifelong conduit for your life force.`, 'If you choose to wear our hardware, we commit to keeping you conductive for life.']} image={A + 'products/hand-spiral-worn.webp'} imagePosition="center 40%" alt="A twin spiral hand piece, worn" /></Section>
      <Section tone={tones()} label="In our words"><Statement size="lg" by="The smiths, Conscious Copper Armory">If it breaks, we fix it. Period.</Statement></Section>
      <Section tone={tones()} label="What you can count on" title="The Guarantee"><div style={grid(280)}>{CCA_ETHOS.map((i) => <FeatureCard key={i.title} icon={ic(i)} title={i.title}>{i.body}</FeatureCard>)}</div></Section>
      <Section tone={tones()} label="Copper education" title={<span>The Science &amp; The Sages</span>}>
        <p style={{ ...lede, margin: '0 0 var(--ca-space-6)', maxWidth: '60ch' }}>Copper is not just a metal. It is a biological essential, revered for millennia and backed by modern science. As a natural conductor, it supports the flow of vitality and physical balance.</p>
        <div style={grid(280)}>{CCA_EDU.map((i) => <FeatureCard key={i.title} icon={ic(i)} title={i.title}>{i.body}</FeatureCard>)}</div>
      </Section>
      {products.length ? <Section tone={tones()} label="The Armory"><StatRow items={[{ value: String(products.length), label: products.length === 1 ? 'Piece in the Armory now' : 'Pieces in the Armory now' }, { value: 'Lifetime', label: 'Exchange, polish and repair' }]} /></Section> : null}
      <Section tone={tones()} label="Gallery" title="A Look at the Work"><PhotoGrid variant="mosaic" items={CCA_GALLERY.map((g) => ({ ...g, image: A + g.image }))} /></Section>
      <Closer icon={anvil} line="Wear it for life." primary="Explore the Armory" primaryHref={href('home', 'armory')} secondary="Message the forge" secondaryHref={href('contact', 'contact')} />
    </div>
  } else if (page === 'book') {
    screen = <div>
      <Hero style={slim} texture={A + 'textures/wood-dark.webp'} title="Book a Time" lede="Pick a way in, pick a time. A name and an email is all we need." />
      <Section tone={tones()} label="Ways in" title="Every Way In">{services.length ? <div style={grid(280)}>{services.map((s) => <OfferCard key={s.id} name={s.name} line={s.line} price={s.price} length={s.length} cta="Book This" onCta={() => { if (bookHref) window.location.href = bookHref }} />)}</div> : <EmptyState action={<TextLink href={href('contact', 'contact')}>Message the forge</TextLink>}>Booking opens soon. Message us and we set a time.</EmptyState>}{bookFacts}</Section>
      {eventsBlock}
      <Closer icon={anvil} line="Cannot make a pop-up?" primary="Message the Forge" primaryHref={href('contact', 'contact')} secondary="Explore the Armory" secondaryHref={href('home', 'armory')} />
    </div>
  } else {
    screen = <div>
      <Hero style={slim} texture={A + 'textures/wood-dark.webp'} title="Contact" lede="Send a measurement, describe the piece you have in mind, or ask where we are popping up next." />
      <Section id="contact" tone={tones()} label="Contact" title="Message the Forge"><div style={split}><ContactForm optIn="Email me restock and pop-up dates" success="Message received. A smith will write back." messageHint="For custom sizing, include a measurement in inches." onSubmit={message} /><NewsletterSignup title="Stay in the Loop" blurb="Small batches drop on Fridays. The list hears first." onSubmit={letter} /></div></Section>
      {services.length ? null : eventsBlock}
      <Section tone={tones()} label="Where to find us" title="Find the Forge"><LocationPanel address={contact.place} items={[{ label: 'Hours', value: contact.hours ?? undefined }, { label: 'Phone', value: contact.phone ?? undefined }, { label: 'Email', value: contact.email ?? undefined }]} areas="We fit in person at pop-ups." /></Section>
      <Section tone={tones()} label="Questions" title="Living With Copper"><Accordion items={CCA_CARE_FAQ} style={{ maxWidth: 860 }} /></Section>
    </div>
  }

  const logo = A + 'brand/logo-mark.webp'
  return <div data-house-theme="copper-armory" data-ca-mode={props.mode} data-ca-corners={props.corners} data-ca-spacing={props.spacing} data-screen-label={COPPER_ARMORY_LABEL[page]}>
    <SiteHeader collapseAt={920} logo={logo} links={LINKS.map((p) => COPPER_ARMORY_LABEL[p])} active={active} hrefFor={hrefFor} homeHref={href('home')} cta={cta?.label} ctaHref={cta?.href} variant={props.header} cartCount={cart.reduce((s, i) => s + i.qty, 0)} onCart={() => setOpen(true)} />
    <main style={{ flex: 1 }}><KitPage page={page}>{screen}</KitPage></main>
    <SiteFooter logo={logo} variant={props.footer} tagline={`Hand-coiled, hand-hammered bare copper. Made to order in small batches in ${contact.place}.`} columns={[{ title: 'The Armory', links: PAGES.map((p) => COPPER_ARMORY_LABEL[p]).concat([COPPER_ARMORY_LABEL.join]) }]} hrefFor={hrefFor} note="Lifetime exchange, polish and repair on every piece.">
      <NewsletterSignup blurb="Small batches drop on Fridays. The list hears first." onSubmit={letter} />
    </SiteFooter>
    <CartDrawer open={open} onClose={() => setOpen(false)} items={cart.map((i) => ({ image: i.image, name: i.name, meta: i.category, price: money(i.priceCents * i.qty), qty: i.qty }))} subtotal={money(subtotal)} onQty={setQty} onRemove={remove} onCheckout={() => { window.location.href = href('checkout') }} />
  </div>
}

function ProductPanel({ p, add, contactHref, letter }: { p: CcaProduct; add: (p: CcaProduct, qty: number) => void; contactHref: string; letter: (email: string, company: string) => Promise<SubmitResult> }) {
  const s = stockOf(p)
  const sold = s.status === 'soldOut'
  const [qty, setQty] = React.useState(1)
  const max = p.stock ?? Infinity
  const line: React.CSSProperties = { display: 'flex', gap: 12, padding: '14px 0', borderTop: '1px solid var(--ca-border-subtle)', fontSize: 'var(--ca-fs-small)', lineHeight: 'var(--ca-lh-body)' }
  const key: React.CSSProperties = { ...caps, flex: '0 0 96px', fontSize: 'var(--ca-fs-micro)', paddingTop: 2, color: 'var(--ca-text-accent)' }
  const panel = sold
    ? <React.Fragment><div style={{ color: 'var(--ca-text-muted)' }}>This one is sold out.</div><NewsletterSignup title="Back Soon" blurb="Leave your email and we tell you the moment the next batch leaves the forge." cta="Get Notified" success="Done. You hear first." onSubmit={letter} /></React.Fragment>
    : <React.Fragment>
      <div><div style={{ ...caps, fontSize: 'var(--ca-fs-label)', color: 'var(--ca-cream-300)', marginBottom: 6 }}>Quantity</div><div style={{ display: 'inline-flex', alignItems: 'center', background: 'var(--ca-surface-inset)', border: '1px solid var(--ca-border-input)', borderRadius: 'var(--ca-radius-sm)', boxShadow: 'var(--ca-shadow-inset)' }}><button type="button" aria-label="One fewer" onClick={() => setQty(Math.max(1, qty - 1))} style={stepBtn}>−</button><span aria-live="polite" style={{ minWidth: 28, textAlign: 'center', fontWeight: 700, color: 'var(--ca-text-heading)' }}>{qty}</span><button type="button" aria-label="One more" disabled={qty >= max} onClick={() => setQty(Math.min(max, qty + 1))} style={stepBtn}>+</button></div></div>
      <Button block sublabel="(DM for custom sizing)" onClick={() => add(p, qty)}>Claim Yours</Button>
    </React.Fragment>
  return <div data-el="panel" style={{ ...cardBox, padding: 'var(--ca-card-pad-lg)' }}><div style={split}>
    <ProductGallery alt={p.name} dimmed={sold} images={p.images.length ? p.images : [A + 'brand/logo-mark.webp']}>{s.badge ? <StockBadge tone={s.status} sublabel={s.sub}>{s.badge}</StockBadge> : null}</ProductGallery>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
      <div>
        <div style={{ ...caps, fontSize: 'var(--ca-fs-label)', letterSpacing: '.14em', color: 'var(--ca-text-accent)', marginBottom: 8 }}>{p.category}</div>
        <h1 style={{ margin: 0, fontFamily: 'var(--ca-font-body)', fontWeight: 700, fontSize: 'clamp(30px,4vw,var(--ca-fs-h2))', lineHeight: 'var(--ca-lh-tight)', color: 'var(--ca-text-heading)', textWrap: 'balance' }}>{p.name}</h1>
        <div style={{ marginTop: 10, fontWeight: 700, fontSize: 'var(--ca-fs-h3)', color: 'var(--ca-text-heading)' }}>{money(p.priceCents)}</div>
      </div>
      {p.description ? <p style={{ margin: 0, textWrap: 'pretty' }}>{p.description}</p> : null}
      {panel}
      <div>
        <div style={line}><span style={key}>Delivery</span><span>{SHIP_LINE}</span></div>
        {sold ? null : <div style={line}><span style={key}>You pay</span><span>{money(p.priceCents * qty)} plus shipping, {p.payable ? 'shown at checkout before you pay' : 'sent with the reply to your claim'}.</span></div>}
        <div style={{ ...line, alignItems: 'center', borderBottom: '1px solid var(--ca-border-subtle)' }}><span style={{ flex: '0 0 96px' }}><img src={A + 'brand/logo-mark.webp'} alt="" style={{ height: 40, display: 'block' }} /></span><span>Made and sold by Conscious Copper Armory. Lifetime exchange, polish and repair. <TextLink href={contactHref} style={{ fontSize: 'inherit' }}>Message the forge</TextLink></span></div>
      </div>
      <Accordion items={CCA_PRODUCT_DETAILS} defaultOpen={-1} />
    </div>
  </div></div>
}
