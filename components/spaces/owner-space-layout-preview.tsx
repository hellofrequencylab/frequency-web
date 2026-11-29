import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { getSpaceContentData } from '@/lib/spaces/content-data'
import { defaultPrimaryCtaLabel } from '@/lib/spaces/profile-config'
import { loadSpaceAuthoredContent } from '@/lib/spaces/page-doc'
import { withEffectiveDataContent } from '@/lib/spaces/effective-block-content'
import { toProfileContext } from '@/lib/spaces/profile-modules'
import { parseEntityLayout, resolveRows } from '@/lib/entity-blocks/layout'
import { renderSpaceBlockNodes } from '@/components/widgets/space-profile/space-profile-modules'
import { LiveProfileGrid } from '@/components/entity-blocks/live-profile-grid'
import { LiveNodeGrid } from '@/components/entity-blocks/live-node-grid'
import { ownerNodeLayout } from '@/lib/entity-blocks/node-seed'
import { renderPathEnabled } from '@/lib/platform-flags'
import { envFlag } from '@/lib/env/string'
import { SpaceProfileEditorEntry } from './space-profile-editor-entry'
import { readModuleMenuPrefs } from '@/lib/spaces/module-menu'

// THE OWNER'S LIVE SPACE PAGE PREVIEW (ADR-516 Phase D — the space mirror of OwnerProfileLayoutPreview).
// On a Space profile ROOT, for a viewer who can manage it, this renders the space's entity-grid layout
// through the LiveProfileGrid, seeded from the persisted rows. Every candidate space block is rendered
// ONCE here, server-side, into a keyed node map; the client grid arranges those nodes by the shared
// space-layout store, so the in-rail Space builder's edits repaint this region INSTANTLY (no round-trip)
// and, on the next visit, the debounced save has reconciled the server truth.
//
// This is the WYSIWYG surface the builder edits (the same-route slide-over sits over it). FAIL-SAFE: a
// non-manager gets nothing here (the visitor render stays the plain SpaceProfileModules), and with no
// space-layout store mounted the grid falls straight back to the persisted server layout.

/** JSON with object keys sorted at every depth, so two logically identical layouts compare equal
 *  regardless of the order their keys happen to be serialised in. */
function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  )
}

