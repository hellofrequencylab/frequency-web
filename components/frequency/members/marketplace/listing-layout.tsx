import Link from 'next/link'
import type { ReactNode } from 'react'
import '@/app/themes/active/members-market'
import { FqIcon, type FqIconName } from '@/components/frequency/icon'
import { FqGallery } from './listing-gallery'

// THE MARKETPLACE LISTING PAGE (design_handoff_marketplace_redesign §4): "Back to <Area>", then a
// three-area grid. Desktop: the gallery and the content on the left, the sticky buy panel on the
// right (columns minmax(0,1fr) 430px). Below 1040px: one column, gallery, panel, content. Phone adds
// the sticky bottom bar. One template for every listing kind; each page passes its own panel body.

export function FqListingPage({
  back,
  images,
  soldOut,
  title,
  panel,
  children,
  bar,
}: {
  back: { href: string; label: string }
  images: string[]
  soldOut?: boolean
  title: string
  panel: ReactNode
  children: ReactNode
  /** The phone's sticky bottom bar (FqBuyBar), when the listing has one. */
  bar?: ReactNode
}) {
  return (
    <div className="fqm-market">
      <article className="mk-listing">
        <Link className="mk-back" href={back.href}>
          <FqIcon name="arrow" />
          Back to {back.label}
        </Link>
        <div className="mk-lgrid">
          <div className="mk-lgallery">
            <FqGallery images={images} title={title} soldOut={soldOut} />
          </div>
          <aside className="mk-lpanel" id="buy" aria-label="Buy">
            {panel}
          </aside>
          <div className="mk-lcontent">{children}</div>
        </div>
      </article>
      {bar}
    </div>
  )
}

/** The top of the buy panel: kicker, title, rating, price with its note. */
export function FqPanelHead({
  kicker,
  title,
  rating,
  price,
  priceNote,
  extra,
}: {
  kicker: string
  title: string
  rating?: { average: number; count: number } | null
  price: string
  priceNote?: string | null
  extra?: ReactNode
}) {
  return (
    <>
      <div className="mk-ph">
        <span className="mk-k">{kicker}</span>
        <h1 className="mk-ltitle">{title}</h1>
        {rating && rating.count > 0 && (
          <span className="mk-rating">
            ★ {rating.average.toFixed(1)} · {rating.count} {rating.count === 1 ? 'review' : 'reviews'}
          </span>
        )}
        {extra}
      </div>
      <div className="mk-lprice">
        <span>{price}</span>
        {priceNote && <small>{priceNote}</small>}
      </div>
    </>
  )
}

export function FqTrustLines({ lines }: { lines: { icon: FqIconName; text: string }[] }) {
  if (lines.length === 0) return null
  return (
    <ul className="mk-trust">
      {lines.map((l) => (
        <li key={l.text}>
          <FqIcon name={l.icon} />
          {l.text}
        </li>
      ))}
    </ul>
  )
}

export function FqSellerRow({
  name,
  avatar,
  tag,
  meta,
  action,
}: {
  name: string
  avatar: string | null
  tag?: string | null
  meta?: string | null
  action?: { href: string; label: string } | null
}) {
  return (
    <div className="mk-sellerrow">
      <span className="mk-av lg" style={avatar ? { backgroundImage: `url('${avatar}')` } : undefined} aria-hidden>
        {avatar ? null : name.trim().charAt(0).toUpperCase()}
      </span>
      <div>
        <span className="mk-sname">
          {name}
          {tag && <span className="mk-pill">{tag}</span>}
        </span>
        {meta && <span className="mk-smeta">{meta}</span>}
      </div>
      {action && (
        <Link className="btn sm quiet" href={action.href}>
          {action.label}
        </Link>
      )}
    </div>
  )
}

export function FqListingSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mk-lsec">
      <h2 className="mk-lsec-t">{title}</h2>
      {children}
    </section>
  )
}

export function FqInfoCards({ cards }: { cards: { icon: FqIconName; title: string; body: string }[] }) {
  return (
    <div className="mk-infos">
      {cards.map((c) => (
        <div key={c.title} className="mk-glass mk-info">
          <FqIcon name={c.icon} />
          <strong>{c.title}</strong>
          <p>{c.body}</p>
        </div>
      ))}
    </div>
  )
}

export function FqDetails({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <dl className="mk-details">
      {rows.map((r) => (
        <div key={r.label}>
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** A quiet sand note in the panel ("No checkout on this listing...", "This one is sold out."). */
export function FqPanelNote({ children }: { children: ReactNode }) {
  return <div className="mk-pnote">{children}</div>
}

/** "Where your money goes" (design §4): a disclosure between two hairlines, collapsed by default.
 *  Display only: the real classification stays at checkout (order-source.ts), so the copy here is
 *  the generic case unless the seller is Frequency. The rate and cap arrive from the operator's
 *  pricing_settings.take_rate (lib/billing/fees.ts), never typed into copy. */
export function FqMoneyNote({
  price,
  seller,
  store,
  feeBps,
  capCents,
}: {
  price: string
  seller: string
  /** Frequency is the seller (the Store): no marketplace fee at all. */
  store?: boolean
  /** The finder's fee this seller pays on a sale Frequency introduced, in basis points. */
  feeBps: number
  capCents: number
}) {
  const pct = `${Math.round(feeBps) / 100}%`
  const cap = capCents > 0 ? `, capped at $${Number.isInteger(capCents / 100) ? capCents / 100 : (capCents / 100).toFixed(2)}` : ''
  const summary = store
    ? 'Sold by Frequency. No marketplace fee.'
    : feeBps > 0
      ? 'Straight to the seller. Your price never changes.'
      : 'Straight to the seller. Frequency takes 0%.'
  const rows: [string, string][] = store
    ? [
        ['You pay', price],
        ['Marketplace fee', 'None'],
      ]
    : [
        ['You pay', price],
        ['Paid to', seller],
        ['Frequency fee on this sale', feeBps > 0 ? 'Seller pays, once' : '0%'],
      ]
  const sentence = store
    ? 'Frequency is the seller here, so there is no marketplace fee.'
    : feeBps > 0
      ? `If Frequency introduced you to this seller, they pay a one-time finder's fee of ${pct}${cap}. From your second order on, it is 0%. Your price is the same either way.`
      : `${seller} pays Frequency nothing on this sale. Your price is the same either way.`
  return (
    <details className="mk-money">
      <summary>
        <span>
          <strong>Where your money goes</strong>
          <small>{summary}</small>
        </span>
        <FqIcon name="chevron" />
      </summary>
      <dl className="mk-details">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p>{sentence}</p>
    </details>
  )
}

/** "More from <Seller>" (design §4): up to three .fe rows. */
export function FqMoreRows({
  items,
}: {
  items: { href: string; title: string; kicker: string; price: string; image: string | null }[]
}) {
  return (
    <div className="mk-more">
      {items.slice(0, 3).map((i) => (
        <Link key={i.href} className="fe fe-row" href={i.href}>
          <div className="fe-media">
            {i.image ? (
              // eslint-disable-next-line @next/next/no-img-element -- a stored upload at its own size (PERF-012)
              <img src={i.image} alt="" loading="lazy" decoding="async" />
            ) : (
              <span className="mk-initial" aria-hidden>
                {i.title.trim().charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <div className="fe-body">
            <span className="fe-k">{i.kicker}</span>
            <h3 className="fe-t">{i.title}</h3>
            <span className="fe-price">{i.price}</span>
          </div>
        </Link>
      ))}
    </div>
  )
}
