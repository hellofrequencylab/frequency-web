'use server'

// CREATE-A-SPACE provisioning (ENTITY-SPACES-BUILD Wave B, Epic 1.6). The one server action the
// create wizard (app/(main)/spaces/new) calls to stand up a brand-new entity Space and seat its
// owner as a Space admin. The server is the authority:
//   1. Gate on an authenticated caller (getMyProfileId).
//   2. Validate the type against the provisionable-types list (isProvisionableType), the slug
//      (isSafeSlug + uniqueness), and the name.
//   3. Resolve the ROOT space's entity_id at runtime (no hardcoded uuid) so the new Space shares
//      the platform money partition.
//   4. Insert the `spaces` row (status 'active', plan 'free', entitlements {}, the default DAWN
//      skin, owner = caller, network_connected true), then seat the caller as an 'admin' member
//      (addSpaceMember).
//   5. Apply the SETUP PRESET (owner ruling 1 of ADR-1294): a capability bundle, chosen in the Spark
//      or derived from the Mode, that leaves the Space's core tools on and the rest off but
//      switchable. Subtractive only, so it can never grant a paid tool. Best-effort and logged.
// On slug collision it returns a friendly fail; on success it redirects the new owner into the
// Space's SETUP walk (/spaces/<slug>/setup, ADR-1733), whose finish lands on the Circles manager, so
// the first screen is seeding and the second is hosting, never the console's command center
// (LIVE-261 amended; ADR-552 Phase 4 still holds for the console itself, no double-hop through
// /settings). A non-console type skips the walk and lands on the Circles manager directly.
// Returns ActionResult on any path that DOESN'T redirect.
//
// `spaces` is not in the generated DB types yet, so the insert/uniqueness read reach the table
// through the untyped admin client (ADR-246), exactly like lib/spaces/membership.ts.

import { HOSTS_BETA_TAG, opensInHostsBeta } from '@/lib/core/launch-dates'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMyProfileId, getCallerProfile } from '@/lib/auth'
import { isStaff } from '@/lib/core/roles'
import { isProvisionableType, DEFAULT_SPACE_SKIN } from '@/lib/spaces/profile-config'
import { addSpaceMember } from '@/lib/spaces/membership'
import { spaceBirthConfig, finishSpaceBirth } from '@/lib/spaces/provision-core'
import { isSafeSlug } from '@/lib/theme/validate'
import { type ActionResult, fail, isError, ok } from '@/lib/action-result'
import { countSpaceTicketsHoldingMoney } from '@/lib/events/deletion'
import { readEveryRow } from '@/lib/audience/read-every-row'
import { hidePostsOfClosedCircles, showPostsAgain } from '@/lib/circles/post-audience'
import { releaseClientSiteForDelete, restoreClientSite } from '@/lib/collective/client-site-billing'
import { proposeAndConfirmCreate } from '@/lib/ai/vera/create-entity'
import { featureGatesLive } from '@/lib/pricing/settings'
import { isPaidSpacePlan, newSpaceNeedsCrew, spaceCreationBlock, type SpaceCreateRefusal } from '@/lib/pricing/space-limits'
import { newSpaceCrewRuleOn } from '@/lib/pricing/billed-crew'
import { BETA_CREW_PAYS_UNTIL, profilePaysForCrew } from '@/lib/pricing/paying-accounts'
import { postCreateLanding } from '@/lib/spaces/setup'
import { startSpaceFromNiche } from '@/lib/spaces/niche-start'
import { resolvePicker } from '@/lib/spaces/space-picker'
import { NEW_SPACE_THEME, isMegaThemeId, withMegaTheme } from '@/lib/theme/mega-theme'
import { parseIntents, parsePlanHint, planWantsBilling } from '@/lib/spaces/create-wizard'
import { recordEngagementEvent } from '@/lib/engagement/events'
import { syncCrewSpaceEntitlements } from '@/lib/pricing/crew-space-sync'
import { spaceHoldingOldSlug } from '@/lib/spaces/slug-history'

/** The fields the create wizard collects. `visibility` defaults to 'network' (discoverable). The
 *  `modeVariant` (the Focus, Space Modes M3) is optional: null resolves to the type's default Focus. */
