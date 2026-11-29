'use client'

import { useCallback, useEffect, useLayoutEffect } from 'react'
import type { RowDef } from '@/lib/entity-blocks/layout'
import type { BlockStyle } from '@/lib/entity-blocks/block-content'
import type { BuilderLayout } from '@/lib/entity-blocks/rows-ops'
import {
  EntityLayoutProvider,
  useProfileLayout,
  type SaveLayout,
} from '@/components/entity-blocks/profile-layout-context'
import { saveSpaceGridLayout } from '@/app/(main)/spaces/[slug]/settings/profile/actions'
import type { NodeLayout } from '@/lib/entity-blocks/node-tree'
import { NodeLayoutProvider, useNodeLayout, type SaveNodeLayout } from '@/components/entity-blocks/node-layout-store'
import { NodeSpaceCanvasEditor, SpaceCanvasEditor } from './space-canvas-editor'
import { SpacePublishFab } from '@/components/entity-blocks/space-publish-fab'

// THE MOUNT for the on-canvas WYSIWYG Space editor (the space analogue of the email EditorPane). It mounts
// the SHARED entity-layout provider with kind 'space' and the SAME owner-gated save the rail arranger uses
// (saveSpaceGridLayout, owner-checked by slug server-side; the store owns the debounce + re-sanitize), seeds
// it with the persisted layout (rows + hidden + content + style) before first paint, then renders the
// two-pane canvas editor. Standalone: it does not depend on the profile-root shell provider, so it is
// additive + reversible (mounting / removing it changes nothing about how the layout persists). No em dashes.

/** Seed the shared store from the persisted layout the INSTANT the mount lands (a layout effect wins the
 *  store's first-seed race), so authored content + style are present before the canvas paints. Degrades to a
 *  plain effect on the server (effects never run there) to avoid the SSR warning. */
const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

function Seeder({
  rows,
  hidden,
  content,
  style,
}: {
  rows: RowDef[]
  hidden: string[]
  content: Record<string, Record<string, unknown>>
  style: Record<string, BlockStyle>
}) {
  const store = useProfileLayout()
  useIsoLayoutEffect(() => {
    if (!store || store.seeded) return
    store.seed(rows, hidden, content, style)
  }, [store, rows, hidden, content, style])
  return null
}

function NodeSeeder({ layout }: { layout: NodeLayout }) {
  const store = useNodeLayout()
  useIsoLayoutEffect(() => {
    if (!store || store.seeded) return
    store.seed(layout)
  }, [store, layout])
  return null
}

export function SpaceCanvasEditorMount({
  slug,
  canPublish = false,
  hasUnpublishedChanges = false,
  profilePublished = true,
  focusBlockId,
  rows,
  hidden = [],
  content = {},
  style = {},
  nodeLayout,
  deviceSettings = false,
}: {
  slug: string
  /** A manager (the publish action fails closed on the same gate). Shows the publish bar. */
  canPublish?: boolean
  /** The saved draft renders differently from what visitors see. */
  hasUnpublishedChanges?: boolean
  /** preferences.profilePublished, seeding the bar's "Visible on network" toggle. */
  profilePublished?: boolean
  /** A block to open selected (the Pages list's Contact row opens the Contact form). */
  focusBlockId?: string
  rows: RowDef[]
  hidden?: string[]
  content?: Record<string, Record<string, unknown>>
  style?: Record<string, BlockStyle>
  /** The stored document as nodes, present only while render_path_space_profile is on (E0 task 12b): the
   *  editor then runs on its own node store and saves the node document. */
  nodeLayout?: NodeLayout
  /** SPACE_PAGE_DEVICE_OVERRIDES is on: the node editor shows its device switcher and notes (PROG-E5D). */
  deviceSettings?: boolean
}) {
  const save = useCallback<SaveLayout>((payload: BuilderLayout) => saveSpaceGridLayout(slug, payload), [slug])
  const saveNodes = useCallback<SaveNodeLayout>(
    (layout) => saveSpaceGridLayout(slug, layout as unknown as BuilderLayout),
    [slug],
  )
  if (nodeLayout) {
    return (
      <NodeLayoutProvider identity={`space:${slug}`} save={saveNodes}>
        <NodeSeeder layout={nodeLayout} />
        <NodeSpaceCanvasEditor key={focusBlockId ?? ''} loomScope={slug} focusBlockId={focusBlockId} deviceSettings={deviceSettings} />
        {canPublish && (
          <SpacePublishFab slug={slug} initialPublished={profilePublished} hasUnpublishedChanges={hasUnpublishedChanges} />
        )}
      </NodeLayoutProvider>
    )
  }
  return (
    <EntityLayoutProvider kind="space" save={save}>
      <Seeder rows={rows} hidden={hidden} content={content} style={style} />
      {/* Every image field + photo slot on this canvas opens the ONE Loom picker, locked to THIS Space's
          library. The slug is UX plumbing: the Loom re-resolves + re-gates the scope server-side. */}
      {/* Keyed by the focus so picking Contact in the Pages list re-opens on the Contact form. */}
      <SpaceCanvasEditor key={focusBlockId ?? ''} loomScope={slug} focusBlockId={focusBlockId} />
      {/* This editor autosaves to the draft, so it carries the same publish bar as the live page (LIVE-842). */}
      {canPublish && (
        <SpacePublishFab slug={slug} initialPublished={profilePublished} hasUnpublishedChanges={hasUnpublishedChanges} />
      )}
    </EntityLayoutProvider>
  )
}
