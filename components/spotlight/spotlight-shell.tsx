import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, MapPin } from 'lucide-react'
import { getInitials } from '@/lib/utils'
import { avatarSrc, avatarFocusStyle } from '@/lib/images/avatar-focus'
import { BETA_CTA_HREF, BETA_CTA_LABEL } from '@/lib/site'
import { resolveProfileSkin } from '@/lib/theme/profile-skins'
import { ROLE_LABEL, roleBadgeStyle, type RoleChipKey } from '@/lib/community-roles'
import type { SpotlightData } from '@/lib/spotlight/data'
import { spotlightThemeStyles } from '@/lib/spotlight/theme'
import { SPOTLIGHT_PUBLIC_BASE } from '@/lib/spotlight/puck/resolve'
import { NetworkKitSpotlightLayout } from './network-kit-layouts'
import { networkKitSpotlightContent } from '@/lib/spotlight/network-kit-content'
import { DesignerKitSpotlightLayout } from './designer-kit-layouts'
import { designerKitSpotlightContent, designerProfileForAccent } from '@/lib/spotlight/designer-kit-content'
import { isAlloyKitLayout, isCopperArmoryKitLayout, isTravelKitLayout, isMeldKitLayout, isCoworkKitLayout, isHofKitLayout, isCelestialTableKitLayout, isShearKitLayout, isBoutiqueKitLayout, isCyberWitchKitLayout, isHouseKitLayout, isMindlessKitLayout, isDesignerKitLayout, isFreeHumanLayout, isNewWorldKitLayout, isServicesKitLayout, isTempleKitLayout } from '@/lib/spotlight/layouts'
import { ServicesKitSpotlightLayout } from './services-kit-layouts'
import { CyberWitchKitSpotlightLayout } from './cyberwitch-kit-layouts'
import { cyberwitchKitSpotlightContent } from '@/lib/spotlight/cyberwitch-kit-content'
import { MindlessKitSpotlightLayout } from './mindless-kit-layouts'
import { mindlessKitSpotlightContent } from '@/lib/spotlight/mindless-kit-content'
import { presetForAccent } from '@/lib/spotlight/space-accent'
import { NEW_WORLD_ACCENTS } from '@/lib/theme/new-world'
import { SERVICES_ACCENTS } from '@/lib/theme/services'
import { NETWORK_KIT_SCHEMES } from '@/lib/theme/network-kit'
import { TEMPLE_KIT_PROFILES } from '@/lib/theme/temple-kit'
import { FREE_HUMAN_PROFILES } from '@/lib/theme/free-human'
import { servicesKitSpotlightContent } from '@/lib/spotlight/services-kit-content'
import { NewWorldKitSpotlightLayout } from './new-world-kit-layouts'
import { newWorldKitSpotlightContent } from '@/lib/spotlight/new-world-kit-content'
import { TempleKitSpotlightLayout } from './temple-kit-layouts'
import { templeKitSpotlightContent } from '@/lib/spotlight/temple-kit-content'
import { FreeHumanSpotlightLayout } from './free-human-layouts'
import { freeHumanSpotlightContent } from '@/lib/spotlight/free-human-content'
import { HouseKitSpotlightLayout } from './house-kit-layouts'
import { TravelKitSpotlightLayout } from './travel-kit-layouts'
import { travelMemberSpotlightContent } from '@/lib/spotlight/travel-kit-content'
import { houseKitSpotlightContent, type HouseKitTheme } from '@/lib/spotlight/house-kit-content'

// THE SHARED PUBLIC SPOTLIGHT CHROME. The member's identity header + theme wrapper + optional
// background + join CTA footer, with the BLOCK BODY handed in as `children`. Since ADR-523 the ONLY body
// is the module engine (MemberProfileModules, the grid render) — the Puck Spotlight render is retired.
// This shell keeps the identity/theme/background/OG/CTA framing so the public page look is unchanged.
//
// The server-resolved values (name, avatar, theme, background) read the allowlisted SpotlightData. The
// public page passes `showBio={false}`: the `about` block owns the bio, so showing it here would double
// it. Server Component throughout; ships no editor runtime.

