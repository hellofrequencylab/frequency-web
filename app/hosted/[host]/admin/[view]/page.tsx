import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { readSiteStyle, siteLook, siteLookOverrides, siteTheme } from '@/lib/theme/site-style'
import { notFound, redirect } from 'next/navigation'
import { resolveHostedSpace } from '@/lib/sites/hosted'
import { appOrigin, normalizeHost } from '@/lib/sites/host'
import { isShearCollectiveSite } from '@/lib/sites/shear-collective'
import { publishedWebsiteSnapshot } from '@/lib/sites/editor/state'
import { readWebsitePublished } from '@/lib/spaces/website'
import { mensworkAccentVars, mensworkSeason, mensworkSign } from '@/lib/theme/menswork'
import { SITE_ADMIN_COOKIE, siteAdminHandoffPath, siteAdminView } from '@/lib/sites/site-admin-pass'
import { readSiteAdminAuthor, readSiteAdminYear, siteAdminAllowed } from '@/lib/sites/site-admin'
import { buildProgramYear, programHolidays, readProgramOverview } from '@/lib/spaces/leadership'
import { readSpacePrivateState } from '@/lib/spaces/private-state'
import { readOverviewDoc } from '@/lib/spaces/leadership-overview'
import { SiteOverview } from '@/components/sites/admin/site-overview'
import { SiteCalendar } from '@/components/sites/admin/site-calendar'
import { findRetreat, pagePhoto, retreatDates } from '@/components/sites/site-public-calendar'
import { SiteChrome } from '@/components/sites/site-chrome'
import { mensworkSiteMenu, siteMenuLinks, siteAdminLinks, siteChromeBasics } from '@/components/sites/site-page'
import { mensworkNowLine } from '@/components/sites/menswork-page'
import { loadMensworkLive } from '@/lib/sites/menswork-data'
import { AccentScope } from '@/components/spaces/accent-scope'
import type { ReactNode } from 'react'
import { WebsiteEditorPage } from '@/components/sites/editor/editor-page'
import { builderV3Cohort, builderV3Requested } from '@/lib/builder/state'
import { envFlag, envStringOrNull } from '@/lib/env/string'

// THE WEBSITE'S ADMIN PAGES (LIVE-864, owner ruling 2026-10-07: "Those are Admin display pages on the
// site. Make them look exactly like the design system."). `/admin/overview` and `/admin/calendar` on a
// Menswork website's own host, rewritten here by the proxy (lib/sites/host.ts).
//
// Never cached: the page reads its pass cookie, so it renders per request and nothing private is stored
// for anyone else. No pass, or one that no longer opens this site (lib/sites/site-admin.ts), sends the
// person to the Frequency console's handoff, which signs them in if needed, checks they run the Space and
// sends them straight back here. Shear Karma uses the overview for its private Collective map.
// Other themes keep their existing editor-only access.
//
// THE SITE'S OWN HEADER (owner ask 2026-10-08: "keep the same header / menu through the site... a double
// menu with admin settings in blue"). Both pages sit inside the website's chrome (site-chrome.tsx): its
// header and menu (its blue admin links marking this page), the season bar and the footer.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = { robots: { index: false, follow: false } }

