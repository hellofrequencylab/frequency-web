'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { storeSpaceImage } from '@/lib/spaces/space-image-store'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug, stageSpaceDomain, activateSpaceDomain, patchSpacePreferences } from '@/lib/spaces/store'
import { preferencesPatch } from '@/lib/spaces/preferences-patch'
import { cancelScheduledPublish, type ScheduleClient } from '@/lib/sites/editor/cancel-schedule'
import { readSiteDomainCandidate, siteDomainReady } from '@/lib/sites/domain-setup'
import { getSpaceCapabilities, spaceCanUseFullWebsite, spaceHasEntitlement } from '@/lib/spaces/entitlements'
import { isValidAccent } from '@/lib/spaces/accent'
import {
  hasPage,
  readPageDoc,
  withPageDoc,
  addPage,
  renamePage,
  removePage,
  reorderPages,
  planAddPage,
  type AddPageReason,
  HOME_SLUG,
  MAX_PROFILE_PAGES,
} from '@/lib/spaces/profile-pages'
import { withProfileData, type ProfileDataPatch } from '@/lib/spaces/profile-data'
import { normalizeSpaceLocation } from '@/lib/spaces/location'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { generateOfferPage } from '@/lib/page-editor/templates/space-offer'
import { OFFER_PAGE_LABEL, OFFER_PAGE_SLUG, firstOfferSeed } from '@/lib/launch/offer-page'
import { parseSiteDomain } from '@/lib/sites/domain'
import { refreshSite } from '@/lib/sites/site-cache'
import { siteDomainServes } from '@/lib/sites/domain-serving'
import { scheduleSpaceEvent } from '@/lib/spaces/space-events'
import { siteSubdomainHost } from '@/lib/sites/host'
import { briefError, log } from '@/lib/log'
import {
  addSiteDomain,
  addSiteSubdomain,
  removeSiteDomain as detachSiteDomain,
  siteDomainStatus,
  vercelDomainsConfigured,
  type DomainStatus,
} from '@/lib/sites/vercel-domains'
import { appOrigin } from '@/lib/sites/host'
import { attachChapterHostFor, attachChapterHosts } from '@/lib/sites/chapter-hosts'
import { DC_RETURN_PATH } from '@/lib/sites/domain-connect/constants'
import { findOneClickConnect, type OneClickConnect } from '@/lib/sites/domain-connect/discovery'
import { signDomainConnectState } from '@/lib/sites/domain-connect/state'
import {
  nextCoverScrimPreferences,
  nextLogoBackdropPreferences,
  type LogoBackdrop,
  nextCoverFocusPreferences,
  type CoverScrim,
} from './preferences'
import {
  nextHeaderCtaPreferences,
  isHeaderCtaFunction,
  isValidCtaUrl,
  type HeaderCtaPreference,
} from '@/lib/spaces/header-cta'
import {
  sanitizeHeroConfig,
  nextHeroPreferences,
  readHeroConfig,
  type HeroConfig,
  type HeroHeight,
  type HeroButtonOrientation,
} from '@/lib/spaces/hero-config'
import { nextSiteHeroPreferences } from '@/lib/spaces/website'
import { asFooterBadgeMode, badgeRemovalHeld, nextFooterBadgePreferences } from '@/lib/sites/site-badge'
import { sandboxRefusal } from '@/lib/spaces/sandbox-guard'
import { paymentHoldWebsiteRefusal } from '@/lib/spaces/payment-hold'

// SPACE PAGE / LAYOUT actions (the operator-composed multi-page profile). An owner / admin / editor
// manages their Space's public pages (cover size, brand accent, and the nav's pages) from
// /spaces/<slug>/manage/layout; block arrangement lives with the grid builder (saveSpaceGridLayout in
// ../../settings/profile/actions.ts). EVERY action RE-RESOLVES the space from the slug and
// RE-GATES caps.canEditProfile server-side, so a non-editor can never rewrite another space's pages
// (the route gate is UX; this is the authority). Staff preview (a janitor who is not an editor) is
// read-only: it has no canEditProfile, so every write below fails closed.
//
// NON-DESTRUCTIVE: each write sends only the preferences keys it changes (coverSize / the pages nav / a
// single branding node) through set_space_preferences (LIVE-2347), so every other key stays as stored. No em dashes (owner copy, CONTENT-VOICE).

/** Authorize the caller as an EDITOR (owner / admin / editor) of `slug`'s space; returns the resolved
 *  space id + its current preferences blob, or null on any miss. Mirrors edit-page/actions.ts's shape
 *  intentionally (kept local so this file is self-contained, not coupled to the editor actions). */
async function authorizeEditor(slug: string): Promise<{
  spaceId: string
  preferences: Record<string, unknown>
  /** Whether the Space may add/manage EXTRA profile pages (the paid multi-page upsell, space_full_website).
   *  DEFAULT-DENY today, so only the one home page is allowed until billing grants the entitlement. */
  canUseFullWebsite: boolean
  /** The Space's plan and its bound domain (spaces.domain), for the Domain section. */
  plan: string | null
  domain: string | null
  /** The Space's raw entitlements, so the Domain section can tell whether the add-on is active. */
  entitlements: unknown
} | null> {
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null
  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) return null
  const caps = await getSpaceCapabilities(space, viewerProfileId)
  if (!caps.canEditProfile) return null // owner / admin / editor (the write authority)
  const asRecord = (v: unknown): Record<string, unknown> =>
    v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
  return {
    spaceId: space.id,
    preferences: asRecord(space.preferences),
    canUseFullWebsite: spaceCanUseFullWebsite(space),
    plan: space.plan ?? null,
    domain: space.domain ?? null,
    entitlements: space.entitlements,
  }
}