export function SpotlightShell({
  data,
  showJoinCta = false,
  showBio = true,
  sampleContent = false,
  children,
}: {
  data: SpotlightData
  showJoinCta?: boolean
  /** Show the member's bio in the identity header. Puck body: true. Module body: false (the `about`
   *  block renders the bio, so the header must not repeat it). */
  showBio?: boolean
  /** Preview only: fill a theme layout with the design's sample dates, sessions and quote. A live page leaves it off. */
  sampleContent?: boolean
  /** The block body (Puck <BlockRender> or <MemberProfileModules>), placed where the body renders. */
  children: React.ReactNode
}) {
  const { profile, background, theme } = data
  const skin = resolveProfileSkin(profile.profile_theme)
  const themeStyles = spotlightThemeStyles(theme)
  const name = profile.display_name || `@${profile.handle}`
  const region = profile.nexus_regions?.name ?? null

  // A theme with a registered whole-page layout (lib/spotlight/layouts.ts) swaps the identity header and the block body for
  // that layout, keeping the shell's wrapper and footer. A live page carries none of the design's sample dates or prices.
  if (theme.layout) {
    if (isHouseKitLayout(theme.layout)) {
      // Bold, Wildheart and Nocturne share one layout set, each in its own tokens (LIVE-2357).
      const kit: HouseKitTheme = theme.layout.startsWith('bold-kit:') ? 'bold' : theme.layout.startsWith('wildheart-kit:') ? 'wildheart' : theme.layout.startsWith('aiden-tyack-kit:') ? 'aiden-tyack' : theme.layout.startsWith('craftsman-kit:') ? 'craftsman' : theme.layout.startsWith('jack-up-the-vibe-kit:') ? 'jack-up-the-vibe' : theme.layout.startsWith('celestial-kit:') ? 'celestial' : 'midnight'
      const content = houseKitSpotlightContent(kit, { name, sample: sampleContent, accent: theme.accent ?? undefined, photo: profile.header_image_url ?? undefined, portrait: profile.avatar_url ? avatarSrc(profile.avatar_url) : undefined })
      return (
        <div data-skin={skin} className="spotlight-root relative min-h-screen bg-canvas" style={themeStyles.wrapper}>
          <main className="relative mx-auto max-w-xl">
            <HouseKitSpotlightLayout layout={theme.layout} content={content} />
          </main>
        </div>
      )
    }
    if (isDesignerKitLayout(theme.layout)) {
      // The Designer kit draws its own full-width plaster page and keeps the column inside it.
      const content = designerKitSpotlightContent(designerProfileForAccent(theme.accent) ?? theme.kit ?? 'general', { name, sample: sampleContent, photo: profile.header_image_url ?? undefined })
      return (
        <div data-skin={skin} className="spotlight-root relative min-h-screen bg-canvas" style={themeStyles.wrapper}>
          <DesignerKitSpotlightLayout layout={theme.layout} content={content} />
        </div>
      )
    }
    if (isFreeHumanLayout(theme.layout)) {
      // The Free Human kit draws its own page inside the same wrapper and footer.
      const content = freeHumanSpotlightContent(presetForAccent(FREE_HUMAN_PROFILES, theme.accent) ?? theme.kit ?? 'general', { name, sample: sampleContent, photo: profile.header_image_url ?? undefined })
      return (
        <div data-skin={skin} className="spotlight-root relative min-h-screen bg-canvas" style={themeStyles.wrapper}>
          <main className="relative mx-auto max-w-xl">
            <FreeHumanSpotlightLayout layout={theme.layout} content={content} />
          </main>
        </div>
      )
    }
    if (isNewWorldKitLayout(theme.layout)) {
      // The New World kit draws its own page inside the same wrapper and footer (LIVE-2057).
      const content = newWorldKitSpotlightContent(theme.kit ?? 'general', { name, sample: sampleContent, accent: presetForAccent(NEW_WORLD_ACCENTS, theme.accent) ?? undefined, photo: profile.header_image_url ?? undefined })
      return (
        <div data-skin={skin} className="spotlight-root relative min-h-screen bg-canvas" style={themeStyles.wrapper}>
          <main className="relative mx-auto max-w-xl">
            <NewWorldKitSpotlightLayout layout={theme.layout} content={content} />
          </main>
        </div>
      )
    }
    if (isCyberWitchKitLayout(theme.layout)) {
      // The CyberWitch theme draws its own page inside the same wrapper and footer.
      const content = cyberwitchKitSpotlightContent(theme.kit ?? 'general', { name, sample: sampleContent, accent: theme.accent ?? undefined, photo: profile.header_image_url ?? undefined, portrait: profile.avatar_url ? avatarSrc(profile.avatar_url) : undefined })
      return (
        <div data-skin={skin} className="spotlight-root relative min-h-screen bg-canvas" style={themeStyles.wrapper}>
          <main className="relative mx-auto max-w-xl">
            <CyberWitchKitSpotlightLayout layout={theme.layout} content={content} />
          </main>
        </div>
      )
    }
    if (isMindlessKitLayout(theme.layout)) {
      // The Mindless theme draws its own page inside the same wrapper and footer.
      const content = mindlessKitSpotlightContent(theme.kit ?? 'general', { name, sample: sampleContent, accent: theme.accent ?? undefined, photo: profile.header_image_url ?? undefined, portrait: profile.avatar_url ? avatarSrc(profile.avatar_url) : undefined })
      return (
        <div data-skin={skin} className="spotlight-root relative min-h-screen bg-canvas" style={themeStyles.wrapper}>
          <main className="relative mx-auto max-w-xl">
            <MindlessKitSpotlightLayout layout={theme.layout} content={content} />
          </main>
        </div>
      )
    }
    if (isServicesKitLayout(theme.layout)) {
      // The Services theme draws its own page inside the same wrapper and footer (LIVE-1994).
      const content = servicesKitSpotlightContent(theme.kit ?? 'general', { name, sample: sampleContent, accent: presetForAccent(SERVICES_ACCENTS, theme.accent) ?? undefined, photo: profile.header_image_url ?? undefined })
      return (
        <div data-skin={skin} className="spotlight-root relative min-h-screen bg-canvas" style={themeStyles.wrapper}>
          <main className="relative mx-auto max-w-xl">
            <ServicesKitSpotlightLayout layout={theme.layout} content={content} />
          </main>
        </div>
      )
    }
    if (isTravelKitLayout(theme.layout)) {
      // Travel (LIVE-4911): the six layouts drawn from the member's own parts, their hosted trips the only door. The Funnel faces
      // ride the page's root (app/spotlight/[handle]/page.tsx), as the other kits' faces do.
      const content = travelMemberSpotlightContent({ name, avatar: profile.avatar_url ? avatarSrc(profile.avatar_url) : null, cover: profile.header_image_url ?? null, bio: profile.bio, hosted: data.hostedEvents })
      return (
        <div data-skin={skin} className="spotlight-root relative min-h-screen bg-canvas" style={themeStyles.wrapper}>
          <TravelKitSpotlightLayout layout={theme.layout} content={content} accent={theme.accent} />
        </div>
      )
    }
    if (isTempleKitLayout(theme.layout)) {
      // The Temple kit draws its own page inside the same wrapper and footer.
      const content = templeKitSpotlightContent(presetForAccent(TEMPLE_KIT_PROFILES, theme.accent) ?? theme.kit ?? 'general', { name, sample: sampleContent, photo: profile.header_image_url ?? undefined })
      return (
        <div data-skin={skin} className="spotlight-root relative min-h-screen bg-canvas" style={themeStyles.wrapper}>
          <main className="relative mx-auto max-w-xl">
            <TempleKitSpotlightLayout layout={theme.layout} content={content} />
          </main>
        </div>
      )
    }
    const base = networkKitSpotlightContent(theme.kit ?? 'general', { name, sample: sampleContent, photo: profile.header_image_url ?? undefined })
    const content = { ...base, scheme: presetForAccent(NETWORK_KIT_SCHEMES, theme.accent) ?? base.scheme }
    return (
      <div data-skin={skin} className="spotlight-root relative min-h-screen bg-canvas" style={themeStyles.wrapper}>
        <main className="relative mx-auto max-w-xl">
          {/* A member Spotlight can never store a private Copper Armory layout or a private Meld, Hearts on Fire, Celestial Table, Shear or Boutique one (validateSpotlightTheme); draw the Network Stack if one slips through. */}
          <NetworkKitSpotlightLayout layout={isCopperArmoryKitLayout(theme.layout) || isAlloyKitLayout(theme.layout) || isMeldKitLayout(theme.layout) || isCoworkKitLayout(theme.layout) || isHofKitLayout(theme.layout) || isCelestialTableKitLayout(theme.layout) || isShearKitLayout(theme.layout) || isBoutiqueKitLayout(theme.layout) ? 'network-kit:stack' : theme.layout} content={content} />
        </main>
      </div>
    )
  }

  return (
    <div data-skin={skin} className="spotlight-root relative min-h-screen bg-canvas" style={themeStyles.wrapper}>
      {background.assetPath && (
        <div className="pointer-events-none fixed inset-0 -z-0 overflow-hidden" aria-hidden>
          {/* next/image, not a raw img: the upload is the creator's original (up to 5 MB) and the
              public avatars bucket is already in next.config remotePatterns, so the optimizer resizes
              it to the viewport and serves AVIF/WebP (SCAN-807). The fixed wrapper is the positioned
              parent `fill` needs. Low fetch priority: a decorative layer must not outrank the header. */}
          <Image
            src={`${SPOTLIGHT_PUBLIC_BASE}${background.assetPath}`}
            alt=""
            fill
            sizes="100vw"
            fetchPriority="low"
            className="object-cover"
            style={{
              objectPosition: `${background.focusX}% ${background.focusY}%`,
              transform: background.zoom !== 100 ? `scale(${background.zoom / 100})` : undefined,
            }}
          />
          <div className="absolute inset-0 bg-canvas" style={{ opacity: background.dim / 100 }} />
        </div>
      )}
      <div className="relative z-10">
        <main className="relative mx-auto max-w-xl px-4 pb-16">
          {theme.header.show && profile.header_image_url ? (
            <div className="relative -mx-4 overflow-hidden sm:rounded-b-3xl" style={{ height: theme.header.height }}>
              <Image
                src={profile.header_image_url}
                alt=""
                fill
                preload
                sizes="(max-width: 640px) 100vw, 608px"
                className="object-cover"
                style={{ objectPosition: `50% ${theme.header.focusY}%` }}
              />
            </div>
          ) : null}

          <div
            className={`relative z-10 flex flex-col items-center text-center ${
              theme.header.show && profile.header_image_url ? '-mt-14' : 'mt-8'
            }`}
          >
            {profile.avatar_url ? (
              <Image
                src={avatarSrc(profile.avatar_url)}
                alt={name}
                width={112}
                height={112}
                className="h-28 w-28 rounded-pill object-cover ring-4 ring-canvas lift-1"
                style={avatarFocusStyle(profile.avatar_url)}
              />
            ) : (
              <div className="flex h-28 w-28 items-center justify-center rounded-pill bg-primary-bg text-stat-sm font-bold text-primary-strong ring-4 ring-canvas lift-1">
                {getInitials(name)}
              </div>
            )}

            <h1 className="mt-4 text-page-title font-bold text-text" style={{ fontFamily: themeStyles.headingFont }}>
              {name}
            </h1>
            <p className="text-body-sm text-muted">@{profile.handle}</p>

            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              {profile.community_role && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-surface px-2.5 py-1 text-meta font-semibold text-text lift-1"
                  style={roleBadgeStyle(profile.community_role as RoleChipKey)}
                >
                  <span className="h-1.5 w-1.5 rounded-pill" style={{ background: 'var(--rank)' }} aria-hidden />
                  {ROLE_LABEL[profile.community_role as RoleChipKey] ?? profile.community_role}
                </span>
              )}
              {region && (
                <span className="inline-flex items-center gap-1 text-meta text-muted">
                  <MapPin className="h-3 w-3" aria-hidden /> {region}
                </span>
              )}
            </div>

            {showBio && profile.bio && (
              <p className="mt-4 max-w-md text-pretty text-body-sm leading-relaxed text-text">{profile.bio}</p>
            )}
          </div>

          {/* The member's block body (Puck or module engine). */}
          <div className="mt-6">{children}</div>

          {showJoinCta ? (
            <footer className="mt-12">
              <div className="rounded-card border border-border bg-surface p-6 text-center lift-1">
                <p className="text-body-sm font-semibold text-text">Want a page like this?</p>
                <p className="mx-auto mt-1 max-w-sm text-pretty text-body-sm leading-relaxed text-muted">
                  {name.replace(/^@/, '')} built this on Frequency, a place to gather your people and bring real
                  community back to where you live.
                </p>
                <Link
                  href={BETA_CTA_HREF}
                  className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 text-body-sm font-bold text-on-primary transition-colors hover:bg-primary-hover"
                >
                  {BETA_CTA_LABEL}
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
              </div>
            </footer>
          ) : (
            <footer className="mt-12 text-center">
              <Link href="/" className="text-meta text-subtle transition-colors hover:text-muted">
                Made on Frequency
              </Link>
            </footer>
          )}
        </main>
      </div>
    </div>
  )
}
