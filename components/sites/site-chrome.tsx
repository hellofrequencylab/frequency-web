import type { ReactNode } from 'react'
import { HOME_SLUG } from '@/lib/spaces/profile-pages'
import { appOrigin } from '@/lib/sites/host'
import { MENSWORK_SEASON_INFO, type MensworkSeason } from '@/lib/theme/menswork'
import { dateLabel } from '@/lib/sites/menswork-page'
import { HOUSE_CSS } from './house-css'
import { MENSWORK_CSS } from './menswork-css'
import { MENSWORK_PAGE_CSS } from './menswork-page-css'
import { FREQUENCY_PAGE_CSS } from './frequency-page-css'
import { WILDHEART_CSS } from './wildheart-css'
import { NETWORK_CSS } from './network-css'
import { TEMPLE_CSS } from './temple-css'
import { MIDNIGHT_CSS } from './midnight-css'
import { TEMPLE_KIT_CSS } from './temple-kit-css'
import { NETWORK_KIT_CSS } from './network-kit-css'
import { NetworkKitLogo } from './network-kit-logo'
import { NetworkKitBar } from './network-kit-bar'
import { NetworkKitHeaderState } from './network-kit-header-state'
import { DESIGNER_CSS } from './designer-css'
import { FREE_HUMAN_CSS } from './free-human-css'
import { NEW_WORLD_CSS } from './new-world-css'
import { CYBERWITCH_CSS } from './cyberwitch-css'
import { MINDLESS_CSS } from './mindless-css'
import { AIDEN_TYACK_CSS } from './aiden-tyack-css'
import { CRAFTSMAN_CSS } from './craftsman-css'
import { CRAFTSMAN_TAGLINE } from '@/lib/theme/craftsman'
import { JUV_CSS } from './jack-up-the-vibe-css'
import { SHEAR_CSS } from './shear-css'
import { BOUTIQUE_CSS } from './boutique-css'
import { COWORK_CSS } from './cowork-css'
import { CELESTIAL_CSS } from './celestial-css'
import { ALLOY_CSS } from './alloy-css'
import type { AlloyMetalId } from '@/lib/theme/alloy'
import type { CelestialSeason } from '@/lib/theme/celestial'
import { TRAVEL_SITE_SKIN_CSS } from './travel-css'
import { TravelSiteChrome } from './travel-chrome'
import type { TravelChromeState } from '@/lib/sites/travel-chrome'
import { NEW_WORLD_DIALS_CSS } from './new-world-dials-css'
import { SERVICES_SITE_CSS } from './services-css'
import { Clock, Mail, MapPin, Phone } from 'lucide-react'
import { InlineText } from './inline-text'
import { DesignerFooterTop, DesignerUtilityBar, phoneMenuFoot } from './designer-chrome'
import { DesignerHeaderState } from './designer-header-state'
import { FreeHumanBar } from './free-human-bar'
import { FreeHumanFooterTop } from './free-human-footer'
import { FreeHumanGlyph } from './free-human-glyph'
import { FreeHumanLogo } from './free-human-logo'
import { FreeHumanTools } from './free-human-tools'
import { freeHumanNav, FREE_HUMAN_CHROME_COPY, FREE_HUMAN_MOVEMENT_CHROME, isFreeHumanMovement } from '@/lib/sites/free-human-chrome'
import { FREE_HUMAN_PHOTOS } from '@/lib/sites/free-human-photos'
import { MidnightLogo } from './midnight-logo'
import { MidnightBar } from './midnight-bar'
import { MidnightLetterForm } from './midnight-letter-form'
import { TempleKitLogo } from './temple-kit-logo'
import { TempleKitBar } from './temple-kit-bar'
import { TempleKitHeaderState } from './temple-kit-header-state'
import { FreeHumanHeaderState } from './free-human-header-state'
import { TempleKitTools } from './temple-kit-tools'
import { TempleKitLetterForm } from './temple-kit-letter-form'
import { TEMPLE_KIT_CHROME_COPY, templeKitFooterColumns, templeKitLetterParts, templeKitShopHref } from '@/lib/sites/temple-kit-chrome'
import type { NetworkSchemeId } from '@/lib/theme/network'
import { WildheartSubBar } from './wildheart-now-line'
import { WildheartInkDefs, WhLogoMark, WhOrnament } from './wildheart-symbols'
import { sky } from '@/lib/theme/astrology-wheel'
import type { SiteFooter } from '@/lib/sites/site-footer'
import type { FooterBadgeMode } from '@/lib/sites/site-badge'
import { SiteSkinStyle } from './site-skin-style'
import { AidenTyackBar, AidenTyackLogo, AIDEN_TYACK_CHROME_COPY } from './aiden-tyack-chrome'
import { JackUpTheVibeLogo, JUV_CHROME_COPY } from './jack-up-the-vibe-chrome'
import { ShearLogo, ShearFooterBrand, ShearCollectiveFooterBrand, isShearCollective, shearFooterColumns, shearNavLinks, SHEAR_CHROME_COPY } from './shear-chrome'
import { BoutiqueLogo, BoutiqueFooterBrand, boutiqueFooterColumns, boutiqueNavLinks, BOUTIQUE_CHROME_COPY } from './boutique-chrome'
import type { SiteLook } from '@/lib/theme/site-style'
import { HouseHeader, type HouseHeaderLink, type SiteLogoMode } from './house-header'
import { SiteFooterAdmin, type SiteAdminNavLink } from './site-admin-bar'