/** KEY-SCOPED write of the space's preferences (LIVE-2347): only the top-level keys `next` changes
 *  against the snapshot `before` are sent, through patchSpacePreferences (set_space_preferences), so a
 *  key another console saved after this request read the Space (a Spotlight publish, a website editor
 *  stub, a menu save) is never written back with a stale copy. A multi-key change (a page plus its doc)
 *  lands in ONE call. Nothing changed is a successful no-op. */
async function writePreferences(
  spaceId: string,
  before: Record<string, unknown>,
  next: Record<string, unknown>,
): Promise<boolean> {
  const patch = preferencesPatch(before, next)
  if (Object.keys(patch).length === 0) return true
  return patchSpacePreferences(spaceId, patch)
}

/**
 * Save the Space's CENTRAL BUSINESS INFO (the single source of truth: address, hours, phone, email,
 * website, socials, rating, story). Written to preferences.profileData; every authored block reads it
 * off the shared metadata seam, so this ONE write updates the address / story / links on every block
 * and every surface at once (owner directive: "change it and it changes everywhere"). NON-DESTRUCTIVE:
 * only the profileData node is touched (withProfileData preserves every other key + drops cleared
 * fields). Owner/admin/editor-gated (staff preview fails closed). Returns ActionResult.
 */
export async function setSpaceBusinessInfo(slug: string, patch: ProfileDataPatch): Promise<ActionResult> {
  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')

  const next = withProfileData(auth.preferences, patch)
  if (!(await writePreferences(auth.spaceId, auth.preferences, next))) {
    return fail('Could not save your business info. Try again.')
  }

  // The profile data shows across every public profile route (Home + custom pages + the Spotlight),
  // so revalidate the whole space layout, not just the landing.
  revalidatePath(`/spaces/${slug}`, 'layout')
  refreshSite(slug)
  revalidatePath(`/spaces/${slug}/manage/layout`)
  return ok()
}

/**
 * Set the Space's HEADER (cover) and PROFILE (logo) images. Each is a public URL the operator uploaded
 * through the shared ImageUpload control (or a pasted URL); an empty string CLEARS that image back to
 * the placeholder. Written to the cover_image_url / brand_logo_url COLUMNS (mirrors setSpaceAccent's
 * column write). Owner/admin/editor-gated (staff preview fails closed). Only the provided keys are
 * written, so a caller can update one image without disturbing the other. Returns ActionResult.
 */
export async function setSpaceImages(
  slug: string,
  images: {
    coverImageUrl?: string | null
    coverImageAssetId?: string | null
    brandLogoUrl?: string | null
    brandLogoAssetId?: string | null
  },
): Promise<ActionResult> {
  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')

  const patch: Record<string, unknown> = {}
  if ('coverImageUrl' in images) {
    patch.cover_image_url = images.coverImageUrl?.trim() || null
    patch.cover_image_asset_id = images.coverImageUrl?.trim() ? (images.coverImageAssetId ?? null) : null
  }
  if ('brandLogoUrl' in images) {
    patch.brand_logo_url = images.brandLogoUrl?.trim() || null
    patch.brand_logo_asset_id = images.brandLogoUrl?.trim() ? (images.brandLogoAssetId ?? null) : null
  }
  if (Object.keys(patch).length === 0) return ok()

  const db = createAdminClient() as unknown as {
    from: (t: string) => {
      update: (v: Record<string, unknown>) => { eq: (c: string, val: string) => Promise<{ error: unknown }> }
    }
  }
  const { error } = await db.from('spaces').update(patch).eq('id', auth.spaceId)
  if (error) return fail('Could not save your images. Try again.')

  revalidatePath(`/spaces/${slug}`, 'layout')
  refreshSite(slug)
  revalidatePath(`/spaces/${slug}/manage/layout`)
  return ok()
}

/**
 * Upload a Space HEADER (cover) or PROFILE (logo) image and return its public URL. The operator picks a
 * file in the customize rail; the upload runs SERVER-SIDE with the service role, so it never depends on a
 * live browser storage session (the fragile path that returned "new row violates row-level security
 * policy" when the browser token failed to reach Storage). It writes to a SPACE-scoped path
 * (spaces/<id>/covers|logos/...), so any manager/editor of the space can set it, not just the original
 * uploader, and the object belongs to the space rather than one person's uid prefix. The public bucket
 * serves the returned URL; the caller persists it via setSpaceImages. Owner/admin/editor-gated (staff
 * preview fails closed). Returns the public URL or a plain error.
 */
export async function uploadSpaceImage(
  slug: string,
  kind: 'cover' | 'logo',
  formData: FormData,
): Promise<{ url: string } | { error: string }> {
  if (kind !== 'cover' && kind !== 'logo') return { error: 'Pick an image to upload.' }

  const auth = await authorizeEditor(slug)
  if (!auth) return { error: 'You do not have access to edit this page.' }

  return storeSpaceImage(auth.spaceId, kind, formData)
}

