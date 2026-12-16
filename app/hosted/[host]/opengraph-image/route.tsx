import { resolveHostedSpace } from '@/lib/sites/hosted'
import { getSiteSpace } from '@/lib/sites/site-cache'
import { publishedWebsiteSnapshot, resolveWebsiteBrand } from '@/lib/sites/editor/state'
import { siteTheme } from '@/lib/theme/site-style'
import { normalizeHost } from '@/lib/sites/host'
import { readSiteHero, readWebsitePublished } from '@/lib/spaces/website'
import { mensworkSeason } from '@/lib/theme/menswork'
import { fetchRemoteImage } from '@/lib/og/remote-image'
import { cardResponse } from '@/lib/og/deliver'
import { loadMensworkFonts } from '@/lib/og/load-menswork-fonts'
import { MENSWORK_CARD_SIZE, MensworkSiteCard } from '@/lib/og/menswork-site-card'
import { WEBSITE_CARD_SIZE, WebsiteCard } from '@/lib/og/website-card'
import { loadStageFonts } from '@/lib/og/load-stage-fonts'
import { SHEAR_CARD_SIZE, ShearSiteCard, shearHomeHero } from '@/lib/og/shear-site-card'
import { loadShearCardAssets } from '@/lib/og/load-shear-card-assets'
import { BOUTIQUE_CARD_SIZE, BoutiqueSiteCard } from '@/lib/og/boutique-site-card'
import { loadBoutiqueCardAssets } from '@/lib/og/load-boutique-card-assets'

// THE WEBSITE'S SHARE CARD (LIVE-870). `/opengraph-image` on a Menswork website's own host, rewritten here
// by the proxy (lib/sites/host.ts, one-segment paths), and named in every page's og:image by siteMetadata
// (components/sites/site-page.tsx). A plain route, not a metadata file, so the rasteriser stays in this one
// function; the folder name keeps it on `check:og-trace`'s list of card routes, which must carry sharp.
// A published website on the Menswork theme draws its own card; every other published website draws the
// neutral website card (lib/og/website-card.tsx, SCAN-1614), its own brand with no Frequency mark. An
// unpublished, private or unknown host 404s.
export const runtime = 'nodejs'
export const revalidate = 3600

export async function GET(_req: Request, { params }: { params: Promise<{ host: string }> }) {
  const { host: hostParam } = await params
  const host = normalizeHost(decodeURIComponent(hostParam))
  // SCAN-817: a custom domain resolves through getSpaceByDomain, which checks status but not visibility and
  // carries no `site:<slug>` tag. Re-read through getSiteSpace, the visibility-checked, tagged read the
  // pages use, so a Private Space gets no card and an unpublish expires this one with the site.
  const hosted = await resolveHostedSpace(host)
  const space = hosted ? await getSiteSpace(hosted.slug) : null
  const website = space ? publishedWebsiteSnapshot(space.preferences) : null
  const menswork = website ? website.theme === 'Menswork' : !!space && siteTheme(space.preferences) === 'bold'
  if (!space || !readWebsitePublished(space.preferences)) {
    return new Response('Not found', { status: 404 })
  }
  const brand = resolveWebsiteBrand(website, { logo: space.brandLogoUrl, accent: space.brandAccent })
  const brandName = website?.chrome?.name ?? (space.brandName?.trim() || space.name)
  const headline = readSiteHero(space.preferences).heading ?? space.tagline?.trim() ?? null
  const domain = host.replace(/^www\./, '')
  // The Shear theme draws its own card (LIVE-3876): the site's opening words beside the arched portrait, in its own faces.
  if (website?.theme === 'Shear') {
    const assets = await loadShearCardAssets()
    const hero = shearHomeHero(website)
    return cardResponse(
      <ShearSiteCard headline={hero.headline} eyebrow={hero.eyebrow} domain={domain} mark={assets.mark} portrait={assets.portrait} />,
      {
        ...SHEAR_CARD_SIZE,
        fonts: [
          { name: 'Playfair', data: assets.display, weight: 300, style: 'normal' },
          { name: 'Playfair', data: assets.italic, weight: 300, style: 'italic' },
          { name: 'Mona Sans', data: assets.label, weight: 500, style: 'normal' },
        ],
      },
    )
  }
  // Boutique, Shear's public twin (LIVE-4281): the same card with the site's name as the wordmark.
  if (website?.theme === 'Boutique') {
    const assets = await loadBoutiqueCardAssets()
    const hero = shearHomeHero(website)
    return cardResponse(
      <BoutiqueSiteCard headline={hero.headline} eyebrow={hero.eyebrow} domain={domain} name={brandName} portrait={assets.portrait} />,
      {
        ...BOUTIQUE_CARD_SIZE,
        fonts: [
          { name: 'Playfair', data: assets.display, weight: 300, style: 'normal' },
          { name: 'Playfair', data: assets.italic, weight: 300, style: 'italic' },
          { name: 'Mona Sans', data: assets.label, weight: 500, style: 'normal' },
        ],
      },
    )
  }
  if (!menswork) {
    const [logo, cover, fonts] = await Promise.all([
      brand.logo ? fetchRemoteImage(brand.logo) : Promise.resolve(null),
      space.coverImageUrl ? fetchRemoteImage(space.coverImageUrl) : Promise.resolve(null),
      loadStageFonts(),
    ])
    return cardResponse(
      <WebsiteCard brandName={brandName} headline={headline} domain={domain} accent={brand.accent ?? null} logo={logo} cover={cover} />,
      { ...WEBSITE_CARD_SIZE, fonts },
    )
  }
  const [logo, cover, fonts] = await Promise.all([
    brand.logo ? fetchRemoteImage(brand.logo) : Promise.resolve(null),
    space.coverImageUrl ? fetchRemoteImage(space.coverImageUrl) : Promise.resolve(null),
    loadMensworkFonts(),
  ])
  return cardResponse(
    <MensworkSiteCard
      brandName={brandName}
      headline={headline}
      domain={domain}
      season={mensworkSeason(new Date())}
      logo={logo}
      cover={cover}
    />,
    {
      ...MENSWORK_CARD_SIZE,
      fonts: [
        { name: 'Sofia', data: fonts.display, weight: 800, style: 'normal' },
        { name: 'Barlow', data: fonts.body, weight: 500, style: 'normal' },
      ],
    },
  )
}
