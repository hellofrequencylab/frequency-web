import { themesClaimedElsewhere } from '@/lib/theme/exclusives'
import { notFound } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { readSiteAdminPass } from '@/lib/sites/site-admin-pass'
import { readSiteAdminAuthor, siteAdminAllowed } from '@/lib/sites/site-admin'
import { readProfilePages } from '@/lib/spaces/profile-pages'
import { loadSpacePageDoc } from '@/lib/spaces/page-doc'
import { getSpaceContentData } from '@/lib/spaces/content-data'
import { readProfileData } from '@/lib/spaces/profile-data'
import { setActiveSpace } from '@/lib/spaces/active-space'
import { loadMensworkLive } from '@/lib/sites/menswork-data'
import { loadNewWorldLive } from '@/lib/sites/new-world-live-load'
import { workshopPayments } from '@/lib/sites/workshop-payments'
import { readSiteFooter, siteFooterFor } from '@/lib/sites/site-footer'
import { AIDEN_TYACK_FONT_CLASS } from '../aiden-tyack-fonts'
import { loadSiteJournal } from '@/lib/sites/site-journal-load'
import { spaceSiteHas } from '@/lib/sites/site-functions'
import { overlayWebsiteEditor, readWebsiteEditor, RESERVED_WEBSITE_SLUGS, type WebsiteEditorState } from '@/lib/sites/editor/state'
import { readSpacePrivateState } from '@/lib/spaces/private-state'
import { refreshAssetRefUrls } from '@/lib/library/resolve-refs'
import { loadWebsiteFeatures } from '@/lib/sites/editor/live-data'
import { seedWebsiteHome, withWebsiteIds, initialWebsiteTheme } from '@/lib/sites/editor/seed'
import type { Space } from '@/lib/spaces/types'
import { siteChromeBasics } from '../site-page'
import { mensworkNowLine } from '../menswork-page'
import { readSiteStyle, PRIVATE_THEME_SITES } from '@/lib/theme/site-style'
import { readMegaTheme } from '@/lib/theme/mega-theme'
import { defaultAccentForType } from '@/lib/spaces/profile-config'
import { ConnectedWebsiteEditor } from './website-editor'
import { tokenRequestsEnabled } from '@/lib/sites/token-request'
import { envFlag } from '@/lib/env/string'
import { shadowLogLines, shadowReport } from '@/lib/builder/shadow'
import { config as editorConfig } from '@/lib/page-editor/config'
import { NETWORK_FONT_CLASS } from '../network-fonts'
import { TEMPLE_FONT_CLASS } from '../temple-fonts'
import { MIDNIGHT_FONT_CLASS } from '../midnight-fonts'
import { DESIGNER_FONT_CLASS } from '../designer-fonts'
import { NETWORK_KIT_FONT_CLASS } from '../network-kit-fonts'
import { WILDHEART_FONT_CLASS } from '../wildheart-fonts'
import { DANIEL_TYACK_FONT_CLASS } from '../daniel-tyack-fonts'
import { COPPER_ARMORY_FONT_CLASS } from '../copper-armory-fonts'
import { ALLOY_FONT_CLASS } from '../alloy-fonts'
import { TRAVEL_FONT_CLASS } from '../travel-fonts'
import { JUV_FONT_CLASS } from '../jack-up-the-vibe-fonts'
import { MELD_FONT_CLASS } from '../meld-fonts'
import { HOF_FONT_CLASS } from '../hearts-on-fire-fonts'
import { CT_FONT_CLASS } from '../celestial-table-fonts'
import { SHEAR_FONT_CLASS } from '../shear-fonts'
import { BOUTIQUE_FONT_CLASS } from '../boutique-fonts'