/**
 * Set the Hero cover SCRIM treatment ('none' clean photo · 'shade' dark scrim · 'blend' fade-to-canvas).
 * Owner/admin/editor-gated (staff preview fails closed). Only affects the Hero cover. Returns ActionResult.
 */
export async function setSpaceCoverScrim(slug: string, scrim: CoverScrim): Promise<ActionResult> {
  // Accept every CoverScrim the reader/render supports. 'none' was previously rejected here even though the
  // branding form offers it and preferences.ts renders it, so choosing "None" always failed to persist.
  if (scrim !== 'none' && scrim !== 'shade' && scrim !== 'blend') return fail('Pick a cover style.')

  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')

  const next = nextCoverScrimPreferences(auth.preferences, scrim)
  if (!(await writePreferences(auth.spaceId, auth.preferences, next))) {
    return fail('Could not update the cover style. Try again.')
  }

  revalidatePath(`/spaces/${slug}`)
  refreshSite(slug)
  revalidatePath(`/spaces/${slug}/manage/layout`)
  return ok()
}

/**
 * Set the LOGO BACKDROP — whether the brand logo chip keeps its plate ('plate', the default) or sits
 * bare on the cover ('none', for a mark drawn with a transparent background).
 * Owner/admin/editor-gated (staff preview fails closed). Returns ActionResult.
 */
export async function setSpaceLogoBackdrop(slug: string, backdrop: LogoBackdrop): Promise<ActionResult> {
  // Validated against the same two values the reader and the render accept. The scrim action one block
  // up documents what happens when this list drifts from the form's: "None" was offered, rejected here,
  // and silently never persisted. Two values, both listed, both reachable.
  if (backdrop !== 'plate' && backdrop !== 'none') return fail('Pick a logo backdrop.')

  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')

  const next = nextLogoBackdropPreferences(auth.preferences, backdrop)
  if (!(await writePreferences(auth.spaceId, auth.preferences, next))) {
    return fail('Could not update the logo backdrop. Try again.')
  }

  revalidatePath(`/spaces/${slug}`)
  refreshSite(slug)
  revalidatePath(`/spaces/${slug}/manage/layout`)
  return ok()
}

/**
 * Set the Space HERO cover FOCAL POINT — where the cover image sits inside its cropped hero window, a CSS
 * `object-position` string ("x% y%") chosen with the shared ImageFocalPicker (the SAME control the admin
 * event rail uses). Stored on preferences.coverFocus (read-merge-write so every other preference survives;
 * the centered default is dropped so a plain Space keeps a sparse blob). This is a REPOSITION only — it
 * never touches the hero height or any layout node. Owner/admin/editor-gated (staff preview fails closed).
 * Returns ActionResult.
 */
export async function setSpaceCoverFocus(slug: string, focus: string): Promise<ActionResult> {
  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')

  const next = nextCoverFocusPreferences(auth.preferences, focus)
  if (!(await writePreferences(auth.spaceId, auth.preferences, next))) {
    return fail('Could not update the cover position. Try again.')
  }

  revalidatePath(`/spaces/${slug}`, 'layout')
  refreshSite(slug)
  revalidatePath(`/spaces/${slug}/manage/layout`)
  return ok()
}

/**
 * Set (or clear) the Space's HEADER CTA — the one dominant button on the profile hero. The owner picks
 * either an IN-HOUSE FUNCTION (booking / contact / tickets / donate / join / offerings, each linking to
 * a surface that already exists) with an optional custom label, or a CUSTOM LINK (their own URL + label).
 * Passing a null `pref` CLEARS the override, so the header falls back to the per-type default label + the
 * /book surface. The value is re-validated server-side (a known function key, or a safe http(s)/same-origin
 * URL + a non-empty label), so only a safe override is ever stored to preferences.headerCta. NON-DESTRUCTIVE:
 * only the headerCta node is touched. Owner/admin/editor-gated (staff preview fails closed). Returns
 * ActionResult.
 */
export async function setSpaceHeaderCta(
  slug: string,
  pref: HeaderCtaPreference | null,
): Promise<ActionResult> {
  // Re-validate the override server-side (the action is the authority, not the client form).
  let clean: HeaderCtaPreference | null = null
  if (pref && pref.kind === 'function') {
    if (!isHeaderCtaFunction(pref.function)) return fail('Pick a button action.')
    const label = typeof pref.label === 'string' ? pref.label.trim() : ''
    clean = { kind: 'function', function: pref.function, ...(label ? { label } : {}) }
  } else if (pref && pref.kind === 'custom') {
    const url = typeof pref.url === 'string' ? pref.url.trim() : ''
    const label = typeof pref.label === 'string' ? pref.label.trim() : ''
    if (!label) return fail('Give your button a label.')
    if (!isValidCtaUrl(url)) return fail('Enter a link that starts with https:// or /.')
    clean = { kind: 'custom', url, label }
  } else if (pref !== null) {
    return fail('Pick a button action.')
  }

  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')

  const next = nextHeaderCtaPreferences(auth.preferences, clean)
  if (!(await writePreferences(auth.spaceId, auth.preferences, next))) {
    return fail('Could not update your button. Try again.')
  }

  revalidatePath(`/spaces/${slug}`, 'layout')
  refreshSite(slug)
  revalidatePath(`/spaces/${slug}/manage/layout`)
  return ok()
}