// THE WEBSITE CHROME, house theme (owner ask 2026-10-07: the "Daniel Tyack Site v4" design is the default
// look of every Space website). A published Space website is the Space's own pages without any Frequency
// app chrome:
//
//   · HEADER (header handoff v5, components/sites/house-header.tsx): a frosted bar, sticky, 12px from the
//     top. The logo slot (round photo plus name by default when the Space has a logo), a one-line menu of
//     the Home sections the Space actually placed (each link labelled with that section's own eyebrow)
//     that scrolls sideways instead of wrapping, and the Space's own header button (its label and target
//     are the owner's, preferences.headerCta). One pill row from 940px; under it the menu takes a second
//     row. A link with `mega` opens a floating panel under the bar. The bar firms up once the page
//     scrolls (a CSS scroll timeline) and fades away when scrolling pauses.
//   · SKIN: a Space on the Menswork page theme gets the Menswork website skin layered over the house CSS
//     (components/sites/menswork-css.ts): the same sections and words in that theme's palette and shapes,
//     with the current season's accent. A skinned site also sets the Space's logo beside its name, drawn
//     as a one-colour mark in the theme's text color (a black line logo reads white on charcoal), a season
//     bar under the header (the season now and the year's four, as the design system's site strip), and a
//     fuller footer: the name, the Space's tagline and the page links.
//   · ADMIN (LIVE-862, reworked by owner asks 2026-10-08, LIVE-869: "Menu should read: Home | The Year |
//     Circles | Calendar | Retreat | About (Blue after this) | ADMIN: Executive Overview"). A skinned
//     website's one menu ends with its admin links (site-admin-bar.tsx) in the theme's blue, on every page,
//     the /admin pages included, and a blue admin section sits above the footer line. The admin pages do
//     the gating.
//   · FOOTER: the copyright line and, at its right end, the "Frequency Partner" badge (SCAN-995, owner ask
//     2026-10-16): a small pill with the bolt mark, drawn in each theme's own style, linking to the
//     Frequency Spaces page. With the copyright suffix, the ONLY mention of Frequency on the site.
//
// Every word comes from the Space. Colors are DAWN tokens, so the Space's brand accent (AccentScope) paints
// the whole site; the faces follow the Space's page theme when it chose one (HOUSE_CSS). Links are
// BASE-relative: `base` is `/sites/<slug>`, or `` on the Space's own domain and its free subdomain.

/** The column a custom page's body sits in. */
export const SITE_CONTAINER = 'mx-auto w-full max-w-[72.5rem] px-5 sm:px-8'

export function siteHref(base: string, pageSlug: string): string {
  if (pageSlug === HOME_SLUG) return base || '/'
  return `${base}/${pageSlug}`
}

/** A header menu item: a plain link, or (with `mega`) a dropdown panel of links and a feature card. */
export type SiteLink = HouseHeaderLink

/** A full website skin: Bold (the Menswork skin), Wildheart, Network or Temple, each with the season now. The
 *  Wildheart skin layers over the house look AND the Frequency page sections (light grounds, DAWN tokens
 *  re-pointed), then draws its own date line under the header (components/sites/wildheart-now-line.tsx).
 *  Network layers the same way and carries its color scheme (lib/theme/network.ts) on the site root. */
interface SiteSkin {
  theme: 'menswork' | 'wildheart' | 'network' | 'network-kit' | 'temple' | 'temple-kit' | 'midnight' | 'designer' | 'free-human' | 'new-world' | 'services' | 'cyberwitch' | 'mindless' | 'aiden-tyack' | 'craftsman' | 'jack-up-the-vibe' | 'travel' | 'shear' | 'boutique' | 'cowork' | 'celestial' | 'alloy'
  season: MensworkSeason
  /** Network and Network Theme Kit: the scheme the owner's accent picked. */
  scheme?: NetworkSchemeId
  /** New World: the register the owner's Register dial picked (Night by default). */
  register?: 'night' | 'day'
  /** Aiden Tyack and Jack Up the Vibe: the accent family the owner's accent is (aidenTyackScheme, juvScheme), written as data-scheme. */
  family?: string
  /** Travel: what its chrome reads off the page it wraps (the header over a photo, the footer's letter link). */
  travel?: TravelChromeState
  /** Celestial: the season whose accent the site wears (null keeps the gilt), and its Parchment or Night register. */
  celestial?: { season: CelestialSeason | null; register: 'day' | 'night' }
  /** Alloy: the metal the owner's accent names (data-ca-metal; Gold writes none). The forge is dark only, so there is no register. */
  alloy?: { metal: AlloyMetalId }
  /** New World and Services: the Type voice, Motion and Images dials (LIVE-1997 schema 2), written as data-type, data-motion and data-image. */
  dials?: { type: string; motion: string; image: string }
}

/** The inline sheet. components/sites/site-skin-css.ts composes the same bytes for the preview-only static file
 *  (site-theme-stylesheet.test.ts pins the two together), so a new skin lands in both. */
