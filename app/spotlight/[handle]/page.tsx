import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { getPublishedSpotlight, listPublishedSpotlightHandles } from '@/lib/spotlight/data'
import { currentHandleForOldHandle, movedHandlePath } from '@/lib/profiles/public-profile'
import { SpotlightShell } from '@/components/spotlight/spotlight-shell'
import { TEMPLE_FONT_CLASS } from '@/components/sites/temple-fonts'
import { isTravelKitLayout, isCyberWitchKitLayout, isHouseKitLayout, isMindlessKitLayout, isFreeHumanLayout, isNewWorldKitLayout, isServicesKitLayout, isTempleKitLayout } from '@/lib/spotlight/layouts'
import { NEW_WORLD_FONT_CLASS } from '@/components/sites/new-world-fonts'
import { SERVICES_FONT_CLASS } from '@/components/sites/services-fonts'
import { CYBERWITCH_FONT_CLASS } from '@/components/sites/cyberwitch-fonts'
import { MINDLESS_FONT_CLASS } from '@/components/sites/mindless-fonts'
import { FREE_HUMAN_FONT_CLASS } from '@/components/sites/free-human-fonts'
import { WILDHEART_FONT_CLASS } from '@/components/sites/wildheart-fonts'
import { MIDNIGHT_FONT_CLASS } from '@/components/sites/midnight-fonts'
import { AIDEN_TYACK_FONT_CLASS } from '@/components/sites/aiden-tyack-fonts'
import { JUV_FONT_CLASS } from '@/components/sites/jack-up-the-vibe-fonts'
import { TRAVEL_FONT_CLASS } from '@/components/sites/travel-fonts'
import { MemberProfileModules } from '@/components/widgets/member-profile/member-profile-modules'
import { JsonLd } from '@/components/json-ld'
import { personSchema, breadcrumbSchema } from '@/lib/jsonld'
import { avatarSrc } from '@/lib/images/avatar-focus'
import { OG_SITE } from '@/lib/site'
import { isThinSpotlightText } from '@/lib/seo/thin-spotlight'
import { publicSpotlightGrid, frequencyExtrasGrid } from '@/lib/spotlight/public-grid'
import { LinkInBioPage } from '@/components/spotlight/link-in-bio'
import { LINK_IN_BIO_OWNED_BLOCKS } from '@/lib/spotlight/link-in-bio'
import { spotlightThemeStyles } from '@/lib/spotlight/theme'
import { resolveProfileSkin } from '@/lib/theme/profile-skins'

// PUBLIC, top-level route (outside the auth-gated (main) group) so a signed-out
// visitor or non-member can open a shared link. Fail-closed: a page that is not
// explicitly published 404s (no "not public yet" copy to police).
// SCAN-642 / ADR-1451: sitemap advertises these URLs. force-dynamic here voided
// ISR the way listing details used to. No cookies() on this page; guestbook
// writes stay in guestbook-actions.ts.
export const revalidate = 3600

export async function generateStaticParams() {
  const handles = await listPublishedSpotlightHandles(1000).catch(() => [])
  return handles.map((handle) => ({ handle }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string }>
}): Promise<Metadata> {
  const { handle } = await params
  const data = await getPublishedSpotlight(handle)
  if (!data) return { title: 'Spotlight', robots: { index: false } }
  const name = data.profile.display_name || `@${data.profile.handle}`
  const description = data.profile.bio ?? `${name} on Frequency`
  const path = `/spotlight/${data.profile.handle}`
  // The person's handle rides in the title (SCAN-1277): a member and the Space they run often share a
  // name, and /spotlight/<handle> and /spaces/<slug>/spotlight carried the identical title tag.
  const title = data.profile.display_name ? `${data.profile.display_name} (@${data.profile.handle})` : name
  return {
    // No ` · Frequency` suffix here: app/layout.tsx sets `title.template: '%s · Frequency'`, so
    // adding it produced "Name · Frequency · Frequency" on every Spotlight.
    title,
    description,
    alternates: { canonical: path },
    // A Spotlight with almost no bio opens for anyone with the link but is not a search result
    // (SCAN-1277); the sitemap leaves it out on the same rule.
    ...(isThinSpotlightText(data.profile.bio) ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      ...OG_SITE,
      type: 'profile',
      url: path,
      title: name,
      description,
      // `images` is never set here: ./opengraph-image.tsx owns the card. Next's mergeStaticMetadata
      // applies that file-convention image only when this object does NOT hasOwnProperty('images')
      // (resolve-metadata.js), so declaring the key at all, even as the raw square avatar, replaced
      // the designed 1200x630 card with a 112px square stretched into a large-image slot (SCAN-800).
    },
    // Metadata merges per TOP-LEVEL KEY: omitting `twitter` inherits the ROOT block, so a member
    // sharing their own Spotlight link posted a card with the generic site name and tagline on it.
    twitter: {
      card: 'summary_large_image',
      title: name,
      description,
      // No images here either: Next copies openGraph.images (the folder card) into twitter.
    },
  }
}