/**
 * Set JUST the hero LOOK (height + button orientation), merged into the existing hero node. This NEVER
 * touches the header CTA — the CTA is owned by the separate "Header button" control (setSpaceHeaderCta),
 * so the two can be edited independently in the Identity & Branding section without clobbering each
 * other. Owner/editor-gated; sanitized to the sparse hero shape.
 */
export async function setSpaceHeroLook(
  slug: string,
  look: { height?: HeroHeight; buttonOrientation?: HeroButtonOrientation },
): Promise<ActionResult> {
  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')

  const current = readHeroConfig(auth.preferences)
  const merged: HeroConfig = {
    ...current,
    ...(look.height !== undefined ? { height: look.height } : {}),
    ...(look.buttonOrientation !== undefined ? { buttonOrientation: look.buttonOrientation } : {}),
  }
  const cleanHero = sanitizeHeroConfig(merged)
  const next = nextHeroPreferences(auth.preferences, cleanHero)
  if (!(await writePreferences(auth.spaceId, auth.preferences, next))) {
    return fail('Could not save. Try again.')
  }

  revalidatePath(`/spaces/${slug}`, 'layout')
  refreshSite(slug)
  revalidatePath(`/spaces/${slug}/manage/layout`)
  return ok()
}

/**
 * Set (or clear) the WEBSITE HERO (preferences.siteHero, LIVE-832, LIVE-865): the website hero's own
 * eyebrow, headline, intro and two buttons, so the website can lead with a marketing line while the Space
 * page header keeps the Space's name (preferences.hero). Blank fields fall back to the Hero settings; all
 * blank removes the node. Sanitized to plain bounded strings and safe links (readSiteHero); only the
 * siteHero node is touched. Owner/admin/editor-gated.
 */
export async function setSiteHero(
  slug: string,
  input: {
    eyebrow?: string
    heading?: string
    tagline?: string
    action?: { label?: string; href?: string }
    secondary?: { label?: string; href?: string }
  },
): Promise<ActionResult> {
  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')

  const str = (v: unknown) => (typeof v === 'string' ? v : undefined)
  const button = (v: unknown) =>
    v && typeof v === 'object' ? { label: str((v as Record<string, unknown>).label), href: str((v as Record<string, unknown>).href) } : undefined
  const next = nextSiteHeroPreferences(auth.preferences, {
    eyebrow: str(input?.eyebrow),
    heading: str(input?.heading),
    tagline: str(input?.tagline),
    action: button(input?.action),
    secondary: button(input?.secondary),
  })
  if (!(await writePreferences(auth.spaceId, auth.preferences, next))) {
    return fail('Could not save your headline. Try again.')
  }

  revalidatePath(`/spaces/${slug}`, 'layout')
  refreshSite(slug)
  revalidatePath(`/spaces/${slug}/manage/layout`)
  return ok()
}

/**
 * Set how the website footer credits Frequency (preferences.siteBadge, LIVE-1117): the Partner badge, a quiet
 * text line, or nothing. "Nothing" is the paid choice (Independent, or the badge removal add-on a Network
 * buys per client site), so it is refused here without it; the page also falls back to the badge on read, so a
 * lapse needs no cleanup. Only the siteBadge key is touched. Owner/admin/editor-gated.
 */
export async function setSiteBadge(slug: string, mode: string): Promise<ActionResult> {
  const chosen = asFooterBadgeMode(mode)
  if (!chosen) return fail('Pick the badge, a text line, or none.')
  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')
  if (chosen === 'none' && !badgeRemovalHeld(auth.plan, auth.entitlements)) {
    return fail('Removing the Frequency credit is a paid option. Ask your Network, or move to Independent.')
  }
  if (!(await writePreferences(auth.spaceId, auth.preferences, nextFooterBadgePreferences(auth.preferences, chosen)))) {
    return fail('Could not save your footer. Try again.')
  }
  revalidatePath(`/spaces/${slug}`, 'layout')
  refreshSite(slug)
  revalidatePath(`/spaces/${slug}/manage/layout`)
  return ok()
}

/**
 * Set (or clear) the Space's BRAND ACCENT: a curated DAWN token NAME or a 6-digit hex the owner picked
 * (ADR-516 D2). The profile shell paints it as the `--color-primary*` family (lib/spaces/accent.ts). An
 * empty string CLEARS the accent (back to the per-role default). The value is re-validated server-side
 * (isValidAccent: an allowlisted token or a strict `#rrggbb`), so only a safe accent is ever stored.
 * Written to the `brand_accent` COLUMN (not preferences); mirrors the basics form's accent write.
 * Owner/admin/editor-gated. Returns ActionResult.
 */