export function skinCss(skin: SiteSkin | null, look = ''): string {
  if (!skin) return HOUSE_CSS
  if (skin.theme === 'wildheart') return HOUSE_CSS + FREQUENCY_PAGE_CSS + WILDHEART_CSS
  if (skin.theme === 'network') return HOUSE_CSS + FREQUENCY_PAGE_CSS + NETWORK_CSS
  // The kit's sheet goes AFTER the owner's look sheet, so its shapes follow the --nk-radius-* tokens the axes re-point.
  if (skin.theme === 'network-kit') return HOUSE_CSS + FREQUENCY_PAGE_CSS + look + NETWORK_KIT_CSS
  if (skin.theme === 'temple') return HOUSE_CSS + FREQUENCY_PAGE_CSS + TEMPLE_CSS
  if (skin.theme === 'temple-kit') return HOUSE_CSS + FREQUENCY_PAGE_CSS + TEMPLE_KIT_CSS
  if (skin.theme === 'midnight') return HOUSE_CSS + FREQUENCY_PAGE_CSS + MIDNIGHT_CSS
  if (skin.theme === 'designer') return HOUSE_CSS + FREQUENCY_PAGE_CSS + DESIGNER_CSS
  if (skin.theme === 'free-human') return HOUSE_CSS + FREQUENCY_PAGE_CSS + FREE_HUMAN_CSS
  if (skin.theme === 'new-world') return HOUSE_CSS + FREQUENCY_PAGE_CSS + NEW_WORLD_CSS + NEW_WORLD_DIALS_CSS
  if (skin.theme === 'cyberwitch') return HOUSE_CSS + FREQUENCY_PAGE_CSS + CYBERWITCH_CSS
  if (skin.theme === 'mindless') return HOUSE_CSS + FREQUENCY_PAGE_CSS + MINDLESS_CSS
  if (skin.theme === 'aiden-tyack') return HOUSE_CSS + FREQUENCY_PAGE_CSS + AIDEN_TYACK_CSS
  if (skin.theme === 'craftsman') return HOUSE_CSS + FREQUENCY_PAGE_CSS + CRAFTSMAN_CSS
  if (skin.theme === 'jack-up-the-vibe') return HOUSE_CSS + FREQUENCY_PAGE_CSS + JUV_CSS
  if (skin.theme === 'shear') return HOUSE_CSS + FREQUENCY_PAGE_CSS + SHEAR_CSS
  if (skin.theme === 'boutique') return HOUSE_CSS + FREQUENCY_PAGE_CSS + BOUTIQUE_CSS
  if (skin.theme === 'cowork') return HOUSE_CSS + FREQUENCY_PAGE_CSS + COWORK_CSS
  if (skin.theme === 'celestial') return HOUSE_CSS + FREQUENCY_PAGE_CSS + CELESTIAL_CSS
  if (skin.theme === 'alloy') return HOUSE_CSS + FREQUENCY_PAGE_CSS + ALLOY_CSS
  if (skin.theme === 'services') return HOUSE_CSS + FREQUENCY_PAGE_CSS + SERVICES_SITE_CSS
  if (skin.theme === 'travel') return HOUSE_CSS + FREQUENCY_PAGE_CSS + TRAVEL_SITE_SKIN_CSS
  return HOUSE_CSS + MENSWORK_CSS + MENSWORK_PAGE_CSS
}