export interface CreateSpaceInput {
  type: string
  name: string
  slug: string
  brandName?: string | null
  visibility?: 'network' | 'private'
  /** The Focus sub-mode chosen in the "what do you run?" step. Null = the type's default Focus. */
  modeVariant?: string | null
  /**
   * The STARTING SETUP: a capability-bundle id (`SETUP_PRESETS`, lib/pricing/bundles.ts) that shapes
   * which of the Space's tools open switched on. Null / absent / unregistered = derive one from the
   * Mode + Focus (`setupPresetForMode`), and apply none when that pair has no honest preset.
   */
  preset?: string | null
  /** "How did you hear about us?" (LIVE-808). Optional; stored on the Space's preferences as
   *  `heardAbout` and in the audit draft. First-party only, never sent to a pixel. */
  heardAbout?: string | null
  /** The plan the wizard was opened for (`?plan=` from /pricing). A HINT: the Space is always born
   *  free; a paid hint only sends the owner to billing when the setup walk ends. */
  plan?: string | null
  /** The billing period the same button named (`month` / `year`), kept beside the plan so the billing page opens on
   *  it. Absent leaves the billing page's own default. */
  planPeriod?: string | null
  /** What the owner said they want to do here (WIZARD_INTENTS ids, a multi-select, never a niche). Kept on
   *  the Space and in the audit draft, and recorded FIRST-PARTY ONLY: never sent to an ad pixel. */
  intents?: string[]
  /** The niche door the owner came through (`coaches`, `studios`, ...). Kept on the Space as
   *  `preferences.megaTheme.niche` (ADR-1881); an unknown value stores nothing. First-party only. */
  niche?: string | null
  /** The Mega Theme a /themes page named. The new Space is dressed in it once it exists (applyMegaTheme: website,
   *  fonts, accent). An unknown value does nothing. */
  theme?: string | null
  /** The accent the owner picked beside the theme (#rrggbb), from the signed-out builder (lib/create-space/preview-site.ts
   *  kitAccents). Written as the Space's brand colour, which the Space page, its Spotlight and the website all read, before
   *  the theme's default would fill that blank. Anything else writes nothing. */
  accent?: string | null
  /** The picker's other answers (lib/spaces/space-picker.ts, ADR-1883): the one thing people should do, a
   *  feel id, and an optional existing site. Each is re-validated here and an invalid one stores nothing. */
  action?: string | null
  feel?: string | null
  site?: string | null
  /** The one line the owner wrote about what they offer (the Launch Your Business offer, the Spotlight's line). Born as
   *  the Space's tagline, so the Space page, its Spotlight hero and its listing say it from the first minute instead of
   *  sample words. Trimmed and clipped; blank stores nothing. */
  tagline?: string | null
  /** Where they work, as typed in the builder ("Encinitas"). Born as the Space's city; "Online" stores nothing. */
  city?: string | null
  /** The cover picture they picked in the builder, as an absolute https URL of one of our own kit photos (LIVE-3346).
   *  Born as the Space's cover; anything that is not an https URL stores nothing. */
  coverImageUrl?: string | null
  /** The public phone they typed for the contact section (LIVE-3347). Born as the Space's Business Info phone. */
  phone?: string | null
  /** The host's name as they typed it (LIVE-3347). Kept on the Space so its page can introduce them. */
  hostName?: string | null
  /** Hand the new handle back instead of redirecting to setup (LIVE-4210). The pay-first Founder path makes the Space,
   *  then opens its Founding Year checkout on the same page, so it needs the handle and must not leave the page. */
  stayOnPage?: boolean
}

// `spaces` isn't in the generated DB types yet (ADR-246) — reach it through an untyped `from`
// accessor and type the small builder surface these helpers use loosely here.
type SpacesQuery = {
  select: (cols: string) => SpacesQuery
  eq: (col: string, val: string) => SpacesQuery
  insert: (rows: Record<string, unknown>) => SpacesQuery
  maybeSingle: () => Promise<{
    data: { id?: string; entity_id?: string; type?: string; slug?: string; owner_profile_id?: string | null } | null
    error: unknown
  }>
}