export async function setSpaceAccent(slug: string, token: string): Promise<ActionResult> {
  const trimmed = token.trim()
  // token-ok: example hex shown in validation copy, not a style value
  if (trimmed && !isValidAccent(trimmed)) return fail('Pick a brand color, or enter a hex like #E2912F.')

  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')

  const db = createAdminClient() as unknown as {
    from: (t: string) => {
      update: (v: Record<string, unknown>) => { eq: (c: string, val: string) => Promise<{ error: unknown }> }
    }
  }
  const { error } = await db
    .from('spaces')
    .update({ brand_accent: trimmed || null })
    .eq('id', auth.spaceId)
  if (error) return fail('Could not update the accent. Try again.')

  revalidatePath(`/spaces/${slug}`, 'layout')
  refreshSite(slug)
  revalidatePath(`/spaces/${slug}/manage/layout`)
  return ok()
}

/**
 * Publish or unpublish the Space's EXTERNAL WEBSITE (/sites/<slug>, ADR-508 U4-B), the switch PROG-E10
 * phase 1 brings back. Writes only preferences.websitePublished (a literal boolean, the one value
 * lib/spaces/website.ts readWebsitePublished accepts), preserving every other key. The site renders the
 * same page docs as the profile, so there is nothing else to copy. Owner/admin/editor-gated (staff
 * preview fails closed). Returns ActionResult.
 */
export async function setWebsitePublished(slug: string, published: boolean): Promise<ActionResult> {
  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')
  // LIVE-3782: a practice sandbox's website is preview only. It is never published to a subdomain.
  if (published) {
    const sandbox = await sandboxRefusal(auth.spaceId)
    if (sandbox) return fail(sandbox)
    // LIVE-4962: a Space on a payment hold keeps its website off until it pays.
    const held = paymentHoldWebsiteRefusal(auth.spaceId)
    if (held) return fail(held)
  } else if (!(await cancelScheduledPublish(createAdminClient() as unknown as ScheduleClient, auth.spaceId))) {
    // LIVE-4649: a publish still waiting would put the website back online by itself.
    return fail('Your website is still live. It has a scheduled publish we could not cancel. Try again.')
  }

  const saved = await patchSpacePreferences(auth.spaceId, { websitePublished: published === true })
  if (!saved) return fail('Could not update your website. Try again.')
  // LIVE-2335: counted when the website goes from off to on, never on a repeat or an unpublish.
  if (published === true && auth.preferences.websitePublished !== true) scheduleSpaceEvent('space.website_published', { spaceId: auth.spaceId })

  // Expire the cached site (LIVE-784): its `site:<slug>` tag covers /sites/<slug> and the Space's own
  // domain, so the publish gate is re-decided on the next request either way.
  refreshSite(slug)

  // THE FREE SUBDOMAIN (LIVE-782): attach `<slug>.frequencylocal.com` to the Vercel project so it serves
  // with a certificate. Best effort: addSiteSubdomain never throws, a failure only logs (so the fallback
  // firing is visible) and the publish still succeeds. Nothing comes off on unpublish: the subdomain
  // then serves Coming soon, like every other address of the site.
  const subdomain = published ? siteSubdomainHost(slug) : null
  if (subdomain) {
    try {
      const attached = await addSiteSubdomain(subdomain)
      if (!attached.ok) log.warn('site_subdomain_attach_failed', { slug, host: subdomain, error: attached.error })
    } catch (err) {
      log.warn('site_subdomain_attach_failed', { slug, host: subdomain, error: briefError(err) })
    }
  }

  // A chapter of a Network on its own domain also lives at `<slug>.<that domain>` (lib/sites/chapter-hosts.ts).
  if (published) await attachChapterHostFor(auth.spaceId)

  revalidatePath(`/spaces/${slug}/manage/layout`)
  return ok()
}

// ── THE DOMAIN SECTION actions (PROG-E10, LIVE-743). An owner connects their own domain to their
// website from the Page panel: the domain is stored in spaces.domain (the column getSpaceByDomain reads
// for host routing), attached to the Frequency Vercel project, and the panel shows the DNS records to
// set at the registrar. Editor-gated like every action here, and behind the custom_domain plan gate
// (the same gate getSpaceByDomain enforces when serving the domain).

/** Write spaces.domain for the Space (null clears it). False on a unique-violation or any error. */
async function writeSpaceDomain(spaceId: string, domain: string | null): Promise<'ok' | 'taken' | 'error'> {
  const db = createAdminClient() as unknown as {
    from: (t: string) => {
      update: (v: Record<string, unknown>) => {
        eq: (c: string, val: string) => Promise<{ error: { code?: string } | null }>
      }
    }
  }
  const { error } = await db.from('spaces').update({ domain }).eq('id', spaceId)
  if (!error) return 'ok'
  return error.code === '23505' ? 'taken' : 'error'
}

async function customDomainAllowed(spaceId: string, plan: string | null, entitlements: unknown): Promise<boolean> {
  const [{ featureAllowed }, { featureGatesLive }, { asSpacePlan, addonsHeldBy, spaceHasCustomDomain }] = await Promise.all([
    import('@/lib/pricing/gates'),
    import('@/lib/pricing/settings'),
    import('@/lib/pricing/plans'),
  ])
  const gatesLive = await featureGatesLive()
  if (
    (await featureAllowed('custom_domain', { plan: asSpacePlan(plan) }, { gatesLive })) &&
    // LIVE-821: Business needs the custom domain add-on; Collective and Independent include it.
    (!gatesLive || spaceHasCustomDomain(plan, addonsHeldBy((k) => spaceHasEntitlement({ entitlements }, k))))
  ) {
    return true
  }
  // LIVE-822: a staff comp Space connects a domain at the Collective level. Read only on a refusal.
  const { spaceLimitsWaived } = await import('@/lib/pricing/space-allowance')
  return spaceLimitsWaived(spaceId)
}

