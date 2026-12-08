import type { ReactNode } from 'react'
import { TravelFooterView, travelBlocks } from '@/components/page-editor/blocks/travel'
import { appOrigin } from '@/lib/sites/host'
import type { SiteFooter } from '@/lib/sites/site-footer'
import { travelMenu, type TravelChromeState } from '@/lib/sites/travel-chrome'
import type { SiteLook } from '@/lib/theme/site-style'
import { SiteSkinStyle } from './site-skin-style'
import { TravelHeaderBar } from './travel-forms'

// THE TRAVEL SITE CHROME (LIVE-3234; design export ui_kits/site/blocks.js TV.page). A published Travel site is the export's page:
// the root that the kit sheet reads ([data-house-theme="travel"], Night as data-time="night"), the
// Travel header, the page, and the Travel footer, in that order and as direct children of the export's `tv tv-page` element
// inside the themed root, because the kit sheet's rules for the header over a photo and the footer's top edge are written for
// exactly that tree ([data-house-theme="travel"] .tv-page>.tv-header--over). The header and footer are the block family's
// own (TravelHeaderBar, TravelFooterView), fed from the site's menu, so they cannot drift from the blocks the editor shows. The
// phone book bar is a block of the Trip page, not chrome: it rides in the page.

const str = (v: unknown) => (typeof v === 'string' ? v : '')

export function TravelSiteChrome({ brandName, homeHref, links, cta, night, state, tagline, footer, spaceSlug, look, themeStylesheet, skinCss, children }: {
  brandName: string
  homeHref: string
  links: readonly { href: string; label: string; current?: boolean }[]
  cta: { label: string; href: string } | null
  night: boolean
  state: TravelChromeState
  tagline: string | null
  footer: SiteFooter | null
  spaceSlug: string | null
  look: Partial<Pick<SiteLook, 'corners' | 'spacing' | 'header'>>
  themeStylesheet?: string
  skinCss?: string
  children: ReactNode
}) {
  const { nav, call } = travelMenu(links, homeHref, cta)
  // The footer's own words are the footer block's (one place for the seeded line and the two seals).
  const seeded = (travelBlocks.TravelFooter as { defaultProps?: Record<string, unknown> }).defaultProps ?? {}
  const contacts = (footer?.columns ?? []).flatMap((c) => c.links)
  const email = contacts.find((l) => /^mailto:/i.test(l.href))?.href.replace(/^mailto:/i, '') ?? ''
  const phone = contacts.find((l) => /^tel:/i.test(l.href))?.label ?? ''
  const follow = contacts.filter((l) => /^https:\/\//i.test(l.href)).map((l) => ({ label: l.label, href: l.href }))
  return (
    <div data-site-root="" data-house-site="" data-house-fonts="theme" data-house-theme="travel" data-time={night ? 'night' : 'day'} data-site-corners={look.corners} data-site-spacing={look.spacing} data-site-header={look.header} className="hs-root">
      {themeStylesheet ? <link rel="stylesheet" href={themeStylesheet} /> : skinCss !== undefined ? <style data-site-skin="">{skinCss}</style> : <SiteSkinStyle theme="travel" corners={look.corners} spacing={look.spacing} header={look.header} />}
      <div className="tv tv-page">
      <TravelHeaderBar over={state.over} name={brandName} home={homeHref} links={nav.map((l) => ({ label: l.label, href: l.href, current: l.current === true }))} callLabel={call?.label ?? ''} callHref={call?.href ?? null} />
      <main id="top">{children}</main>
      <TravelFooterView
        name={brandName}
        line={footer?.blurb ?? tagline ?? str(seeded.line)}
        letterLink={state.letterLink}
        nav={nav.map((l) => ({ label: l.label, href: l.href }))}
        email={email}
        phone={phone}
        city=""
        contact={null}
        follow={follow}
        seals={[{ text: str(seeded.sealOne), mark: str(seeded.sealOneMark) || 'table' }, { text: str(seeded.sealTwo), mark: str(seeded.sealTwoMark) || 'heart' }]}
        origin={appOrigin()}
        metadata={{ links: { slug: spaceSlug } }}
      />
      </div>
    </div>
  )
}