function spacesTable(): SpacesQuery {
  const db = createAdminClient() as unknown as { from: (table: string) => SpacesQuery }
  return db.from('spaces')
}

/** The active spaces a profile OWNS (plan only), for the creation-cap gate (ADR-810). Fail-safe to []. */
async function listOwnedSpacePlans(profileId: string): Promise<{ plan: string | null }[]> {
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (c: string, v: string) => { eq: (c: string, v: string) => Promise<{ data: { plan: string | null }[] | null }> }
        }
      }
    }
    const { data } = await db.from('spaces').select('plan').eq('owner_profile_id', profileId).eq('status', 'active')
    return (data ?? []) as { plan: string | null }[]
  } catch {
    return []
  }
}

/** Whether a slug is already taken by any Space (active or not — slugs are globally unique). */
async function slugTaken(slug: string): Promise<boolean> {
  try {
    const { data } = await spacesTable().select('id').eq('slug', slug).maybeSingle()
    // A handle another Space used to have stays theirs, so its old links never land on a new Space (LIVE-3145).
    return !!data || (await spaceHoldingOldSlug(slug)) !== null
  } catch {
    // Fail-closed for safety: if we can't confirm the slug is free, don't claim it.
    return true
  }
}

/** Whether the Space at this handle is the caller's own. An unreadable row is not. */
async function ownsSpaceAt(slug: string, profileId: string): Promise<boolean> {
  try {
    const { data } = await spacesTable().select('owner_profile_id').eq('slug', slug).maybeSingle()
    return data?.owner_profile_id === profileId
  } catch {
    return false
  }
}

/** The root Space's entity_id (the platform money partition), resolved at runtime. Null when the
 *  root row is missing (pre-migration) — provisioning fails cleanly rather than guessing a uuid. */
async function rootEntityId(): Promise<string | null> {
  try {
    const { data } = await spacesTable().select('entity_id').eq('type', 'root').maybeSingle()
    return data?.entity_id ?? null
  } catch {
    return null
  }
}

/**
 * Provision a new entity Space owned by the caller, then seat the caller as a Space admin. On
 * success this REDIRECTS to `postCreateLanding(type, slug)` (lib/spaces/setup.ts): the setup walk at
 * /spaces/<slug>/setup for a Business or Nonprofit Space, the Circles manager for any other type, so
 * it returns nothing on the happy path. Returns an ActionResult error on any guard failure so the
 * wizard can surface it inline.
 */