export default async function SpotlightRoute({
  params,
}: {
  params: Promise<{ handle: string }>
}) {
  const { handle } = await params
  const data = await getPublishedSpotlight(handle)
  if (!data) {
    // A printed code or an old link may still carry a handle the member has since changed. For as long
    // as the old handle is held for them it forwards here under the new one. A temporary redirect, not a
    // permanent one: the hold ends, and a browser must not remember the forward past it.
    const moved = await currentHandleForOldHandle(handle)
    if (moved) redirect(movedHandlePath('/spotlight', moved))
    notFound()
  }
  const name = data.profile.display_name || `@${data.profile.handle}`
  const path = `/spotlight/${data.profile.handle}`

  // ADR-522 follow-up: the GRID is now the single engine end to end. The public mini-site body renders
  // through the SAME MemberProfileModules grid path the in-app profile uses (profile-spotlight-blocks):
  // resolveRows over the member's saved meta.entityGrid, falling back to the default starter when it is
  // null — so the public page shows the member's actual builder arrangement, never Puck. The identity
  // header + theme + background + join CTA stay in the shared SpotlightShell (unchanged look); only the
  // body is the module engine. FAIL-SAFE: a null saved grid yields the fresh default (resolveRows), and
  // the content blocks source from the retained validated data.layout, so no published page goes blank.
  // The publish gate stays in getPublishedSpotlight (this route is opt-in). `showBio={false}`: the
  // `about` block renders the bio, so the header must not repeat it. With no saved grid, the body is the
  // PUBLIC starter (publicSpotlightGrid: About + the member's authored blocks), not the in-app one, which
  // has no About and dropped every authored block.
  // A member who saved the Spotlight editor gets the link-in-bio page. "Show Frequency features" off is the bare
  // page; on adds the member's Frequency blocks under one quiet label. A themed whole-page layout keeps its render.
  if (data.page?.configured && !data.theme.layout) {
    const extras = data.page.frequencyFeatures
      ? frequencyExtrasGrid(data.grid, data.layout.blocks, LINK_IN_BIO_OWNED_BLOCKS)
      : null
    const themeStyles = spotlightThemeStyles(data.theme)
    return (
      <>
        <JsonLd
          data={[
            personSchema({ name, path, image: data.profile.avatar_url ? avatarSrc(data.profile.avatar_url) : data.profile.avatar_url }),
            breadcrumbSchema([{ name: 'Spotlight', path }]),
          ]}
        />
        <div data-skin={resolveProfileSkin(data.profile.profile_theme)} className="spotlight-root relative min-h-screen bg-canvas" style={themeStyles.wrapper}>
          <LinkInBioPage profile={data.profile} page={data.page} headingFont={themeStyles.headingFont}>
            {extras ? <MemberProfileModules member={data} grid={extras} /> : null}
          </LinkInBioPage>
        </div>
      </>
    )
  }

  return (
    <>
      <JsonLd
        data={[
          personSchema({ name, path, image: data.profile.avatar_url ? avatarSrc(data.profile.avatar_url) : data.profile.avatar_url }),
          breadcrumbSchema([{ name: 'Spotlight', path }]),
        ]}
      />
      {/* The Temple kit's four faces ride a wrapper here, not the shell: next/font needs Next's compiler, and the shell is rendered by the suite. */}
      <div className={data.theme.layout && isTravelKitLayout(data.theme.layout) ? TRAVEL_FONT_CLASS : data.theme.layout && isTempleKitLayout(data.theme.layout) ? TEMPLE_FONT_CLASS : data.theme.layout && isFreeHumanLayout(data.theme.layout) ? FREE_HUMAN_FONT_CLASS : data.theme.layout && isNewWorldKitLayout(data.theme.layout) ? NEW_WORLD_FONT_CLASS : data.theme.layout && isServicesKitLayout(data.theme.layout) ? SERVICES_FONT_CLASS : data.theme.layout && isCyberWitchKitLayout(data.theme.layout) ? CYBERWITCH_FONT_CLASS : data.theme.layout && isMindlessKitLayout(data.theme.layout) ? MINDLESS_FONT_CLASS : data.theme.layout && isHouseKitLayout(data.theme.layout) ? (data.theme.layout.startsWith('wildheart-kit:') ? WILDHEART_FONT_CLASS : data.theme.layout.startsWith('nocturne-kit:') ? MIDNIGHT_FONT_CLASS : data.theme.layout.startsWith('aiden-tyack-kit:') || data.theme.layout.startsWith('craftsman-kit:') ? AIDEN_TYACK_FONT_CLASS : data.theme.layout.startsWith('jack-up-the-vibe-kit:') ? JUV_FONT_CLASS : undefined) : undefined}>
        <SpotlightShell data={data} showJoinCta showBio={false}>
          <MemberProfileModules member={data} grid={publicSpotlightGrid(data.grid, data.layout.blocks)} />
        </SpotlightShell>
      </div>
    </>
  )
}
