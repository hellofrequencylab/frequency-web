import { notFound } from 'next/navigation'
import { getProduct } from '@/lib/commerce/products'
import { listActiveVariants } from '@/lib/commerce/variants'
import { DELIVERY_PROMISE, readDelivery } from '@/lib/commerce/delivery'
import { effectiveVariantPriceCents, effectiveVariantStock, formatPriceCents } from '@/lib/commerce/types'
import { safeImageSrc } from '@/lib/safe-image-src'
import { safeImageUrl } from '@/lib/entity-blocks/block-content'
import { RoleContactForm } from '@/components/page-editor/blocks/role-forms'
import { ROLE_CSS_CHUNKS } from '@/components/sites/role-blocks-css'
import { coreTokensCss } from '@/lib/theme/block-contract-tokens'
import { siteProductFacts, siteProductPhoto } from '@/lib/sites/site-shop'
import { SITE_CONTAINER } from '@/components/sites/site-chrome'
import { SiteProductForm } from '@/components/sites/site-product-form'

// A PRODUCT ON THE WEBSITE ITSELF (LIVE-3882). `/shop/<product id>` on a Space website draws the product as the design
// system's ProductCard (its photo or a monogram, the tag, the name, the maker, the price, and for a package what it
// holds) beside the buy form, inside the site's chrome. The visitor picks an option when there are some (a gift card's
// amounts), gives an email and pays in the on-page form; nothing sends them to Frequency (owner 2026-12-15).
//
// WHAT IS A PAGE OF THE SITE: an ACTIVE product THIS Space owns, of a kind a visitor can pay for with an email alone.
// The Market listing switch and the Space's Shop tab are not consulted (lib/sites/site-shop.ts): an owner may keep a
// product unlisted on Frequency and still sell it here. Anything else is not a page of the site.

const SITE_KINDS: ReadonlySet<string> = new Set(['physical', 'digital'])

/** The product, when this site may sell it; otherwise null. */
export async function readSiteProduct(spaceId: string, productId: string) {
  const product = await getProduct(productId)
  if (!product || product.ownerKind !== 'space' || product.ownerSpaceId !== spaceId) return null
  if (product.status !== 'active' || !SITE_KINDS.has(product.productKind)) return null
  return product
}

export async function SiteProduct({ spaceId, spaceSlug, productId, brandName, shopHref, workshopInquiry = false }: { workshopInquiry?: boolean; spaceId: string; spaceSlug: string; productId: string; brandName: string; shopHref: string | null }) {
  const product = await readSiteProduct(spaceId, productId)
  if (!product) notFound()
  const variants = (await listActiveVariants(product.id)).filter((v) => {
    const left = effectiveVariantStock(v)
    return left === null || left > 0
  })
  const facts = siteProductFacts(product, variants)
  const delivery = readDelivery(product.productKind, product.metadata)
  const photo = safeImageSrc(safeImageUrl(product.images[0]) || null)
  const { alt, focus } = siteProductPhoto(product)
  const options = variants.map((v) => {
    const cents = effectiveVariantPriceCents(product, v)
    return { id: v.id, name: v.name, price: cents > 0 ? formatPriceCents(cents, product.currency) : 'Free' }
  })
  const soldOut = product.stock !== null && product.stock <= 0 && variants.length === 0
  const inquiry = workshopInquiry && !soldOut
  const paragraphs = (facts.kind === 'package' ? facts.body : product.description ?? '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)

  const backToShop = shopHref && (
    <a href={shopHref} className="block text-meta font-medium underline underline-offset-4">
      See everything in the shop
    </a>
  )
  const panelClass = 'hs-event-join space-y-4 rounded-card border border-border bg-surface p-6'

  return (
    <div className={`${SITE_CONTAINER} pb-16 pt-28 sm:pb-24`}>
      <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <article className="hs-product-card overflow-hidden rounded-card border border-border bg-surface" data-site-product={product.id} data-kind={facts.kind}>
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- owner photo on an arbitrary host
            <img src={photo} alt={alt} style={focus ? { objectPosition: focus } : undefined} className="hs-product-photo aspect-[4/3] w-full object-cover" />
          ) : (
            <div className="hs-product-mark flex aspect-[4/3] w-full items-center justify-center bg-primary-bg" aria-hidden="true">
              <span className="font-display text-7xl font-light leading-none text-primary-strong">{facts.mark}</span>
            </div>
          )}
          <div className="p-8">
            {facts.tag && <p className="hs-eyebrow">{facts.tag}</p>}
            <h1 className="hs-h2 mt-3">{product.title}</h1>
            <p className="hs-product-maker mt-2 text-meta text-muted">{brandName}</p>
            <p className="hs-product-price mt-6 flex flex-wrap items-baseline gap-3">
              <span className="font-display text-5xl font-light leading-none">{facts.price}</span>
              {facts.badge && <span className="hs-product-saving rounded-pill bg-primary-bg px-3 py-1 text-meta font-medium text-primary-strong">{facts.badge}</span>}
              {facts.duration && <span className="text-body text-muted">{facts.duration}</span>}
            </p>
            {paragraphs.length > 0 && (
              <div className="mt-6 max-w-prose space-y-4 text-body">
                {paragraphs.map((p, i) => (
                  <p key={i} className="whitespace-pre-line">{p}</p>
                ))}
              </div>
            )}
            {facts.includes.length > 0 && (
              <ul className="hs-product-includes mt-8 space-y-3 border-t border-border pt-6 text-body">
                {facts.includes.map((line, i) => (
                  <li key={i} className="flex gap-3">
                    <span aria-hidden="true" className="text-primary-strong">&#10003;</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            )}
            {!inquiry && delivery && <p className="mt-8 text-meta text-muted">{DELIVERY_PROMISE[delivery.mode]}</p>}
          </div>
        </article>
        {inquiry ? (
          <aside data-workshop-inquiry="" className={panelClass} aria-label={`Ask about ${product.title}`}>
            <h2 className="hs-h4">Ask about the {product.title}</h2>
            <div data-role="contact" data-space-top="none" data-space-bottom="none">
              <style>{coreTokensCss('aiden-tyack') + ROLE_CSS_CHUNKS.base + ROLE_CSS_CHUNKS.contact}</style>
              <p className="mb-6 text-body-sm">Tell Aiden what size you need or ask a question. He’ll confirm the details with you before you pay.</p>
              <RoleContactForm key={product.id} slug={spaceSlug} subject={product.title} buttonLabel="Send inquiry" />
            </div>
            {backToShop}
          </aside>
        ) : (
          <aside data-site-checkout="" className={panelClass} aria-label={`Buy ${product.title}`}>
            <h2 className="hs-h4">{facts.kind === 'gift_card' ? 'Choose an amount' : `Buy from ${brandName}`}</h2>
            {soldOut ? (
              <p className="text-body-sm text-muted">This one is sold out for now.</p>
            ) : (
              <SiteProductForm
                spaceSlug={spaceSlug}
                productId={product.id}
                price={facts.price}
                options={options}
                optionsLabel={facts.kind === 'gift_card' ? 'Amount' : 'Option'}
              />
            )}
            {backToShop}
          </aside>
        )}
      </div>
    </div>
  )
}