export async function createSpace(input: CreateSpaceInput): Promise<ActionResult<{ slug: string } | void> | SpaceCreateRefusal> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to create a space.')

  // FUNNEL GATES. Two rules, one read of the Spaces the caller owns:
  //   * THE ONE-SPACE CAP (ADR-810): owning a paid Space unlocks more than one. Gated on
  //     featureGatesLive(), so it bites when the beta grace window ends (ADR-874), not when checkout
  //     opens.
  //   * A NEW SPACE NEEDS CREW (LIVE-2902, R9): OFF since the owner's 2026-12-14 ruling (Spaces stay free, Crew is
  //     support only, LIVE-3812). It now has its own NEW_SPACE_NEEDS_CREW switch, blank by default. When on, after
  //     the beta's last instant (BETA_CREW_PAYS_UNTIL, the one beta end) a new self-serve Space needs the
  //     caller to pay for Crew. Read through profilePaysForCrew, which past the beta is exactly the
  //     billed-Crew predicate (isBilledCrew), never the comp-filled realMembershipTier. It does not wait
  //     on the grace row. An owner of a paid Space passes. Claimed and seeded Spaces never come through
  //     createSpace, and nothing here touches a Space that exists.
  // FAIL-SAFE on the owned read: an error degrades to an empty list, never a false lockout of a paid
  // owner. The Crew read fails closed, like every money read.
  const capLive = await featureGatesLive()
  const requireCrewForNew = newSpaceNeedsCrew({ flagOn: newSpaceCrewRuleOn(), now: new Date(), betaEndsAt: BETA_CREW_PAYS_UNTIL })
  if (capLive || requireCrewForNew) {
    const owned = await listOwnedSpacePlans(profileId)
    const ownsPaidSpace = owned.some((r) => isPaidSpacePlan(r.plan))
    const blocked = spaceCreationBlock({
      ownedSpaceCount: owned.length,
      ownsPaidSpace,
      capLive,
      requireCrewForNew,
      billedCrew: requireCrewForNew && !ownsPaidSpace ? await profilePaysForCrew(profileId) : false,
      // Words the refusal for a member who came from a paid plan's card; never a grant.
      plan: input.plan,
    })
    if (blocked) return blocked.href ? { error: blocked.reason, href: blocked.href } : fail(blocked.reason)
  }

  // Type: only a provisionable type may be provisioned (the canonical list; an unknown / non-
  // provisionable type like `root` is rejected).
  const type = (input.type ?? '').trim()
  if (!isProvisionableType(type)) return fail('Pick a space type from the list.')

  const name = (input.name ?? '').trim()
  if (!name) return fail('Give your space a name.')
  if (name.length > 200) return fail('That name is too long. Keep it under 200 characters.')

  // Slug: lowercase, validated, unique. isSafeSlug also caps length + character set.
  const slug = (input.slug ?? '').trim().toLowerCase()
  if (!isSafeSlug(slug)) {
    return fail('Use a short handle with lowercase letters, numbers, and hyphens only.')
  }
  if (await slugTaken(slug)) {
    // Their own Space at that handle is usually this same form, saved just before the connection dropped. "Try
    // another" would have them make it twice (LIVE-4827).
    if (await ownsSpaceAt(slug, profileId)) return { error: 'You already have a Space at that handle.', href: `/spaces/${slug}` }
    return fail('That handle is already taken. Try another.')
  }

  // Brand name is no longer collected at create (ADR-552 Phase 4): it defaults to the name and is
  // editable later in Basics. A legacy caller may still pass one, so honor it when present.
  const brandName = (input.brandName ?? '').trim() || name
  const visibility = input.visibility === 'private' ? 'private' : 'network'

  // THE SHARED BIRTH (lib/spaces/provision-core.ts), the same two steps the Business Seeder's
  // materializer runs: the validated Focus (an unknown or mismatched variant stores null, which
  // resolves to the type's default Focus in code; Mode is free framing and never touches
  // entitlements), the operator's per-type tool defaults, the directory KIND seed (ADR-887), and the
  // setup preset (owner ruling 1 of ADR-1294; an explicit Spark choice beats the one derived from the
  // Focus, and bundles are subtractive so this can hide a tool and never grant a paid one).
  const birth = await spaceBirthConfig(type, { modeVariant: input.modeVariant, preset: input.preset })
  const modeVariant = birth.modeVariant

  const entityId = await rootEntityId()
  if (!entityId) return fail('Spaces are not ready yet. Try again in a moment.')

  // The source answer (LIVE-808), clipped like the signup one (meta.beta.heard_about). Blank = skipped.
  const heardAbout = (input.heardAbout ?? '').trim().slice(0, 120)
  // The owner's own words from the builder (LIVE-3342): the line they wrote and the town they typed. Never sample text.
  const tagline = (input.tagline ?? '').replace(/\s+/g, ' ').trim().slice(0, 160)
  const cityTyped = (input.city ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
  const city = cityTyped && !/^(online|remote|virtual|anywhere)$/i.test(cityTyped) ? cityTyped : ''
  // The builder's picture and contact answers (LIVE-3346, LIVE-3347): a kit cover, a public phone, the host's name.
  const coverImageUrl = typeof input.coverImageUrl === 'string' && /^https:\/\/\S{1,500}$/.test(input.coverImageUrl) ? input.coverImageUrl : ''
  const phone = typeof input.phone === 'string' && /^[\d\s+()-]{3,30}$/.test(input.phone.trim()) ? input.phone.trim() : ''
  const hostName = (input.hostName ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
  // The plan the wizard was opened for (a HINT, never a grant): kept on the Space so the setup walk
  // can end on its billing page. Free is the default and stores nothing.
  const planIntent = planWantsBilling(input.plan) ? parsePlanHint(input.plan) : null
  const intents = parseIntents(input.intents)
  const picked = resolvePicker({ niche: input.niche, action: input.action, feel: input.feel, site: input.site })
  const seedPreferences: Record<string, unknown> = {
    ...withMegaTheme({}, picked),
    ...(planIntent ? { planIntent } : {}),
    ...(planIntent && (input.planPeriod === 'month' || input.planPeriod === 'year') ? { planPeriod: input.planPeriod } : {}),
    ...(intents.length ? { startingIntents: intents } : {}),
    ...birth.preferences,
    ...(heardAbout ? { heardAbout } : {}),
    // The phone joins the kind the birth seeded (both live in profileData), never replacing it.
    ...(phone ? { profileData: { ...((birth.preferences as { profileData?: Record<string, unknown> }).profileData ?? {}), phone } } : {}),
    ...(hostName ? { hostName } : {}),
  }

  // Insert the Space. status active, plan free, the seeded tool config, the default DAWN skin,
  // owner = caller, ported into the network. brand_name seeds from the chosen brand/name. mode_variant
  // seeds the chosen Focus (null = the type's default Focus, resolved in code); Space Modes M3.
  //
  // THE GOVERNED WRITE (ADR-988, ADR-1249). The member named the Space and tapped Create, so the
  // insert runs as the commit of a proposal this call records, claims and closes out, and the
  // highest-value create on the platform lands in the audit log. The plan-limit gate above is the
  // scoped authority ADR-988 §4 names: the layer records it and does not re-check it. The payload
  // is untouched, and a failed write keeps the line this action always returned.
  const governed = await proposeAndConfirmCreate<string>({
    entity: 'space',
    // The preset rides in the draft so the audit log records the SHAPE the Space was born in, which
    // is the only durable trace of it: a preset is applied and not stored (see below).
    draft: {
      type,
      name,
      slug,
      brandName,
      visibility,
      modeVariant: modeVariant ?? '',
      preset: birth.presetId ?? '',
      heardAbout,
      intents: intents.join(','),
    },
    rationale: 'Space builder: the member named the Space and tapped Create.',
    commit: async () => {
      try {
        const { data, error } = await spacesTable()
          .insert({
            slug,
            name,
            type,
            status: 'active',
            entity_id: entityId,
            skin: DEFAULT_SPACE_SKIN,
            network_connected: true,
            visibility,
            plan: 'free',
            entitlements: birth.entitlements,
            feature_roles: birth.featureRoles,
            owner_profile_id: profileId,
            brand_name: brandName,
            mode_variant: modeVariant,
            ...(tagline ? { tagline } : {}),
            ...(city ? { city } : {}),
            ...(coverImageUrl ? { cover_image_url: coverImageUrl } : {}),
            // The ADR-887 KIND seed and the LIVE-808 source answer (see above); omitted entirely when
            // there is nothing to seed so an unseeded Space keeps a bare row exactly as today.
            ...(Object.keys(seedPreferences).length ? { preferences: seedPreferences } : {}),
          })
          .select('id')
          .maybeSingle()
        if (error || !data?.id) throw new Error('Could not create the space. Try again.')
        return data.id
      } catch {
        throw new Error('Could not create the space. Try again.')
      }
    },
  })
  if ('error' in governed) return fail(governed.error)
  const spaceId = governed.data

  // THE PICKS, FIRST-PARTY ONLY. One ledger row per Space, straight to the engagement ledger and NOT through
  // track(), which mirrors to GA4: what a member wants to do is theirs, and no pixel gets it. Best-effort
  // (analytics must never break a create); the stored `startingIntents` above is the durable copy.
  if (intents.length) {
    void recordEngagementEvent({
      idempotencyKey: `space_create_intents:${spaceId}`,
      source: 'web',
      eventType: 'space_create_intents',
      actorProfileId: profileId,
      context: { spaceId, type, intents, plan: input.plan ?? 'free' },
    }).catch(() => {})
  }

  // THE FUNNEL'S "SPACE CREATED" STEP, FIRST-PARTY ONLY (LIVE-1132). One ledger row per Space with the setup
  // chosen, the plan hint and whether the owner picked Decide later (no goals). Never mirrored to GA4: the
  // door and the goals are the owner's own. Best-effort; the existing Funnels admin reads the ledger.
  void recordEngagementEvent({
    idempotencyKey: `space_created:${spaceId}`,
    source: 'web',
    eventType: 'space_created',
    actorProfileId: profileId,
    context: {
      spaceId,
      type,
      modeVariant: modeVariant ?? null,
      plan: input.plan ?? 'free',
      decideLater: intents.length === 0,
      heardAbout: heardAbout || null,
    },
  }).catch(() => {})

  // No onboarding email at creation (EMAIL-096): the owner is on the page right now, and the daily lifecycle run sends
  // the one day-1 email (lib/marketing/operator-emails.ts OPERATOR_SEND_DAYS).

  // THE CREATOR BETA (owner 2026-12-01): a Space opened while the Creator Beta is open tags its owner. Best-effort and
  // logged; a failed tag never blocks the Space.
  if (opensInHostsBeta(new Date())) {
    const { assignTag } = await import('@/lib/traits/tags')
    await assignTag(profileId, HOSTS_BETA_TAG, { context: { spaceId } }).catch(() => console.error('[createSpace] could not tag the Creator Beta owner'))
  }

  // Seat the owner as a Space admin (an explicit membership row, alongside owner_profile_id).
  await addSpaceMember({ spaceId, profileId, role: 'admin', status: 'active' })

  // APPLY THE PRESET AND SEED THE STARTER PIPELINE, through the shared birth. The bundle writer stays the
  // one writer (it never touches `spaces.plan` or the reserved billing namespace) and nothing stores
  // the preset id: its effect is the switches it wrote, and the audit draft above is the provenance.
  // Best-effort and NOT silent: both a refusal and a throw are logged (AGENTS "every fail-safe needs a
  // gate that notices it fired"), and a stage-seed failure never blocks provisioning.
  await finishSpaceBirth(spaceId, type, birth)
  // The niche door starts the tools only when no explicit choice or Focus already picked a preset (ADR-1882).
  if (!birth.presetId) await startSpaceFromNiche(spaceId, picked.niche)
  // A billed Crew owner's new Space is born with the Crew Space tools (LIVE-2901). After the birth writes
  // above, so their read-modify-write of the entitlements blob cannot drop it. A no-op while
  // CREW_SPACE_TOOLS is off; never throws.
  await syncCrewSpaceEntitlements(profileId)
  // AUTOPILOT (EMAIL-134, owner 2026-12-26): a new Space starts with its event and booking follow-ups, every
  // one in Ask me first, so nothing goes out until the owner says yes. A no-op while SPACE_AUTOPILOT_ENABLED
  // is off; never throws.
  const { provisionAutopilotStarters } = await import('@/lib/spaces/autopilot-provision')
  await provisionAutopilotStarters(spaceId, { createdBy: profileId })
  // The theme the owner chose on /themes dresses the new Space (LIVE-SYS-7). Best-effort and logged: a failed
  // theme write never blocks the Space, and the owner can pick the theme again from the editor.
  // No pick ("Pick later", a door with no theme) starts the Space in New World (LIVE-2058): website, email, Spotlight
  // and the Tide accent. Only an explicit pick also adds the welcome sequence. Neither publishes a website (ADR-2008).
  // Existing Spaces are never touched.
  if (!isMegaThemeId(input.theme)) {
    const { applyMegaTheme } = await import('@/lib/theme/apply-mega-theme')
    const applied = await applyMegaTheme(spaceId, NEW_SPACE_THEME).catch(() => null)
    if (!applied?.ok) console.error('[createSpace] could not start the new space in the default theme')
  } else {
    // Their own accent first: applyMegaTheme fills the brand colour only while it is blank, so the pick must land before it.
    if (typeof input.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(input.accent)) {
      const { fillSpaceBrandAccent } = await import('@/lib/spaces/store')
      if (!(await fillSpaceBrandAccent(spaceId, input.accent).catch(() => false))) console.error('[createSpace] could not write the chosen accent to the new space')
    }
    const { applyMegaTheme } = await import('@/lib/theme/apply-mega-theme')
    const applied = await applyMegaTheme(spaceId, input.theme).catch(() => null)
    if (!applied?.ok) console.error('[createSpace] could not apply the chosen theme to the new space')
    // NO WEBSITE AT BIRTH (owner 2026-12-07, ADR-2008, amends LIVE-1533): a pick dresses the Space and its email and
    // Spotlight; a website goes live only when one is launched on purpose (Launch Your Website, the launch website step,
    // the editor), and then with standard blocks and content (ensureFullBlocks).
    if (applied?.ok) {
      // The Theme Kit welcome: a sequence that links the Space page and the member's Spotlight. Created OFF
      // (the owner turns it on), best-effort like the rest of birth. Space email already wears the theme.
      const { instantiateAutomationTemplate } = await import('@/lib/spaces/automation')
      const welcome = await instantiateAutomationTemplate(spaceId, 'kit-welcome').catch(() => null)
      if (!welcome || 'error' in welcome) console.error('[createSpace] could not add the Theme Kit welcome')
    }
  }

  // THE SPACE PAGE IS BORN WITH ITS BLOCKS (LIVE-3126, owner 2026-12-07): every new Space's own page gets the sections
  // that fit what it is for and the tools its Focus switched on, once the birth steps above have settled them. This
  // never publishes a website: a website goes live only when one is launched on purpose. Logged by the guard on a miss.
  const { ensureSpacePageBlocks } = await import('@/lib/spaces/page-blocks')
  await ensureSpacePageBlocks(spaceId)

  // A networked Space belongs in the public directory from its first minute (LIVE-3350). /discover/spaces is cached
  // for an hour (ISR), so a Space launched at 9:00 was missing from it until about 10:00. Drop that cache now.
  if (visibility === 'network') {
    try {
      revalidatePath('/discover/spaces', 'layout')
      revalidatePath('/spaces')
    } catch {
      /* best-effort: the hourly refresh still lists it */
    }
  }

  // Success: hand the owner to SETUP, then to HOSTING (ADR-1733 amending LIVE-261). This landed
  // on `/manage` until 2026-09-09, the console's command center (revenue, pipeline, contacts), and
  // on `/manage/circles` until 2026-10-12, which the owner read as "it just created it and dumped
  // me in a circle". A person who has owned a Space for four seconds has no story, no logo, no
  // contact details and no offerings, so the first screen is the walk that asks for them
  // (/spaces/<slug>/setup; every step saves through the existing update actions), and its finish
  // is the Circles this Space runs, LIVE-261's end state. The rule lives in `postCreateLanding`:
  // a console type (business / nonprofit) walks setup, any other type lands straight on
  // /manage/circles exactly as before. Hosting is free; the money surfaces are one click away.
  // redirect() throws, so it must sit OUTSIDE any try/catch (Next docs: redirecting.md).
  // The pay-first Founder path (LIVE-4210) asked to stay: it opens the checkout next, then walks setup after paying.
  if (input.stayOnPage) return ok({ slug })
  redirect(postCreateLanding(type, slug))
}

/** Why this Space may not be deleted yet, in one plain paragraph, or null. A read that fails refuses. */
async function spaceDeleteHold(space: { id: string; planSubscriptionId: string | null }): Promise<string | null> {
  const db = createAdminClient()
  const [members, guests, tickets] = await Promise.all([
    db.from('space_memberships').select('id', { count: 'exact', head: true })
      .eq('space_id', space.id).neq('status', 'cancelled').not('stripe_subscription_id', 'is', null),
    db.from('space_guest_memberships').select('id', { count: 'exact', head: true })
      .eq('space_id', space.id).eq('status', 'active').is('claimed_profile_id', null),
    countSpaceTicketsHoldingMoney(space.id),
  ])
  if (members.error || members.count === null || guests.error || guests.count === null || tickets === null) {
    return 'We could not check whether anyone is still paying this Space, so nothing was deleted. Try again in a moment.'
  }
  const first: string[] = []
  if (space.planSubscriptionId) first.push('Cancel this Space\'s plan in Plan and billing, and wait for it to end.')
  if (members.count > 0) first.push(`End ${members.count === 1 ? 'the 1 paid membership' : `the ${members.count} paid memberships`} in Members.`)
  if (guests.count > 0) {
    first.push(`${guests.count === 1 ? '1 person pays' : `${guests.count} people pay`} for a membership bought on your website. Ask them to sign in with the same email and cancel it.`)
  }
  if (tickets > 0) first.push(`Cancel the events with paid tickets, which refunds ${tickets === 1 ? 'the 1 ticket' : `all ${tickets} tickets`}, and wait for the refunds to finish.`)
  return first.length ? `This Space cannot be deleted while people are still paying. ${first.join(' ')}` : null
}

/**
 * Permanently delete a Space AND everything it owns. The server is the authority on BOTH the gate
 * and the cascade:
 *   1. Only the Space OWNER (spaces.owner_profile_id) or platform STAFF (web_role) may delete — a
 *      destructive, owner-grade action, never an editor/admin member one.
 *   2. The ROOT space is never deletable (it holds the platform money partition + every public
 *      community event), so a stray call can't nuke the network.
 *   3. The single `spaces` row delete fans out through ON DELETE CASCADE: every event the space owns
 *      (events.space_id → spaces, CASCADE) goes with it, and each event cascades to its RSVPs,
 *      posts, cohosts, tickets, and media — so "the space and all its events" is one atomic delete.
 *      The space's circles, pages, CRM, members, and email config cascade the same way.
 *   4. It is REFUSED while money is still moving (LIVE-4808): a live plan, a live paid membership, or a paid
 *      ticket to an event still to come. Nothing here cancels or refunds; the refusal names what to end first.
 *
 * Returns `{ error }` so the settings UI (DangerDelete) can surface a failure inline; on success it
 * returns `{}` and the caller redirects to /spaces (the deleted slug no longer resolves).
 */
export async function deleteSpace(spaceId: string): Promise<{ error?: string }> {
  const id = (spaceId ?? '').trim()
  if (!id) return { error: 'Missing the space to delete.' }

  const caller = await getCallerProfile()
  if (!caller?.id) return { error: 'Sign in to delete a space.' }

  // Load the space's owner + type for the gate, and the two billing links the delete has to settle first.
  const { data: space, error: loadError } = await createAdminClient()
    .from('spaces')
    .select('id, type, owner_profile_id, stripe_subscription_id, reseller_network_id')
    .eq('id', id)
    .maybeSingle()
  if (loadError) return { error: 'Could not load that space. Try again.' }
  if (!space?.id) return { error: 'That space no longer exists.' }

  // The root space is the platform partition — never deletable.
  if (space.type === 'root') return { error: 'The root space cannot be deleted.' }

  // Owner OR platform staff only. An editor/admin member of the space cannot delete it.
  const isOwner = !!space.owner_profile_id && space.owner_profile_id === caller.id
  if (!isOwner && !isStaff(caller.webRole)) {
    return { error: 'Only the space owner can delete it.' }
  }

  // MONEY STILL MOVING (LIVE-4808). The rows that link this Space to its Stripe subscriptions and tickets cascade
  // away with it, so deleting first would leave people paying for something that no longer exists.
  const hold = await spaceDeleteHold({ id, planSubscriptionId: space.stripe_subscription_id })
  if (hold) return { error: hold }

  // The Space's Circles cascade away too, so their members-only posts are hidden first (LIVE-4622).
  const db = createAdminClient()
  const circles = await readEveryRow('Circles of this Space', () => db.from('circles').select('id').eq('space_id', id)).catch(() => null)
  const hidden = circles && (await hidePostsOfClosedCircles(db, circles.map((c) => String(c.id)), caller.id))
  if (!hidden) return { error: 'We could not keep this Space\'s private Circle posts private, so nothing was deleted. Try again in a moment.' }

  // A client website is a line on its Network's bill. Take it off before the row goes.
  const networkId = space.reseller_network_id
  if (networkId) {
    const released = await releaseClientSiteForDelete(networkId, id)
    if (isError(released)) {
      await showPostsAgain(db, hidden)
      return { error: released.error }
    }
  }

  // One atomic delete; ON DELETE CASCADE removes the events, members, circles, pages, and CRM the
  // space owns.
  const { error } = await db.from('spaces').delete().eq('id', id)
  if (error) {
    await showPostsAgain(db, hidden)
    if (networkId) await restoreClientSite(networkId, id)
    return { error: 'Could not delete the space. Try again.' }
  }

  // Drop cached views that listed the space or its events.
  revalidatePath('/spaces')
  revalidatePath('/events')
  return {}
}