/** Stage setup first. Only a fully verified, DNS-ready and secure candidate becomes active. */
export async function connectSiteDomain(slug: string, input: string): Promise<ActionResult<DomainStatus & { domain: string }>> {
  const parsed = parseSiteDomain(input)
  if (!parsed.ok) return fail(parsed.error)
  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')
  const sandbox = await sandboxRefusal(auth.spaceId) // LIVE-3782: no domains in a practice sandbox
  if (sandbox) return fail(sandbox)
  if (!(await customDomainAllowed(auth.spaceId, auth.plan, auth.entitlements))) {
    return fail('Your own domain is an add-on on Business, and it comes with Collective.')
  }
  const domain = parsed.domain
  if (!(await stageSpaceDomain(auth.spaceId, domain))) return fail('Could not save your domain setup. Try again.')
  if (vercelDomainsConfigured()) {
    const added = await addSiteDomain(domain)
    if (!added.ok && added.error === 'in-use') return fail('That domain is already in use on another Vercel account. Remove it there first, then connect it here.')
  }
  // Re-authorize after provider IO; checkSiteDomain resolves the CURRENT staged candidate.
  return checkSiteDomain(slug)
}

/** Re-check the staged candidate. Existing active domains stay live until promotion succeeds. */
export async function checkSiteDomain(slug: string): Promise<ActionResult<DomainStatus & { domain: string }>> {
  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')
  if (!(await customDomainAllowed(auth.spaceId, auth.plan, auth.entitlements))) return fail('Your plan does not include your own domain.')
  const candidate = readSiteDomainCandidate(auth.preferences)
  const domain = candidate ?? auth.domain
  if (!domain) return fail('Connect a domain first.')
  let status = await siteDomainStatus(domain)
  if (!status.attached && vercelDomainsConfigured()) {
    await addSiteDomain(domain)
    status = await siteDomainStatus(domain)
  }
  if (candidate && candidate !== auth.domain && siteDomainReady(status)) {
    // Permission and entitlement can change while DNS/hosting is checked.
    const fresh = await authorizeEditor(slug)
    if (!fresh || fresh.spaceId !== auth.spaceId || !(await customDomainAllowed(fresh.spaceId, fresh.plan, fresh.entitlements))) return fail('You do not have access to activate this domain.')
    const activated = await activateSpaceDomain(fresh.spaceId, candidate, auth.domain)
    if (activated === 'taken') return fail('That domain is already connected to another Space.')
    if (activated !== 'ok') return fail('Your domain setup changed or could not be saved. Check again before activating it.')
    refreshSite(slug)
    revalidatePath(`/hosted/${candidate}`, 'layout')
    revalidatePath(`/spaces/${slug}`, 'layout')
    revalidatePath('/sitemap.xml')
    if (vercelDomainsConfigured()) await attachChapterHosts(auth.spaceId)
  }
  // LIVE-3396: an active, ready domain is Live only when its home page answers. A "not found" left in the
  // cache from before the switch is expired once more and asked again.
  const active = candidate && candidate !== auth.domain ? siteDomainReady(status) : domain === auth.domain
  if (active && siteDomainReady(status) && vercelDomainsConfigured()) {
    let serving = await siteDomainServes(domain)
    if (!serving) {
      revalidatePath(`/hosted/${domain}`, 'layout')
      revalidatePath(`/hosted/${domain}`)
      serving = await siteDomainServes(domain)
    }
    status = { ...status, serving }
  }
  revalidatePath(`/spaces/${slug}/manage/layout`)
  return ok({ domain, ...status })
}

/** Disconnect the Space's domain: detach it from hosting and clear spaces.domain. */
export async function removeSiteDomain(slug: string): Promise<ActionResult> {
  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')
  const candidate = readSiteDomainCandidate(auth.preferences)
  const domain = candidate ?? auth.domain
  if (!domain) return ok()
  if (vercelDomainsConfigured()) {
    const removed = await detachSiteDomain(domain)
    if (!removed.ok) return fail('Could not remove the domain from hosting. Try again.')
  }
  if (candidate && candidate !== auth.domain) {
    if (!(await stageSpaceDomain(auth.spaceId, null))) return fail('Could not clear your domain setup. Try again.')
    revalidatePath(`/spaces/${slug}/manage/layout`)
    return ok()
  }
  if ((await writeSpaceDomain(auth.spaceId, null)) !== 'ok') return fail('Could not remove your domain. Try again.')
  if (!(await stageSpaceDomain(auth.spaceId, null))) return fail('Your domain was removed, but its setup could not be cleared. Try again.')
  // The site's pages cached for the old domain stop serving, and its canonical returns to /sites.
  refreshSite(slug)
  revalidatePath(`/hosted/${auth.domain}`, 'layout')
  revalidatePath(`/spaces/${slug}/manage/layout`)
  return ok()
}