export function SiteChrome({
  brandName,
  homeHref,
  links,
  cta,
  themeFonts,
  skin = null,
  themeStylesheet,
  skinCss,
  logoUrl = null,
  logoMode,
  fadeOnPause = true,
  tagline = null,
  showBrandFooter,
  seasonNow = null,
  admin = null,
  look = {},
  member = null,
  tools = null,
  footer = null,
  checkIn = null,
  credit: creditProp = 'badge',
  spaceSlug = null,
  previewMega = null,
  children,
}: {
  brandName: string
  homeHref: string
  /** The header menu, in page order. */
  links: SiteLink[]
  /** The Space's own header button, or null. */
  cta: (SiteLink & { external: boolean }) | null
  /** True when the Space picked a page theme, so its faces replace the house serif and sans. */
  themeFonts: boolean
  /** A full website skin from the Space's page theme (only Menswork has one), with its season. */
  skin?: SiteSkin | null
  /** Preview-only hashed stylesheet (LIVE-1862). Absent in production, which keeps the inline sheet. */
  themeStylesheet?: string
  /** The skin sheet handed in by a browser-only caller (the website editor's canvas, which renders in an iframe
   *  the server never wrote, so SiteSkinStyle has no sheet to reuse there). Absent on every server-rendered page. */
  skinCss?: string
  /** The Space's logo. The house look sets it as a round photo beside the name (or alone, logoMode
   *  'logo'); a skinned site draws it as a one-colour mark beside the name. */
  logoUrl?: string | null
  /** The house header's logo slot: name only, round photo plus name (the default with a logo), or the
   *  logo image alone. */
  logoMode?: SiteLogoMode
  /** The house header fades away when scrolling pauses. */
  fadeOnPause?: boolean
  /** The Space's tagline, printed in a skinned site's footer. */
  tagline?: string | null
  /** Website drafts can author a full footer in any theme. Legacy sites keep their skin default. */
  showBrandFooter?: boolean
  /** A skinned site's season bar detail: the sign module now, its theme as the Space's year page names it,
   *  and the next Circle Night from the Space's own events. On Wildheart, `module` is the next event's
   *  title and `next` its start, for the date line's right-hand side. */
  seasonNow?: { module: string; theme: string | null; next: string | null } | null
  /** The blue admin links ending the menu, and the console link the footer's admin section adds. Only
   *  with a skin. */
  admin?: { menu: SiteAdminNavLink[]; console: string; check?: string } | null
  /** The owner's global styles that differ from the theme's own (siteLookOverrides, ADR-1728). */
  look?: Partial<Pick<SiteLook, 'corners' | 'spacing' | 'header'>>
  /** The reader's own membership in this Space, an island beside the header button (LIVE-699). */
  member?: ReactNode
  /** Tools ahead of the header button (the Network site's search and account cluster). */
  tools?: ReactNode
  /** The Space's own footer columns, line, note and copyright suffix (lib/sites/site-footer.ts), or null
   *  for the skin's default footer. */
  footer?: SiteFooter | null
  /** The "Check in with Frequency" door beside the Partner badge, when the Space runs Regulars (LIVE-944): a
   *  labeled Frequency CTA, the one kind of link back into the app a website carries. Null otherwise. */
  checkIn?: { href: string; line: string } | null
  /** How the footer credits Frequency (LIVE-1117): the Partner badge (default), a quiet text line, or nothing.
   *  Already gated: the page passes 'none' only for a Space that holds badge removal (lib/sites/site-badge.ts). */
  credit?: FooterBadgeMode
  /** The Space's slug, for the footer's letter sign-up (Designer). Null in an editor preview, where the form is inert. */
  spaceSlug?: string | null
  /** The mega menu that starts open (render tests and static previews only). */
  previewMega?: string | null
  children: ReactNode
}) {
  // Travel is the design export's own page (components/sites/travel-chrome.tsx): its header, the page and its footer under the
  // root its kit sheet reads. Day unless the Register dial says Night.
  if (skin?.theme === 'travel')
    return (
      <TravelSiteChrome brandName={brandName} homeHref={homeHref} links={links} cta={cta} night={skin.register === 'night'} state={skin.travel ?? { over: false, letterLink: false }} tagline={tagline} footer={footer} spaceSlug={spaceSlug} look={look} themeStylesheet={themeStylesheet} skinCss={skinCss}>
        {children}
      </TravelSiteChrome>
    )
  const adminLinks = skin ? admin : admin ? { ...admin, menu: admin.menu.filter((l) => l.label === 'Website builder') } : null
  const wild = skin?.theme === 'wildheart'
  // Network keeps the house logo slot (the round badge beside the name); the other skins draw the name alone.
  const net = skin?.theme === 'network'
  // The Network Theme Kit draws its own lockup (accent disc, name, tagline), an announce bar, a wave and an ink footer.
  const nk = skin?.theme === 'network-kit'
  // Temple draws the Space's logo alone as a one-colour seal (the design's arch lockup), in the header and the footer.
  const temple = skin?.theme === 'temple'
  // Midnight draws the ringed moon seal, the name and the Space's tagline as one lockup, in the header and the footer.
  const midnight = skin?.theme === 'midnight'
  // Temple Kit draws the arch-niche mark, the name and the tagline as one lockup, with the announce bar over the header, the bag and
  // account tools beside the button, and the sunk-plaster footer with the letter (components/sites/temple-kit-*.tsx).
  const tk = skin?.theme === 'temple-kit'
  const tkShop = tk ? templeKitShopHref(links) : null
  // Designer draws the Space's logo as a mark beside a quiet name (logo image alone when it has one).
  const designer = skin?.theme === 'designer'
  // Free Human draws the gilt arch lockup, an announce bar, a vellum header with four mega menus and Calendar, the bag and account
  // tools, and the sky footer with the letter (components/sites/free-human-*.tsx).
  const fh = skin?.theme === 'free-human'
  // Services draws the kit's header (ui_kits/site/Chrome.jsx): a full-width ink bar with a glow hairline, the name as a wordmark, the
  // menu in a glass capsule on the right, the phone from the footer's contact column, and the accent button. Over a photo hero it lies
  // on the picture. The footer leads with the closing band, prints contact lines with their icons, and ends on the dim wordmark.
  const sv = skin?.theme === 'services'
  // Aiden Tyack draws the hammers lockup (mark, name, the tracked line under it), the announce band over the header, and the same
  // lockup in the pine footer (components/sites/aiden-tyack-chrome.tsx).
  // Craftsman, its public twin, draws the same chrome with the generic stitched-tag mark (the skin points .at-mark at it) and its own
  // line under the name until the Space writes a tagline.
  const at = skin?.theme === 'aiden-tyack' || skin?.theme === 'craftsman'
  const atTagline = skin?.theme === 'craftsman' ? tagline || CRAFTSMAN_TAGLINE : tagline
  // Jack Up the Vibe draws the emblem lockup (the fork emblem and the name in Orbitron small caps) on a paper bar with the yellow Book
  // button, and closes on the earth footer that leads with the scope line (components/sites/jack-up-the-vibe-chrome.tsx).
  const juv = skin?.theme === 'jack-up-the-vibe'
  // Shear draws the round leaf-wreath mark (ink on Linen, sand on Evening and the forest footer) and closes on the forest footer with the
  // quiet credit line (components/sites/shear-chrome.tsx).
  const shk = skin?.theme === 'shear'
  const shkCollective = shk && isShearCollective(spaceSlug, tagline, links)
  // Boutique, Shear's public twin, draws the Space's name as a wide light wordmark (or its uploaded logo) and closes on the same forest
  // footer with the quiet credit line (components/sites/boutique-chrome.tsx).
  const btq = skin?.theme === 'boutique'
  /** Jack Up the Vibe credits Frequency with the quiet line, never the badge (the design's footer has no badge). */
  const credit: FooterBadgeMode = (juv || shk || btq) && creditProp === 'badge' ? 'line' : creditProp
  // New World's footer is the same kit footer (handoff ui_kits/site/Chrome.jsx SiteFooter): closing line and button, contact lines with
  // their icons, the dim wordmark. Without a closing band of its own it closes on the blurb and the site's own button.
  const kitFoot = sv || skin?.theme === 'new-world'
  const svPhone = sv ? footer?.columns.flatMap((c) => c.links).find((l) => /^tel:/i.test(l.href)) ?? null : null
  const fhShop = fh ? templeKitShopHref(links) : null
  const fhLinks: HouseHeaderLink[] | null = fh ? freeHumanNavLinks(links, homeHref, isFreeHumanMovement(spaceSlug, brandName)) : null
  // Aiden Tyack splits its menu round the lockup (the design's Header): the first three pages on the left, the rest on the right. The
  // name is the way home, so Home leaves the menu; the right-hand pages ride in the tools slot (the phone menu still lists them all).
  const atLinks = at ? links.filter((l) => l.href !== homeHref && !/^home$/i.test(l.label)) : null
  // The Shear skin groups links by the destinations in the published menu.
  const shkLinks: HouseHeaderLink[] | null = skin?.theme === 'shear' ? shearNavLinks(links, homeHref, cta?.href ?? null, shkCollective) : null
  const btqLinks: HouseHeaderLink[] | null = btq ? boutiqueNavLinks(links, homeHref, cta?.href ?? null) : null
  const atRight = atLinks && atLinks.length > 3 ? (
    <span className="at-nav-right">
      {atLinks.slice(3).map((l) => <a key={`${l.href}:${l.label}`} href={l.href} aria-current={l.current ? 'page' : undefined}>{l.label}</a>)}
    </span>
  ) : null
  // The Wildheart header is the handoff's: a fixed bar (the row and the date line under it) with a spacer
  // that reserves its height, so nothing shifts when the date line folds away on scroll.
  const header = (
    <HouseHeader
      brandName={brandName}
      homeHref={homeHref}
      links={fhLinks ?? atLinks ?? btqLinks ?? shkLinks ?? links}
      adminLinks={fh ? null : adminLinks?.menu ?? null}
      adminCheck={fh ? null : adminLinks?.check ?? null}
      cta={at ? null : tk && cta && /^book/i.test(cta.label) ? { ...cta, short: 'Book' } : cta}
      logoUrl={logoUrl}
      logoMode={temple || designer ? (logoUrl ? 'logo' : 'name') : skin && !net ? 'name' : logoMode ?? (logoUrl ? 'avatar' : 'name')}
      skinned={!!skin}
      fadeOnPause={fadeOnPause}
      member={member}
      tools={sv && svPhone ? <a className="sv-head-phone" href={svPhone.href}><Phone size={14} strokeWidth={2} aria-hidden="true" />{svPhone.label}</a> : tk ? <TempleKitTools origin={appOrigin()} slug={spaceSlug ?? ''} shopHref={tkShop} /> : fh ? <FreeHumanTools origin={appOrigin()} slug={spaceSlug ?? ''} shopHref={fhShop} /> : at ? <>{atRight}{tools}</> : tools}
      megaChevron={fh ? <FreeHumanGlyph name="chevron-down" size={14} /> : null}
      defaultMega={fh || shk || btq ? previewMega : null}
      menuFoot={designer ? phoneMenuFoot(footer?.utility ?? null) : null}
      brandMark={sv ? <span className="sv-wordmark" style={{ ['--sv-wm-len' as string]: brandName.length }}>{brandName}</span> : wild ? <WhLogoMark name={brandName} lockup="horizontal" size={46} className="wh-logo-header" /> : midnight ? <MidnightLogo name={brandName} tagline={tagline} /> : nk ? <NetworkKitLogo name={brandName} tagline={tagline} logoUrl={logoUrl} /> : tk ? <TempleKitLogo name={brandName} tagline={tagline ?? TEMPLE_KIT_CHROME_COPY.tagline} logoUrl={logoUrl} /> : fh ? <FreeHumanLogo name={brandName} tagline={tagline ?? (isFreeHumanMovement(spaceSlug, brandName) ? FREE_HUMAN_MOVEMENT_CHROME.tagline : null)} logoUrl={logoUrl} /> : at ? <AidenTyackLogo name={brandName} tagline={atTagline} logoUrl={logoUrl} /> : juv ? <JackUpTheVibeLogo name={brandName} logoUrl={logoUrl} /> : shk ? <ShearLogo name={brandName} logoUrl={logoUrl} /> : btq ? <BoutiqueLogo name={brandName} logoUrl={logoUrl} /> : null}
    />
  )
  const year = new Date().getFullYear()
  const tkColumns = tk ? templeKitFooterColumns(links, null) : []
  const shkColumns = shk ? shearFooterColumns(links, footer?.columns, shkCollective) : []
  const btqColumns = btq ? boutiqueFooterColumns(links, footer?.columns) : []
  const svIcon = (href: string | null, text: string) => {
    const Icon = href && /^tel:/i.test(href) ? Phone : href && /^mailto:/i.test(href) ? Mail : /\d\s*[ap]\b|\d:\d\d|\b(am|pm)\b/i.test(text) ? Clock : MapPin
    return <span className="sv-foot-icon" aria-hidden="true"><Icon size={16} strokeWidth={2} /></span>
  }
  const footerColumn = (col: { title: string; links: { label: string; href: string }[]; lines?: string[] }) => {
    const contact = kitFoot && col.links.some((l) => /^(tel|mailto):/i.test(l.href))
    return (
      <nav key={col.title} aria-label={col.title} className="hs-footer-col">
        <span className="hs-footer-col-title">{col.title}</span>
        {col.links.map((l) => (
          <a key={`${l.href}:${l.label}`} href={l.href}>
            {contact && svIcon(l.href, l.label)}
            {l.label}
          </a>
        ))}
        {kitFoot && col.lines?.map((line) => (
          <span key={line} className="sv-foot-line">
            {contact && svIcon(null, line)}
            {line}
          </span>
        ))}
      </nav>
    )
  }
  return (
    <div
      data-site-root=""
      data-house-site=""
      data-house-fonts={themeFonts ? 'theme' : 'house'}
      data-house-theme={skin?.theme}
      data-th={skin?.theme === 'new-world' || skin?.theme === 'services' || skin?.theme === 'mindless' ? skin.register ?? 'night' : at || juv || shk || btq || skin?.theme === 'cowork' ? skin.register ?? 'day' : undefined}
      data-type={skin?.dials?.type}
      data-motion={skin?.dials?.motion}
      data-image={skin?.dials?.image}
      data-season={net || nk ? undefined : skin?.theme === 'celestial' ? skin.celestial?.season ?? undefined : skin?.season}
      data-theme={skin?.theme === 'celestial' ? (skin.celestial?.register === 'night' ? 'night' : 'parchment') : undefined}
      data-ca-metal={skin?.alloy && skin.alloy.metal !== 'gold' ? skin.alloy.metal : undefined}
      data-scheme={net || nk ? skin?.scheme : at || juv || shk || btq || skin?.theme === 'cowork' ? skin.family : undefined}
      data-sign={skin?.theme === 'wildheart' ? sky(new Date()).sign : undefined}
      data-site-corners={look.corners}
      data-site-spacing={look.spacing}
      data-site-header={look.header}
      className="hs-root"
    >
      {themeStylesheet ? <link rel="stylesheet" href={themeStylesheet} /> : skinCss !== undefined ? <style data-site-skin="">{skinCss}</style> : <SiteSkinStyle theme={skin?.theme} corners={look.corners} spacing={look.spacing} header={look.header} />}
      {designer && <DesignerHeaderState />}
      {nk && <NetworkKitHeaderState />}
      {tk && <TempleKitHeaderState />}
      {fh && <FreeHumanHeaderState />}
      {midnight && <MidnightBar now={new Date()} next={seasonNow?.next ? { title: seasonNow.module, startsAt: seasonNow.next } : null} links={links} utility={footer?.utility ?? null} />}
      {wild && <WildheartInkDefs />}
      {wild ? (
        <>
          <div className="wh-fixed">
            {header}
            <WildheartSubBar next={seasonNow?.next ? { title: seasonNow.module, startsAt: seasonNow.next } : null} />
          </div>
          <div className="wh-fixed-spacer" aria-hidden />
        </>
      ) : designer ? (
        <div className="dz-top">
          {footer?.utility && <DesignerUtilityBar utility={footer.utility} />}
          {header}
        </div>
      ) : nk ? (
        <div className="nk-top">
          <NetworkKitBar next={seasonNow?.next ? { title: seasonNow.module, startsAt: seasonNow.next } : null} links={links} utility={footer?.utility ?? null} />
          {header}
        </div>
      ) : fh ? (
        <div className="fh-top">
          <FreeHumanBar next={seasonNow?.next ? { title: seasonNow.module, startsAt: seasonNow.next } : null} links={links} utility={footer?.utility ?? null} calendarHref={fhLinks?.find((l) => /\bcalendar\b/i.test(l.label))?.href ?? null} />
          {header}
        </div>
      ) : tk ? (
        <div className="tk-top">
          <TempleKitBar next={seasonNow?.next ? { title: seasonNow.module, startsAt: seasonNow.next } : null} links={links} utility={footer?.utility ?? null} />
          {header}
        </div>
      ) : at ? (
        <div className="at-top">
          <AidenTyackBar utility={footer?.utility ?? null} />
          {header}
        </div>
      ) : (
        header
      )}
      {skin?.theme === 'menswork' && <SeasonBar season={skin.season} now={seasonNow} />}

      <main id="top">{children}</main>

      <div className={wild ? 'wh-footer-ground' : temple ? 'tp-footer-ground' : nk ? 'nk-footer-ground' : tk ? 'tk-footer-ground' : at ? 'at-footer-ground' : juv ? 'juv-footer-ground' : shk ? 'shk-footer-ground' : btq ? 'btq-footer-ground' : fh ? 'fh-footer-ground fh-sky fh-flow-t' : undefined} data-footer={nk ? ((showBrandFooter ?? !!skin) ? 'full' : 'minimal') : undefined}>
      {designer && (showBrandFooter ?? !!skin) && <DesignerFooterTop footer={footer} brandName={brandName} homeHref={homeHref} logoUrl={logoUrl ?? null} slug={spaceSlug} />}
      {fh && (showBrandFooter ?? !!skin) && <FreeHumanFooterTop brandName={brandName} homeHref={homeHref} tagline={tagline} logoUrl={logoUrl ?? null} links={links} footer={footer} slug={spaceSlug} />}
      {!designer && !fh && (showBrandFooter ?? !!skin) && (
        <div className="hs-footer-top" data-columns={footer?.columns.length || shkColumns.length || btqColumns.length ? '' : undefined}>
          <div className="hs-footer-brand">
            <a href={homeHref} className="hs-brand">
              {/* A Wildheart footer leads with the mark (the handoff's LogoMark at 170px). */}
              {wild ? (
                <WhLogoMark name={brandName} size={170} className="hs-footer-logo" />
              ) : temple && logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- operator logo on an arbitrary host
                <img src={logoUrl} alt={brandName} className="tp-footer-seal" />
              ) : midnight ? (
                <MidnightLogo name={brandName} tagline={tagline} />
              ) : tk ? (
                <TempleKitLogo name={brandName} tagline={tagline ?? TEMPLE_KIT_CHROME_COPY.tagline} logoUrl={logoUrl} />
              ) : at ? (
                <AidenTyackLogo name={brandName} tagline={atTagline} logoUrl={logoUrl} />
              ) : juv ? (
                <JackUpTheVibeLogo name={brandName} logoUrl={logoUrl} />
              ) : shk ? (
                <ShearLogo name={brandName} logoUrl={logoUrl} />
              ) : btq ? (
                <BoutiqueLogo name={brandName} logoUrl={logoUrl} />
              ) : kitFoot && (footer?.band || !sv) ? (
                <span className="sv-wordmark">{brandName}</span>
              ) : (
                brandName
              )}
            </a>
            {kitFoot && footer?.band ? (
              <>
                <h3 className="sv-display sv-foot-band"><InlineText text={footer.band.title} /></h3>
                {footer.band.ctas.map((c) => (
                  <a key={c.href} className="sv-btn sv-btn--accent" href={c.href}>
                    <span>{c.label}</span>
                  </a>
                ))}
              </>
            ) : (
              <>
                {shkCollective ? <ShearCollectiveFooterBrand /> : shk ? <ShearFooterBrand /> : btq ? <BoutiqueFooterBrand blurb={footer?.blurb ?? tagline ?? null} /> : (tk || at || juv ? footer?.blurb : footer?.blurb ?? tagline) && <p>{footer?.blurb ?? tagline}</p>}
                {kitFoot && !sv && cta && (
                  <a className="sv-btn sv-btn--accent" href={cta.href} {...(cta.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                    <span>{cta.label}</span>
                  </a>
                )}
              </>
            )}
            {tk && <TempleKitLetter slug={spaceSlug ?? null} subscribe={footer?.subscribe ?? null} />}
            {midnight && footer?.subscribe && (
              <div className="mn-footer-subscribe">
                <p className="mn-footer-subscribe-title">{footer.subscribe.title.replace(/\*/g, '')}</p>
                <MidnightLetterForm slug={spaceSlug ?? null} placeholder={footer.subscribe.placeholder} buttonLabel={footer.subscribe.button} successMessage={footer.subscribe.success} />
              </div>
            )}
          </div>
          {shk && shkColumns.length ? (
            shkColumns.map(footerColumn)
          ) : btq && btqColumns.length ? (
            btqColumns.map(footerColumn)
          ) : footer?.columns.length ? (
            footer.columns.map(footerColumn)
          ) : tk && tkColumns.length ? (
            tkColumns.map(footerColumn)
          ) : links.length > 0 ? (
            <nav aria-label={`${brandName} pages`} className="hs-footer-links">
              {links.map((l) => (
                <a key={`${l.href}:${l.label}`} href={l.href}>
                  {l.label}
                </a>
              ))}
            </nav>
          ) : null}
        </div>
      )}
      {kitFoot && (showBrandFooter ?? !!skin) && <div className="sv-foot-mark" aria-hidden="true">{brandName}</div>}
      {adminLinks && <SiteFooterAdmin links={adminLinks.menu} console={adminLinks.console} check={adminLinks.check} />}
      {wild && (
        <div className="hs-footer-ornament">
          <WhOrnament variant="star" />
        </div>
      )}
      <footer className="hs-footer">
        <span>
          {footer?.copyright ?? `© ${year} ${brandName}`}
          {footer?.suffix && (
            <>
              {' · '}
              <a href={PARTNER_HREF()}>{footer.suffix}</a>
            </>
          )}
          {nk && credit !== 'none' && (
            <>
              {' · '}
              <a href={PARTNER_HREF()} className="nk-powered" data-powered-by="">Powered by Frequency</a>
            </>
          )}
          {(tk || fh) && (
            <>
              {[['Privacy', '/privacy'], ['Terms', '/terms'], ['Accessibility', '/accessibility']].map(([label, path]) => (
                <span key={path}>
                  {' · '}
                  <a href={`${appOrigin()}${path}`}>{label}</a>
                </span>
              ))}
            </>
          )}
        </span>
        {footer?.line && <span className="hs-footer-line">{footer.line}</span>}
        {/* Jack Up the Vibe: the scope line closes every page (the design's rule), unless the owner wrote a note of their own. */}
        {footer?.note ? <span className="hs-footer-note">{footer.note}</span> : juv ? <span className="hs-footer-note">{JUV_CHROME_COPY.note}</span> : null}
        {checkIn && <CheckInBadge href={checkIn.href} line={checkIn.line} />}
        {credit === 'badge' && !tk && <PartnerBadge />}
        {((credit === 'line' && !nk) || (credit === 'badge' && (tk || at))) && <PartnerLine label={tk ? TEMPLE_KIT_CHROME_COPY.credit : fh ? FREE_HUMAN_CHROME_COPY.credit : at ? AIDEN_TYACK_CHROME_COPY.credit : juv ? JUV_CHROME_COPY.credit : shk ? SHEAR_CHROME_COPY.credit : btq ? BOUTIQUE_CHROME_COPY.credit : undefined} />}
      </footer>
      </div>
    </div>
  )
}

/** The Free Human header menu in the shape the house header draws: the four mega menus (glyph doors, the lyric, two pictured tiles) then Calendar
 *  with its glyph. Pure data in, server-drawn nodes out (lib/sites/free-human-chrome.ts decides what is in it). */
function freeHumanNavLinks(links: SiteLink[], homeHref: string, own: boolean): HouseHeaderLink[] {
  return freeHumanNav(links, homeHref, (photo) => FREE_HUMAN_PHOTOS[photo]?.avg ?? null, own).map((n): HouseHeaderLink => ({
    href: n.href,
    label: n.label,
    icon: n.glyph ? <FreeHumanGlyph name={n.glyph} size={16} /> : undefined,
    mega: n.mega
      ? {
          lyric: n.mega.lyric,
          links: n.mega.doors.map((d) => ({ label: d.label, desc: d.desc, href: d.href, icon: <span className="fh-door"><FreeHumanGlyph name={d.glyph} size={19} /></span> })),
          tiles: n.mega.tiles,
        }
      : null,
  }))
}

/** Where the badge goes: the Frequency Spaces marketing page, on the app origin. */
const PARTNER_HREF = () => `${appOrigin()}/spaces`

/** The quiet credit for a Space that chose a text line over the badge: plain words, still a labeled Frequency link. */
function PartnerLine({ label = 'Built on Frequency' }: { label?: string }) {
  return (
    <a href={PARTNER_HREF()} className="hs-footer-line" data-partner-line="">
      {label}
    </a>
  )
}

/** The Temple Kit footer's letter: the Space's own sign-up words when it wrote them (a starred phrase is set as the accent), else the
 *  design's. One email field and one button, through the anonymous lead door. */
function TempleKitLetter({ slug, subscribe }: { slug: string | null; subscribe: SiteFooter['subscribe'] }) {
  const L = TEMPLE_KIT_CHROME_COPY.letter
  const parts = subscribe ? templeKitLetterParts(subscribe.title) : [{ text: `${L.title} `, em: false }, { text: L.em, em: true }]
  return (
    <div className="tk-letter">
      <p className="tk-letter-title">
        {parts.map((p, i) => (p.em ? <em key={i}>{p.text}</em> : <span key={i}>{p.text}</span>))}
      </p>
      <TempleKitLetterForm slug={slug} label={L.label} placeholder={subscribe?.placeholder ?? L.placeholder} buttonLabel={subscribe?.button ?? L.button} successMessage={subscribe?.success ?? L.done} />
    </div>
  )
}

/** The "Frequency Partner" badge closing every website footer. The colors, faces and shape come from the
 *  site's theme CSS (`.hs-partner` in house-css.ts and each skin); the mark is drawn in currentColor. */
export function PartnerBadge() {
  return (
    <a href={PARTNER_HREF()} className="hs-partner" data-partner-badge="">
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden focusable="false">
        <path d="M9.2 1 3 9.1h4.3L6.4 15 13 6.6H8.6L9.2 1Z" fill="currentColor" />
      </svg>
      <span>
        Frequency <b>Partner</b>
      </span>
    </a>
  )
}

/** The "Check in with Frequency" door a Regulars Space's website carries (LIVE-944), styled as the Partner
 *  badge so it reads as the same Frequency mark. `line` is what a full card earns, as the title. */
function CheckInBadge({ href, line }: { href: string; line: string }) {
  return (
    <a href={href} className="hs-partner" data-checkin-badge="" title={line}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden focusable="false">
        <path d="M9.2 1 3 9.1h4.3L6.4 15 13 6.6H8.6L9.2 1Z" fill="currentColor" />
      </svg>
      <span>
        Check in with <b>Frequency</b>
      </span>
    </a>
  )
}

const SEASON_ORDER: MensworkSeason[] = ['winter', 'spring', 'summer', 'fall']

/** The Menswork season bar: the season and sign module now, in its accent, the year's four as a chevron
 *  track, and the next Circle Night. */
function SeasonBar({ season, now: detail }: { season: MensworkSeason; now: { module: string; theme: string | null; next: string | null } | null }) {
  const now = MENSWORK_SEASON_INFO[season]
  const next = detail?.next ? dateLabel(detail.next) : null
  return (
    <div className="hs-season">
      <p className="hs-season-now">
        <span>
          {now.name}
          {detail ? ` \u00b7 ${detail.module}` : ''}
        </span>{' '}
        {detail?.theme ?? now.range}
      </p>
      <ol className="hs-season-track" aria-label="The year's seasons">
        {SEASON_ORDER.map((s) => (
          <li key={s} data-season-mark={s} aria-current={s === season ? 'true' : undefined}>
            {MENSWORK_SEASON_INFO[s].name}
          </li>
        ))}
      </ol>
      {next && (
        <p className="hs-season-next">
          <span>Next Circle Night</span> {next.day}
          {next.time ? ` \u00b7 ${next.time}` : ''}
        </p>
      )}
    </div>
  )
}
