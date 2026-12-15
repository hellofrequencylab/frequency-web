// LIVE-3882. Pins the consequence: a Space website draws the Space's own products as cards (the Shop role's products and the
// Booking role's packages) and sells each one on the site, at /shop/<product id>, with an email and the on-page card form,
// never sent to Frequency. Facts that make it true: the role blocks read the Space's active products off the live bag and
// link each to its site page, the bag lists them whatever the Shop and Market switches say, the site host and link mapper
// keep /shop/<id> on the site, a hosted route draws the product page, and the checkout returns to the site's own page.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const roles = read('components/page-editor/blocks/roles.tsx')
const live = read('lib/sites/new-world-live.ts')
const load = read('lib/sites/new-world-live-load.ts')
const actions = read('lib/sites/site-shop-actions.ts')
const checks = [
  [/function liveShop[\s\S]*href: r\.path/.test(roles) && /shopLiveAsked\(p\) \? liveShop\(metadata\)/.test(roles), 'the Shop block does not draw the Space\'s products'],
  [/function livePackages[\s\S]*priceLabel: 'Package'/.test(roles) && /data-kind="package"/.test(roles), 'the Booking block does not draw packages as cards'],
  [/products: siteShopRowsFrom\(input\.products/.test(live) && !/switches\.shop \? listPublicSpaceCatalog/.test(load), 'the website\'s products still hide behind the Shop switch'],
  [/segments\[0\] === SITE_SHOP_SEGMENT/.test(read('lib/sites/host.ts')), 'the site host does not serve /shop/<product id>'],
  [read('lib/sites/house-theme.ts').includes('\\/shop\\/([0-9a-f]{8}-'), 'siteLocalHref sends /shop/<product id> off the site'],
  [/productId=\{item\.item\}/.test(read('app/hosted/[host]/[page]/page.tsx')), 'no hosted route draws a site product page'],
  [/SiteProductForm/.test(read('components/sites/site-product.tsx')) && /CheckoutPanel/.test(read('components/sites/site-product-form.tsx')), 'the product page has no on-page checkout'],
  [/ownerSpaceId !== space\.id/.test(actions) && /returnTo: \{ successUrl: `\$\{page\}\?bought=1/.test(actions), 'the site checkout does not bind the product to the Space or return to the site'],
  [/checkoutReturnFields\(ui, input\.returnTo \?\?/.test(read('lib/commerce/checkout.ts')), 'the commerce checkout takes no site return'],
  [/\.hs-product-card/.test(read('components/sites/shear-css.ts')), 'Shear does not dress the product page'],
]
const fails = checks.filter(([ok]) => !ok).map(([, why]) => why)
if (fails.length) {
  console.error(`LIVE-3882 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3882 ok: a Space website draws its products as cards and sells them on its own pages')