/** Connect automatically (LIVE-780): when the domain's DNS provider has onboarded Frequency's Domain
 *  Connect template, the provider's name and a signed apply URL for the "Connect with <provider>"
 *  button; otherwise { supported: false } and the panel keeps the copy-records steps. Re-gates the
 *  editor role and the custom_domain plan gate exactly as connectSiteDomain does. Never throws. */
export async function domainConnectLink(slug: string): Promise<ActionResult<OneClickConnect>> {
  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')
  const sandbox = await sandboxRefusal(auth.spaceId) // LIVE-3782: no domains in a practice sandbox
  if (sandbox) return fail(sandbox)
  if (!(await customDomainAllowed(auth.spaceId, auth.plan, auth.entitlements))) {
    return fail('Your own domain is an add-on on Business, and it comes with Collective.')
  }
  const domain = readSiteDomainCandidate(auth.preferences) ?? auth.domain
  if (!domain) return fail('Connect a domain first.')

  const state = signDomainConnectState(slug)
  if (!state) return ok({ supported: false })
  const status = await siteDomainStatus(domain)
  if (status.providerIsVercel || (status.attached && status.verified && status.dnsReady)) return ok({ supported: false })
  const ip = status.records.find((r) => r.type === 'A' && r.name === '@')?.value
  const target = status.records.find((r) => r.type === 'CNAME' && r.name === 'www')?.value
  if (!ip || !target) return ok({ supported: false })

  return ok(
    await findOneClickConnect({
      domain,
      variables: { ip, target },
      redirectUri: `${appOrigin()}${DC_RETURN_PATH}`,
      state,
    }),
  )
}

// ── THE NAV MANAGER actions (multi-page model). Create / rename / reorder / delete the operator-defined
// profile pages. Each calls a PURE mutator from profile-pages.ts and writes back only the keys it
// changed (writePreferences, LIVE-2347), re-gating canEditProfile server-side (owner/admin/editor).
// Guardrails from the research: Home is required + non-deletable; a reserved / invalid / duplicate slug
// is rejected with a plain message; the nav is capped at MAX_PROFILE_PAGES. Copy is plain, sentence-case, no em dashes (CONTENT-VOICE §10).

/** Revalidate the surfaces a nav change touches: the whole profile subtree (the nav renders on every
 *  page) + the Page manager. */
function revalidateNav(slug: string): void {
  revalidatePath(`/spaces/${slug}`, 'layout')
  refreshSite(slug)
  revalidatePath(`/spaces/${slug}/manage/layout`)
}

/** Map a rejected AddPagePlan to plain, member-facing copy (CONTENT-VOICE §10, no em dashes). */
function addPageError(reason: AddPageReason): string {
  switch (reason) {
    case 'empty':
      return 'Give your page a name.'
    case 'unsluggable':
      return 'Use letters or numbers in the page name.'
    case 'reserved':
      return 'That name is reserved. Pick a different one.'
    case 'invalid':
      return 'Pick a shorter, simpler page name.'
    case 'duplicate':
      return 'You already have a page with that name.'
    case 'cap':
      return `You can have up to ${MAX_PROFILE_PAGES} pages. Delete one to add another.`
    case 'locked':
      return 'Add more pages with your own website. It comes with the Business plan.'
  }
}

/**
 * Create a new custom profile page from a human LABEL (its slug is derived + validated by the pure
 * planAddPage guardrail). Rejects, with a plain message, an empty / reserved / invalid / duplicate slug,
 * or a nav already at the page cap. On success returns the created slug in `ok(slug)` so the caller can
 * switch to the new page. Owner/admin/editor-gated.
 */
export async function createSpacePage(slug: string, label: string): Promise<ActionResult<string>> {
  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')

  const plan = planAddPage(auth.preferences, label, MAX_PROFILE_PAGES, auth.canUseFullWebsite)
  if (!plan.ok) return fail(addPageError(plan.reason))

  const preferences = addPage(auth.preferences, plan.slug, plan.label, auth.canUseFullWebsite)
  if (!(await writePreferences(auth.spaceId, auth.preferences, preferences))) {
    return fail('Could not add the page. Try again.')
  }
  revalidateNav(slug)
  return ok(plan.slug)
}

/**
 * Start the one-offer page (LIVE-1928): add an "offer" page to the nav and seed its document from the Space's own first
 * offering. Idempotent: an existing offer page is left as it is and its slug returned, so the Setup item can open it again
 * and never overwrites an edit. Rejects with a plain message when the Space has no offering yet or may not add pages.
 * Owner/admin/editor-gated.
 */
