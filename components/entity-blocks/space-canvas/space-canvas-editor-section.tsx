import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { parseEntityLayout, resolveRows } from '@/lib/entity-blocks/layout'
import { layoutRendersSame } from '@/lib/entity-blocks/layout-equal'
import { ownerNodeLayout } from '@/lib/entity-blocks/node-seed'
import { renderPathEnabled } from '@/lib/platform-flags'
import { envFlag } from '@/lib/env/string'
import { SpaceCanvasEditorMount } from './space-canvas-editor-mount'

// THE SERVER SECTION that gates + seeds the on-canvas WYSIWYG Space editor. Mirrors OwnerSpaceLayoutPreview's
// read: it resolves the Space, gates on resolveSpaceManageAccess (a non-manager gets nothing, the fail-safe),
// reads the persisted layout off spaces.preferences.profileLayout, resolves it to the freeform rows for the
// space kind, and hands the rows + hidden + authored content + style to the client mount to seed the shared
// store. Additive + reversible: it reads the SAME persisted blob the rail arranger writes, so both editors
// stay in lockstep and nothing about persistence changes.

export async function SpaceCanvasEditorSection({ slug, focusBlockId }: {
  slug: string
  /** A block to open selected (the Pages list's Contact row opens the Contact form). */
  focusBlockId?: string
}) {
  const caller = await getCallerProfile()
  const space = await getVisibleSpaceBySlug(slug, caller?.id ?? null)
  if (!space) return null

  const { canManage, staffViewing } = await resolveSpaceManageAccess(
    space,
    caller?.id ?? null,
    caller?.webRole ?? null,
  )
  // A staff previewer sees the canvas but every write re-gates in its own action (owner-gated by slug); this
  // render gate is UX. A non-manager, non-staff viewer gets nothing.
  if (!canManage && !staffViewing) return null

  // DRAFT / PUBLISH SPLIT: this on-canvas editor seeds from the DRAFT node when one exists, else the
  // PUBLISHED node (`profileLayoutDraft ?? profileLayout`), so it resumes an in-progress draft and its
  // autosave (saveSpaceGridLayout → the draft node) stays in lockstep with the live-page editor. The public
  // visitor render keeps reading `profileLayout` unchanged.
  const prefs = space.preferences
  const prefsObj =
    prefs && typeof prefs === 'object' && !Array.isArray(prefs) ? (prefs as Record<string, unknown>) : null
  const rawLayout = prefsObj ? (prefsObj.profileLayoutDraft ?? prefsObj.profileLayout) : null
  const saved = parseEntityLayout(rawLayout)

  const rows = resolveRows(saved, 'space')
  // render_path_space_profile (E0 task 12b): the editor runs on the node store and saves the node document.
  const nodePath = await renderPathEnabled('space_profile')

  // PUBLISH FROM HERE (LIVE-842). This editor autosaves to the draft node, so without the publish bar an
  // owner could set a photo here and never see it on the page or the website. Same gate as
  // OwnerSpaceLayoutPreview (only a manager can publish); the draft counts as unpublished only when it
  // renders differently from the live node.
  const hasUnpublishedChanges =
    canManage &&
    !!prefsObj &&
    Object.prototype.hasOwnProperty.call(prefsObj, 'profileLayoutDraft') &&
    !layoutRendersSame(prefsObj.profileLayoutDraft ?? null, prefsObj.profileLayout ?? null, 'space')
  const profilePublished = !prefsObj || prefsObj.profilePublished !== false

  return (
    <SpaceCanvasEditorMount
      slug={slug}
      canPublish={canManage}
      hasUnpublishedChanges={hasUnpublishedChanges}
      profilePublished={profilePublished}
      focusBlockId={focusBlockId}
      rows={rows}
      hidden={saved?.hidden ?? []}
      content={saved?.content ?? {}}
      style={saved?.style ?? {}}
      nodeLayout={nodePath ? ownerNodeLayout(saved) : undefined}
      deviceSettings={nodePath && envFlag('SPACE_PAGE_DEVICE_OVERRIDES')}
    />
  )
}