export default async function SiteAdminPage({ params, searchParams }: { params: Promise<{ host: string; view: string }>; searchParams: Promise<{ builder?: string | string[] }> }) {
  const { host: hostParam, view: viewParam } = await params
  const view = siteAdminView(viewParam)
  const host = normalizeHost(decodeURIComponent(hostParam))
  const space = view ? await resolveHostedSpace(host) : null
  if (!view || !space) notFound()
  const collectiveMap = view === 'overview' && host === 'shearkarma.frequencylocal.com' &&
    isShearCollectiveSite(space.slug, publishedWebsiteSnapshot(space.preferences))
  if (view !== 'editor' && (!readWebsitePublished(space.preferences) || (!collectiveMap && siteTheme(space.preferences) !== 'bold'))) notFound()

  const token = (await cookies()).get(SITE_ADMIN_COOKIE)?.value
  if (!(await siteAdminAllowed(token, host, space))) redirect(`${appOrigin()}${siteAdminHandoffPath(space.slug, view)}`)

  if (collectiveMap) {
    const { ShearSystemsMap } = await import('@/components/sites/admin/shear-map/systems-map')
    const { programOverview } = await readSpacePrivateState(space.id)
    const canEstimate = await siteAdminAllowed(token, host, space, 'admin')
    return <ShearSystemsMap overview={programOverview} canEstimate={canEstimate} />
  }

  if (view === 'editor') return <WebsiteEditorPage host={host} space={space} token={token!} builder={builderV3Requested((await searchParams).builder, envFlag('BUILDER_V3'), builderV3Cohort(envStringOrNull('BUILDER_V3_SPACES')), space.slug) ? 'v3' : undefined} />

  const brandName = space.brandName?.trim() || space.name
  const now = new Date()
  const { year, events, notes } = await readSiteAdminYear(space.id, now)
  const months = buildProgramYear(year, events, now)
  const retreat = findRetreat(events, months)

  // The website's own header and menu, the same on every page of the site (its base is `` on its own host).
  const chrome = await siteChromeBasics(space, '')
  const live = await loadMensworkLive(space.id, { events: true, circles: false, journeys: false })
  const nowLine = mensworkNowLine((space.preferences as Record<string, unknown> | null)?.pageDocs, now)
  const season = mensworkSeason(now)
  const siteStyle = readSiteStyle(space.preferences)
  const inChrome = (body: ReactNode) => (
    <AccentScope vars={mensworkAccentVars(space.brandAccent)} theme="menswork">
      <SiteChrome
        brandName={brandName}
        homeHref={chrome.homeHref}
        links={siteMenuLinks(space, { ...chrome, hasContact: chrome.contactInMenu }, '') ?? (chrome.pageLinks.length > 0 ? mensworkSiteMenu(chrome.homeHref, chrome.pages, chrome.pageLinks) : [])}
        cta={chrome.cta}
        // The Menswork theme is a chosen page theme, so its faces lead.
        themeFonts
        skin={{ theme: 'menswork', season }}
        logoUrl={space.brandLogoUrl}
        tagline={chrome.tagline}
        seasonNow={{ ...nowLine, next: live.events.find((e) => /circle night/i.test(e.title))?.startsAt ?? null }}
        admin={siteAdminLinks(chrome.origin, space.slug, '', view)}
        // The owner's global styles, the same as the rest of the site (ADR-1728).
        look={siteLookOverrides(siteStyle)}
        showBrandFooter={siteLook(siteStyle).footer === 'full'}
      >
        {body}
      </SiteChrome>
    </AccentScope>
  )

  if (view === 'overview') {
    const privateState = await readSpacePrivateState(space.id)
    const doc = readOverviewDoc(readProgramOverview(privateState.programOverview || space.preferences))
    return inChrome(
      <SiteOverview
        brandName={brandName}
        doc={doc}
        photo={space.coverImageUrl ?? null}
        author={await readSiteAdminAuthor(space.ownerProfileId)}
        retreat={
          retreat
            ? {
                title: retreat.event.title,
                dates: retreatDates(retreat.event),
                href: `/admin/calendar#${retreat.month.id}`,
              }
            : null
        }
      />,
    )
  }

  const retreatPhoto = retreat ? await pagePhoto(space.preferences, brandName, 'retreat') : null
  return inChrome(
    <SiteCalendar
      brandName={brandName}
      year={year}
      months={months}
      currentSeason={season}
      currentSign={mensworkSign(now)}
      holidays={programHolidays(year)}
      notes={notes}
      retreat={
        retreat
          ? {
              title: retreat.event.title,
              dates: retreatDates(retreat.event),
              monthId: retreat.month.id,
              photo: retreatPhoto,
            }
          : null
      }
    />,
  )
}