export async function startOfferPage(slug: string): Promise<ActionResult<string>> {
  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')
  if (hasPage(auth.preferences, OFFER_PAGE_SLUG) && readPageDoc(auth.preferences, OFFER_PAGE_SLUG)) return ok(OFFER_PAGE_SLUG)

  const seed = firstOfferSeed(auth.preferences)
  if (!seed) return fail('List a product or service first, then come back to make its page.')
  const plan = hasPage(auth.preferences, OFFER_PAGE_SLUG)
    ? ({ ok: true, slug: OFFER_PAGE_SLUG, label: OFFER_PAGE_LABEL } as const)
    : planAddPage(auth.preferences, OFFER_PAGE_LABEL, MAX_PROFILE_PAGES, auth.canUseFullWebsite)
  if (!plan.ok) return fail(addPageError(plan.reason))

  const space = await getVisibleSpaceBySlug(slug, (await getCallerProfile())?.id ?? null)
  const withPage = hasPage(auth.preferences, OFFER_PAGE_SLUG) ? auth.preferences : addPage(auth.preferences, plan.slug, plan.label, auth.canUseFullWebsite)
  const preferences = withPageDoc(withPage, plan.slug, generateOfferPage(space?.name ?? '', seed))
  if (!(await writePreferences(auth.spaceId, auth.preferences, preferences))) return fail('Could not make the page. Try again.')
  revalidateNav(slug)
  return ok(plan.slug)
}

/**
 * Rename any page's nav label (Home included). The slug (and its URL) never changes. A blank label is
 * rejected. Owner/admin/editor-gated.
 */
export async function renameSpacePage(
  slug: string,
  pageSlug: string,
  label: string,
): Promise<ActionResult> {
  const trimmed = label.trim()
  if (!trimmed) return fail('Give your page a name.')

  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')
  if (!hasPage(auth.preferences, pageSlug)) return fail('That page no longer exists.')

  const preferences = renamePage(auth.preferences, pageSlug, trimmed)
  if (!(await writePreferences(auth.spaceId, auth.preferences, preferences))) {
    return fail('Could not rename the page. Try again.')
  }
  revalidateNav(slug)
  return ok()
}

/**
 * Reorder the nav to the given slug order. Home is always pinned first regardless of input (the pure
 * mutator enforces it); unknown slugs are dropped and omitted pages keep their relative order after the
 * listed ones. Owner/admin/editor-gated.
 */
export async function reorderSpacePages(slug: string, order: string[]): Promise<ActionResult> {
  if (!Array.isArray(order)) return fail('That change could not be saved. Try again.')

  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')

  const preferences = reorderPages(auth.preferences, order)
  if (!(await writePreferences(auth.spaceId, auth.preferences, preferences))) {
    return fail('Could not reorder your pages. Try again.')
  }
  revalidateNav(slug)
  return ok()
}

/**
 * Delete a custom profile page and drop its stored doc. Home can NEVER be deleted (the required index);
 * the request fails plainly. Owner/admin/editor-gated.
 */
export async function deleteSpacePage(slug: string, pageSlug: string): Promise<ActionResult> {
  if (pageSlug.trim().toLowerCase() === HOME_SLUG) return fail('Home is your main page and cannot be deleted.')

  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')
  if (!hasPage(auth.preferences, pageSlug)) return fail('That page no longer exists.')

  const preferences = removePage(auth.preferences, pageSlug)
  if (!(await writePreferences(auth.spaceId, auth.preferences, preferences))) {
    return fail('Could not delete the page. Try again.')
  }
  revalidateNav(slug)
  return ok()
}

/**
 * Save WHERE THE SPACE IS, and how precisely it may be published (ADR-1026).
 *
 * Unlike almost every other write in this file, this one touches real COLUMNS rather than a node in
 * the `preferences` blob, because `spaces.geog` is a generated PostGIS point over latitude/longitude
 * and a jsonb key cannot carry a GiST index. Same gate as the rest: the space is re-resolved from the
 * slug and `caps.canEditProfile` is re-checked server-side, so a non-editor can never place a pin on
 * somebody else's Space and staff preview fails closed.
 *
 * 🔴 THE TRUE COORDINATE IS WHAT GETS STORED, EVEN WHEN THE OWNER PICKED 'approximate'. Storing only
 * the coarsened point would be the tidier-looking choice and it breaks the feature: the owner asked
 * to be able to ADJUST the pin, and a pin that re-coarsened itself on every save would drift a little
 * further from the truth each time it was opened. The coarsening therefore happens once, on the READ
 * path that publishes the pin (lib/nearby/map-pins.ts, via lib/maps/approximate.ts). Anything else
 * that reads these columns and publishes them owes the same duty.
 *
 * Clearing the pin (both coordinates null) is how a Space comes OFF the map, and the address fields
 * survive it: the Contact card still wants a street even when the venue does not want a dot.
 */
export async function setSpaceLocation(slug: string, input: unknown): Promise<ActionResult> {
  const auth = await authorizeEditor(slug)
  if (!auth) return fail('You do not have access to edit this page.')

  const location = normalizeSpaceLocation(input)

  const { error } = await createAdminClient()
    .from('spaces')
    .update({
      street: location.street,
      city: location.city,
      region: location.region,
      postal_code: location.postalCode,
      country: location.country,
      latitude: location.latitude,
      longitude: location.longitude,
      location_precision: location.precision,
    })
    .eq('id', auth.spaceId)

  if (error) return fail('Could not save your location. Try again.')

  // The pin feeds the Around You map, and the address feeds every public profile route's Contact
  // card, so both the community surface and the whole space layout have to be refreshed.
  revalidatePath(`/spaces/${slug}`, 'layout')
  refreshSite(slug)
  revalidatePath(`/spaces/${slug}/manage`)
  revalidatePath('/nearby')
  return ok()
}