export async function WebsiteEditorPage({ host, space: cached, token, builder }: { host: string; space: Space; token: string; builder?: 'v3' }) {
  const pass = readSiteAdminPass(token)
  // A staff preview pass is intentionally not a website editing credential.
  if (!pass || pass.staff) notFound()
  const { data } = await createAdminClient().from('spaces').select('preferences, owner_profile_id').eq('id', cached.id).maybeSingle()
  if (!data || !(await siteAdminAllowed(token, host, { id: cached.id, ownerProfileId: data.owner_profile_id }))) notFound()
  const privateState = await readSpacePrivateState(cached.id)
  const space = { ...cached, preferences: overlayWebsiteEditor(data.preferences, privateState.websiteEditor) as Space['preferences'] }
  setActiveSpace(space)
  const brandName = space.brandName?.trim() || space.name
  const [chrome, live, content, person, claimedElsewhere, newWorld, journal, workshop] = await Promise.all([
    siteChromeBasics(space, ''), loadMensworkLive(space.id, { events: true, circles: true, journeys: true }),
    getSpaceContentData(space.id, { name: brandName, type: space.type, logoUrl: space.brandLogoUrl, coverUrl: space.coverImageUrl, tagline: space.tagline, slug: space.slug, profile: readProfileData(space.preferences) }),
    readSiteAdminAuthor(pass.profileId),
    themesClaimedElsewhere(space.id),
    // What the Space carries, so a starter kit leaves out the sections for features it does not use yet (LIVE-4934).
    loadNewWorldLive(space.id, space.slug),
    loadSiteJournal(space.id),
    PRIVATE_THEME_SITES['aiden-tyack']?.includes(space.slug) ? workshopPayments({ ...space, ownerProfileId: data.owner_profile_id }) : null,
  ])
  const siteHas = spaceSiteHas({ ...content, journal, products: newWorld.products ?? null, plans: newWorld.products ? newWorld.plans.rows : null })
  let initial = readWebsiteEditor(space.preferences)
  if (!initial) {
    const pages = await Promise.all(readProfilePages(space.preferences).filter((p) => !RESERVED_WEBSITE_SLUGS.has(p.slug)).map(async (p) => {
      const doc = await loadSpacePageDoc(space.preferences, brandName, p.slug)
      return { slug: p.slug, label: p.label, doc: p.slug === 'home' ? seedWebsiteHome(space, doc, { cta: chrome.cta }) : withWebsiteIds(doc), seo: { title: '', description: '' }, comments: [] }
    }))
    initial = { v: 1, revision: 0, draft: { theme: initialWebsiteTheme(space.preferences), pages }, published: null, versions: [] } satisfies WebsiteEditorState
  }
  initial = { ...initial, draft: { ...initial.draft, pages: await Promise.all(initial.draft.pages.map(async (page) => ({ ...page, doc: await refreshAssetRefUrls(page.doc, { websiteSpaceId: space.id }) }))) } }
  const websiteFeatures = await loadWebsiteFeatures(space.id, initial.draft.pages.map((page) => page.doc))
  // THE SHADOW RENDER (BLD-108): when the new builder opens a real draft, both editors' readings of it are compared
  // and any difference neither pass explains is logged, so the cohort rollout (BUILDER_V3_SPACES) has evidence.
  if (builder === 'v3') for (const line of shadowLogLines(host, shadowReport(initial.draft.pages, editorConfig))) console.warn(line)
  const websiteChrome = {
    cta: chrome.cta, tagline: chrome.tagline,
    footer: siteFooterFor(readSiteFooter(space.preferences), chrome.siteLinks, chrome.origin),
    seasonNow: { ...mensworkNowLine((space.preferences as Record<string, unknown> | null)?.pageDocs, new Date()), next: live.events.find((event) => /circle night/i.test(event.title))?.startsAt ?? null },
  }
  const previewFontClass = `${NETWORK_FONT_CLASS} ${WILDHEART_FONT_CLASS} ${TEMPLE_FONT_CLASS} ${MIDNIGHT_FONT_CLASS} ${DESIGNER_FONT_CLASS} ${NETWORK_KIT_FONT_CLASS}${space.slug === 'danieltyack' ? ` ${DANIEL_TYACK_FONT_CLASS}` : ''}${space.slug === 'consciouscopperarmory' ? ` ${COPPER_ARMORY_FONT_CLASS}` : ''} ${ALLOY_FONT_CLASS} ${TRAVEL_FONT_CLASS}${PRIVATE_THEME_SITES['jack-up-the-vibe']?.includes(space.slug) ? ` ${JUV_FONT_CLASS}` : ''} ${MELD_FONT_CLASS}${PRIVATE_THEME_SITES['hearts-on-fire']?.includes(space.slug) ? ` ${HOF_FONT_CLASS}` : ''}${PRIVATE_THEME_SITES['celestial-table']?.includes(space.slug) ? ` ${CT_FONT_CLASS}` : ''}${PRIVATE_THEME_SITES.shear?.includes(space.slug) ? ` ${SHEAR_FONT_CLASS}` : ''} ${BOUTIQUE_FONT_CLASS} ${AIDEN_TYACK_FONT_CLASS}`
  return <ConnectedWebsiteEditor builder={builder} tokenRequestsOpen={tokenRequestsEnabled()} veraCoach={envFlag('EDITOR_CANVAS')} veraInfographic={envFlag('SITE_VERA_INFOGRAPHIC_ENABLED')} spaceSlug={space.slug} spaceId={space.id} claimedThemes={claimedElsewhere} host={host} brandName={brandName} logo={space.brandLogoUrl} brandAccent={space.brandAccent} author={person?.name ?? 'You'} initial={initial} firstOpen={initial.revision === 0 && !initial.published} metadata={{ space: { ...content, newWorld }, websiteFeatures, websiteChrome, workshop, niche: readMegaTheme(space.preferences).niche, siteHas }} live={live} links={chrome.siteLinks} origin={chrome.origin} siteStyle={readSiteStyle(space.preferences)} defaultAccent={defaultAccentForType(space.type)} domain={space.domain ?? null} fontClass={previewFontClass} />
}
