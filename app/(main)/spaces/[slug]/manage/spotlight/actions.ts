'use server'

// SPACE SPOTLIGHT actions (LIVE-851). The two writes the console Spotlight editor makes: the builder's
// debounced layout save and the publish switch. Both re-resolve the Space by slug, gate FAIL-CLOSED on
// resolveSpaceManageAccess(...).canManage (a staff previewer cannot write), and write ONLY the
// `preferences.spotlight` node through nextSpotlightPreferences, which sanitizes the layout and narrows it
// to Spotlight blocks, so every other preferences key (the Space page, the website) is untouched.
//
// The Spotlight has no draft: its own publish switch is what keeps it off the network, so a save lands on
// the node the public page reads, and the cached page is revalidated. No em dashes (owner copy).
//
// THE OWN LINKS (LIVE-855). Publishing on a plan that takes payments attaches `<slug>.frequencylocal.com` to
// hosting (best effort, as the website's publish does), so `<slug>.frequencylocal.com/spotlight` answers.
// connectSpotlightDomain attaches `spotlight.<domain>` for a Space whose own domain is served. Every save
// also refreshes the cached website (refreshSite), which carries the Spotlight on those hosts.

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug, patchSpacePreferences } from '@/lib/spaces/store'
import { resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { legacySpotlightWriteError, nextSpotlightPreferences, readSpaceSpotlight } from '@/lib/spaces/spotlight'
import { mergeSpaceSpotlight, type SpaceSpotlightPatch } from '@/lib/spaces/spotlight-store'
import { scheduleSpaceEvent } from '@/lib/spaces/space-events'
import { hasNativeNodeStorage } from '@/lib/entity-blocks/legacy-write-guard'
import { renderPathEnabled } from '@/lib/platform-flags'
import { spaceCanTakePayments } from '@/lib/pricing/payments-gate'
import { isSandboxSpace, sandboxRefusal } from '@/lib/spaces/sandbox-guard'
import { takeAboutBody } from '@/lib/spaces/promote-about'
import { refreshSite } from '@/lib/sites/site-cache'
import { siteSubdomainHost } from '@/lib/sites/host'
import { boundSiteDomain } from '@/lib/sites/site-domain'
import { addSiteSubdomain } from '@/lib/sites/vercel-domains'
import { briefError, log } from '@/lib/log'
import type { Space } from '@/lib/spaces/types'
import { readSiteStyle } from '@/lib/theme/site-style'
import { asSpotlightLook, spaceLooksFor, type SpotlightLook } from '@/lib/spotlight/layouts'
import type { BuilderLayout } from '@/lib/entity-blocks/rows-ops'

type SpotlightChange = { published?: boolean; layout?: unknown; native?: boolean; look?: SpotlightLook | null }

const DENIED = 'You do not have permission to edit this space.'

/** The Space, when the caller may manage it, and who the caller is (the actor the database re-checks at the write). */
async function managedSpace(slug: string): Promise<{ space: Space; actorId: string } | { error: string }> {
  const caller = await getCallerProfile()
  const space = await getVisibleSpaceBySlug(slug, caller?.id ?? null)
  if (!space) return { error: 'Space not found.' }
  const { canManage } = await resolveSpaceManageAccess(space, caller?.id ?? null, caller?.webRole)
  if (!canManage) return { error: DENIED }
  if (!caller?.id) return { error: DENIED }
  return { space, actorId: caller.id }
}

/** Attach a host to hosting, logging a failure so the fallback firing is visible. Never throws. */
async function attachHost(host: string, slug: string): Promise<boolean> {
  try {
    const attached = await addSiteSubdomain(host)
    if (!attached.ok) log.warn('spotlight_host_attach_failed', { slug, host, error: attached.error })
    return attached.ok
  } catch (err) {
    log.warn('spotlight_host_attach_failed', { slug, host, error: briefError(err) })
    return false
  }
}

/** Only the fields this change names, in the shape the merge stores. The layout goes through the same sanitizer
 *  and Spotlight narrowing as nextSpotlightPreferences, over an empty base, so nothing stored is sent back. */
function spotlightPatch(change: SpotlightChange): SpaceSpotlightPatch {
  const node = nextSpotlightPreferences({}, change).spotlight as { layout?: unknown }
  return {
    ...(change.published === undefined ? {} : { published: change.published }),
    ...(change.layout === undefined ? {} : { layout: node.layout ?? null }),
    ...(change.look === undefined ? {} : { look: change.look }),
  }
}

async function writeSpotlight(slug: string, change0: SpotlightChange): Promise<{ error?: string; wasPublished?: boolean }> {
  let requested = change0
  const managed = await managedSpace(slug)
  if ('error' in managed) return managed
  const { space } = managed

  // THE SPOTLIGHT'S BRANCH POINT OF render_path_spotlight (ADR-1853). Switched on, a NATIVE node document is
  // stored as nodes; everything else keeps the legacy-write refusal, so a stale type-keyed save can never
  // overwrite stored nodes. Switched off, or on any read error, nothing changes.
  // ONE ABOUT: an About body typed here is the Space's own intro, so it is saved to the Space (below) and
  // lifted out of this page's copy, which would otherwise beat the shared intro everywhere else.
  const about = requested.layout !== undefined ? takeAboutBody(requested.layout) : null
  if (about?.body != null) requested = { ...requested, layout: about.layout }
  const native = requested.layout !== undefined && hasNativeNodeStorage(requested.layout) && (await renderPathEnabled('spotlight'))
  if (requested.layout !== undefined && !native) {
    const refused = legacySpotlightWriteError(requested.layout, space.preferences)
    if (refused) return { error: refused }
  }
  const change: SpotlightChange = { ...requested, native }

  // FIELD-SCOPED WRITE. The publish switch, the layout autosave and the look picker each send only their own
  // field, merged under the row lock, so an autosave from a second tab never undoes an unpublish.
  // The actor goes with the write: the database reads their seat under the same lock as the Space's status, so a
  // seat removed after the gate above writes nothing (migration 20270402050200).
  const merged = await mergeSpaceSpotlight(space.id, spotlightPatch(change), managed.actorId)
  if (merged.status === 'refused') return { error: DENIED }
  if (merged.status === 'failed') return { error: 'Could not save your Spotlight. Try again.' }
  let wasPublished = merged.status === 'written' && merged.wasPublished

  // UNTIL merge_space_spotlight IS APPLIED (migration 20270402050000), the write below stands in for it.
  // KEY-SCOPED WRITE (LIVE-2334). Only the `spotlight` key goes through set_space_preferences, so a save
  // here never writes back a stale copy of any other key (websitePublished, siteStyle, the page builder's
  // nodes). The RPC merges top-level keys only, so the whole `spotlight` node is rebuilt from a fresh read
  // taken just before the write, which keeps the window for two Spotlight saves racing each other short.
  const db = createAdminClient() as unknown as {
    from: (t: string) => {
      select: (c: string) => { eq: (c: string, val: string) => { maybeSingle: () => Promise<{ data: { preferences?: unknown } | null; error: unknown }> } }
      update: (v: Record<string, unknown>) => { eq: (c: string, val: string) => Promise<{ error: unknown }> }
    }
  }
  if (merged.status === 'unavailable') {
    const fresh = await db.from('spaces').select('preferences').eq('id', space.id).maybeSingle()
    const stored = fresh.error || !fresh.data ? space.preferences : fresh.data.preferences
    const current = stored && typeof stored === 'object' && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {}
    wasPublished = readSpaceSpotlight(current).published
    const { spotlight } = nextSpotlightPreferences(current, change)
    if (!(await patchSpacePreferences(space.id, { spotlight }))) return { error: 'Could not save your Spotlight. Try again.' }
  }
  // The About body lives in its own column, written on its own (ADR-246: untyped scoped update).
  if (about?.body != null && about.body !== (space.about ?? '').trim()) {
    const { error } = await db.from('spaces').update({ about: about.body }).eq('id', space.id)
    if (error) return { error: 'Could not save your Spotlight. Try again.' }
  }

  revalidatePath(`/spaces/${space.slug}/spotlight`)
  revalidatePath(`/spaces/${space.slug}/manage/spotlight`)
  if (about?.body != null) revalidatePath(`/spaces/${space.slug}`)
  refreshSite(space.slug)

  // The paid link: `<slug>.frequencylocal.com/spotlight` needs the subdomain on hosting.
  const subdomain = change.published === true ? siteSubdomainHost(space.slug) : null
  // LIVE-3782: a practice sandbox never gets a host (its Spotlight stays on its private Space page).
  if (subdomain && !(await isSandboxSpace(space.id)) && (await spaceCanTakePayments(space.id, { plan: space.plan ?? null }))) await attachHost(subdomain, space.slug)
  return { wasPublished }
}

/** The outcome a browser is told: nothing, or why it failed. */
async function saved(write: Promise<{ error?: string }>): Promise<{ error?: string }> {
  const { error } = await write
  return error ? { error } : {}
}

/** Put the Spotlight on `spotlight.<domain>` for a Space whose own domain is served: attach the host. The
 *  owner then adds one CNAME record at their registrar, which the editor shows. */
export async function connectSpotlightDomain(slug: string): Promise<{ error?: string }> {
  const managed = await managedSpace(slug)
  if ('error' in managed) return managed
  const sandbox = await sandboxRefusal(managed.space.id) // LIVE-3782: no domains in a practice sandbox
  if (sandbox) return { error: sandbox }
  const domain = await boundSiteDomain(managed.space)
  if (!domain) return { error: 'Connect your own domain to your website first.' }
  if (!(await attachHost(`spotlight.${domain}`, managed.space.slug))) {
    return { error: 'Could not connect it just now. Try again in a minute.' }
  }
  return {}
}

/** The builder's debounced save: the working layout, narrowed to a one-column Spotlight on write. */
export async function saveSpaceSpotlightLayout(slug: string, layout: BuilderLayout): Promise<{ error?: string }> {
  return saved(writeSpotlight(slug, { layout }))
}

/** The publish switch: puts the Spotlight on the network, or takes it off. The layout is kept either way. */
export async function setSpaceSpotlightPublished(slug: string, published: boolean): Promise<{ error?: string }> {
  // LIVE-2335: counted on the transition to published only. The write itself says whether the page was live
  // before it, so two tabs publishing at once count one.
  const res = await writeSpotlight(slug, { published: published === true })
  if (res.error) return { error: res.error }
  if (published === true && !res.wasPublished) {
    const managed = await managedSpace(slug)
    if ('space' in managed) scheduleSpaceEvent('space.spotlight_published', { spaceId: managed.space.id })
  }
  return {}
}

/** The look picker: which of the Space theme's whole-page looks the Spotlight wears. `null` puts it back to the theme's
 *  default. A look the Space's theme does not offer is refused, so a stored look always has a layout to draw. */
export async function setSpaceSpotlightLook(slug: string, look: string | null): Promise<{ error?: string }> {
  const managed = await managedSpace(slug)
  if ('error' in managed) return managed
  if (look === null) return saved(writeSpotlight(slug, { look: null }))
  const wanted = asSpotlightLook(look)
  const offered = spaceLooksFor(readSiteStyle(managed.space.preferences).theme)
  if (!wanted || !offered.some((l) => l.look === wanted)) return { error: 'That look is not part of this theme.' }
  return saved(writeSpotlight(slug, { look: wanted }))
}