export async function OwnerSpaceLayoutPreview({ slug }: { slug: string }) {
  const caller = await getCallerProfile()
  const space = await getVisibleSpaceBySlug(slug, caller?.id ?? null)
  if (!space) return null

  const { canManage, staffViewing } = await resolveSpaceManageAccess(
    space,
    caller?.id ?? null,
    caller?.webRole ?? null,
  )
  if (!canManage && !staffViewing) return null

  const context = toProfileContext(space)

  // The SAME identity/profile inputs the live render feeds getSpaceContentData, so the preview shows the
  // operator's real content (not editor placeholders). One request-cached pass, no N+1.
  const data = await getSpaceContentData(context.id, {
    name: context.brandName,
    type: context.type,
    logoUrl: context.logoUrl,
    coverUrl: context.coverUrl,
    tagline: context.tagline,
    primaryCta: { label: defaultPrimaryCtaLabel(context.type), href: `/spaces/${context.slug}/book` },
    slug: context.slug,
    profile: context.profile,
  })
  const authored = await loadSpaceAuthoredContent(context.preferences, context.brandName)

  // DRAFT / PUBLISH SPLIT: the owner's live-page EDITOR seeds from the DRAFT node when one exists, else the
  // PUBLISHED node (`profileLayoutDraft ?? profileLayout`) — so the owner resumes an in-progress draft while
  // editing, and autosave writes only the draft. The PUBLIC visitor render (the non-owner branch of
  // (profile)/page.tsx) still reads `profileLayout`, so what the network sees does not change until publish.
  const prefs = space.preferences
  const prefsObj =
    prefs && typeof prefs === 'object' && !Array.isArray(prefs) ? (prefs as Record<string, unknown>) : null
  const rawLayout = prefsObj ? (prefsObj.profileLayoutDraft ?? prefsObj.profileLayout) : null
  const saved = parseEntityLayout(rawLayout)

  // UNPUBLISHED CHANGES (owner report, 2026-07-29): "I changed events to the card view, but they are
  // not showing up as cards on the public page."
  //
  // Nothing was broken. The owner was looking at their DRAFT (this component) and comparing it to the
  // PUBLISHED render every visitor sees, and the two genuinely differed because the draft had never
  // been published. The split is correct and worth keeping — what was missing is any way to TELL. The
  // owner's own page looked like the finished thing, so "it is not live" was indistinguishable from
  // "it is broken", and the only Publish affordance is gated on the admin rail being open.
  //
  // Compared on the RAW nodes, not the parsed ones: parseEntityLayout normalises and would report two
  // materially different arrangements as equal once they round-trip to the same shape.
  //
  // GATED ON canManage, NOT on canManage||staffViewing, matching publishSpaceProfileLayout which
  // fails closed on canManage (settings/profile/actions.ts). A control that cannot work is worse
  // than no control.
  //
  // ⚠️ The case this defends against is currently UNREACHABLE, and an earlier version of this
  // comment wrongly implied otherwise. A janitor resolves to STAFF_CAPABILITIES with isAdmin true
  // (lib/spaces/entitlements.ts), so canEditProfile is true and they read as canManage, never as
  // staffViewing — they DO get the publish bar and publishing DOES work for them. That is the
  // designed behaviour ("full operator authority over the content"), not a leak. The gate stays
  // because it is the correct expression of the rule and would matter the day a read-only staff
  // tier exists.
  //
  // ⚠️ CANONICAL compare, not raw JSON.stringify. stringify is key-ORDER sensitive, so an owner who
  // made an edit and then undid it could round-trip to a logically identical layout with a
  // different key order and stay permanently "unpublished" — arming a beforeunload prompt on their
  // own Space forever, with no way to clear it but publishing a no-op. Sorting keys makes the
  // comparison mean what it says.
  const hasUnpublishedChanges =
    canManage &&
    !!prefsObj &&
    Object.prototype.hasOwnProperty.call(prefsObj, 'profileLayoutDraft') &&
    canonicalJson(prefsObj.profileLayoutDraft ?? null) !== canonicalJson(prefsObj.profileLayout ?? null)

  // The draft/published VISIBILITY flag (preferences.profilePublished) seeds the publish bar's "Visible on
  // network" toggle. Defaults TRUE when absent, so a Space that predates the flag is never shown as hidden.
  const profilePublished = !prefsObj || prefsObj.profilePublished !== false

  const nodePath = await renderPathEnabled('space_profile')
  const nodes = renderSpaceBlockNodes(context, data, authored, saved)
  const rows = resolveRows(saved, 'space')
  const hidden = saved?.hidden ?? []

  // BUG FIX (empty editor fields): seed the shared store with the EFFECTIVE data-block content, not the raw
  // authored bag. The About / Story editors bind to this bag, so pre-filling each block's eyebrow / title /
  // body from the same central data the live render falls back to (data.aboutShort / data.profile.about, plus
  // the block's default header) makes every editor open showing the section's CURRENT content. This changes
  // only what the FIELDS show: the live DATA-block render reads its server node, and seeding schedules no
  // save, so nothing is written until the operator actually edits (effective-block-content.ts).
  const seedContent = withEffectiveDataContent(saved?.content, data)

  // The on-page photo popup is Loom-only (owner directive): the grid derives the Loom scope from `spaceSlug`
  // below, and the Loom's own actions re-gate every read + write, so this preview injects no upload path.

  // The page is the LIVE RESULT only (ADR-542 revised): no editing chrome here. The owner arranges the page
  // in the sidebar (SpacePageBuilder) and this preview repaints through the shared store.
  // NOTE: no extra right gutter here. The shell already spaces the content from the community/admin rail
  // (app-shell `lg:gap-10` + the rail column's `lg:ml-3`); an added `pr-*` here DOUBLE-counted it and left a
  // dead vertical strip between the arranged page and the rail (owner report). The owner preview now fills the
  // same width the visitor render does, so no content-less margin. `@container/profile` stays (grid queries).
  return (
    <div className="@container/profile">
      <SpaceProfileEditorEntry slug={space.slug} spaceId={space.id} spaceType={space.type} moduleMenu={readModuleMenuPrefs(space.preferences)} />
      {nodePath ? (
        // render_path_space_profile (E0 task 12b): the node grid, so two Text blocks are two blocks. The
        // rail's SpacePageBuilderSwitch reads the same flag and mounts the node page builder to match.
        <LiveNodeGrid
          nodes={nodes}
          initialLayout={ownerNodeLayout(saved, seedContent)}
          spaceSlug={context.slug}
          profilePublished={profilePublished}
          hasUnpublishedChanges={hasUnpublishedChanges}
          deviceSettings={envFlag('SPACE_PAGE_DEVICE_OVERRIDES')}
        />
      ) : (
        <LiveProfileGrid
          nodes={nodes}
          initialRows={rows}
          initialHidden={hidden}
          initialContent={seedContent}
          initialStyle={saved?.style ?? {}}
          spaceSlug={context.slug}
          profilePublished={profilePublished}
          hasUnpublishedChanges={hasUnpublishedChanges}
        />
      )}
    </div>
  )
}
