import { Suspense } from 'react'
import { getSpaceContentData, type SpaceContentData } from '@/lib/spaces/content-data'
import { defaultPrimaryCtaLabel } from '@/lib/spaces/profile-config'
import type { ProfileBlockId } from '@/lib/entity-blocks/space-profile'
import { resolveSpaceAuthoredContent } from '@/lib/spaces/authored-content'
import { loadSpaceAuthoredContent } from '@/lib/spaces/page-doc'
import { type SpaceProfileContext } from '@/lib/spaces/profile-modules'
import { effectiveProfileLayout } from '@/lib/spaces/profile-layout'
import type { EntityLayout } from '@/lib/entity-blocks/layout'
import type { BlockNode } from '@/lib/entity-blocks/node-tree'
import { resolveNodeRowsFor } from '@/lib/entity-blocks/node-ops'
import {
  resolveDataHeader,
  pickerSelection,
  isFeatureDataSource,
  featureSource,
  decodeLegacyEntities,
} from '@/lib/entity-blocks/block-content'
import { resolveFeatureSourceItems } from '@/lib/entity-blocks/block-data-sources'
import { blocksForKind, entityBlockById } from '@/lib/entity-blocks/registry'
import { EntityGrid } from '@/components/entity-blocks/entity-grid'
import { OwnerBlockFrame } from '@/components/entity-blocks/owner-block-frame'
import { ContentBlockView, BlockStyleFrame, hasContent } from '@/components/entity-blocks/content-block-view'
import { DesignBlockView, isDesignBlock } from '@/components/entity-blocks/design-block-view'
import { ContactFormBlock } from '@/components/spaces/contact-form-block'
import { withoutAccentMarks } from '@/lib/sites/house-theme'
import { inSpotlightRender, spotlightSiteLinks } from '@/lib/spaces/spotlight-site'
import { SPOTLIGHT_CLICK_PATH } from '@/lib/sites/host'

import { AboutBlock } from './about'
import { StoryBlock } from './story'
import { HighlightsBlock } from './highlights'
import { OfferingsBlock } from './offerings'
import { BookingBlock } from './booking'
import { EventsBlock } from './events'
import { PracticesBlock } from './practices'
import { CirclesBlock } from './circles'
import { MembershipsBlock } from './memberships'
import { TeamBlock } from './team'
import { ReviewsBlock } from './reviews'
import { FaqBlock } from './faq'
import { ContactBlock } from './contact'
import { BusinessBlock } from './business'
import { JourneysBlock } from './journeys'
import { DonateBlock } from './donate'
import { LinkCardsBlock } from './link-cards'
import { SPACE_CONTENT_BLOCKS, type SpaceContentBlockComponent } from './authored-content'
import { inSpotlightPreview } from '@/lib/spaces/spotlight-site'
import { envFlag } from '@/lib/env/string'
import { renderPathEnabled } from '@/lib/platform-flags'
import { hasDeviceOverrides } from '@/lib/builder/node-responsive'
import { renderDeviceVariants } from '@/components/entity-blocks/device-variants'

// THE MODULE-ENGINE SPACE PROFILE RENDERER (Epic 1.7, S2 staff-preview). A non-Puck, block-style
// render of a space profile: it resolves the ordered ProfileBlockId layout from the S1 registry + the
// space's live function set (resolveProfileLayout, pure), fetches every section's live data in ONE
// request-cached pass (getSpaceContentData, no N+1), then renders each block in layout order through a
// static id -> component map. Each section sits in its OWN <Suspense fallback={null}> so a slow section
// never blocks the ones above it (PAGE-FRAMEWORK §5), and each block is FAIL-SAFE (renders nothing when
// its data is absent), so the whole render degrades to an empty column rather than a broken page.
//
// LIVE: this IS the space profile Home body (ADR-508 U3 cutover) — the (profile)/page.tsx visitor render
// mounts it with the operator's effective GRID, and the staff /profile-preview route mounts it the same
// way. Both feed the function-only palette (blocksForKind('space')), so the two renders stay uniform.
//
// NODE RENDER (E0 task 12, ADR-1832): the grid path renders NODES. Each placement is a `BlockNode` whose
// own `content` and `style` the block reads, so two Text blocks on one page each draw their own words.
// The flat path and the editor's render-all-once node map still address a block by its registry id, so
// they wrap the id in a transient node carrying the type's bag from the sibling maps; those two paths
// move to nodes with the store and the live grid (task 12b).

type BlockComponent = (props: {
  space: SpaceProfileContext
  data: SpaceContentData
  /** The owner's EFFECTIVE header for this block (ADR-542): the authored eyebrow/title override, already
   *  folded over the block's default (resolveDataHeader), so the block draws the owner's real header. */
  header?: { eyebrow?: string; heading?: string }
  /** About/Story only (ADR-542): the owner's inline-authored body, taking precedence over the data bag. */
  authoredBody?: string
  /** A function-backed block's picker SELECTION (ADR-573 item 5): the item ids the operator chose to
   *  feature. EMPTY / absent === show EVERY live item (item 7's default). Each block intersects this with
   *  its live ids (resolvePickedIds), so a stale id is dropped and only real items ever render. */
  featuredIds?: string[]
  /** The block's FULL sanitized content bag (Events block upgrade): a data block with extra declared
   *  settings beyond header + picker (e.g. the Events view/columns segmented fields) reads them off
   *  this. Blocks that declare none simply ignore it. */
  content?: Record<string, unknown>
}) => React.ReactNode

/** The id -> section component map (parity with the S1 PROFILE_BLOCKS registry ids). Adding a section
 *  is one row here + its block file. */
export const SPACE_PROFILE_BLOCKS: Record<ProfileBlockId, BlockComponent> = {
  about: AboutBlock,
  story: StoryBlock,
  highlights: HighlightsBlock,
  offerings: OfferingsBlock,
  booking: BookingBlock,
  memberships: MembershipsBlock,
  events: EventsBlock,
  practices: PracticesBlock,
  circles: CirclesBlock,
  team: TeamBlock,
  reviews: ReviewsBlock,
  faq: FaqBlock,
  // `updates` was retired by OWNER RULING (LIVE-062 batch 6, 2026-08-20) with the SpaceUpdates block;
  // a saved layout that still names it drops fail-safe (toProfileBlockId → null → renders nothing).
  contact: ContactBlock,
  business: BusinessBlock,
}

/** DATA blocks (ADR-542) that live in the unified registry but NOT the S1 ProfileBlockId set: `journeys`
 *  auto-pulls the space's hosted journeys. Keyed by unified id; read via Object.hasOwn so a user-ish id
 *  never reaches the prototype chain. */
const EXTRA_DATA_BLOCKS: Record<string, BlockComponent> = {
  journeys: JourneysBlock,
  donate: DonateBlock,
  linkCards: LinkCardsBlock,
}

/** The unified grid vocabulary keys blocks by registry id; this S1 renderer keys by ProfileBlockId. The
 *  only divergence is `stats` (unified) vs `highlights` (S1); every other shared DATA id matches. The
 *  unified content ids (callout/features/heading/text/image/gallery/...) are handled separately by
 *  ContentBlockView / SPACE_CONTENT_BLOCKS, and the ADR-542 extra data blocks by EXTRA_DATA_BLOCKS, so
 *  they never reach this DATA map. */
function toProfileBlockId(id: string): ProfileBlockId | null {
  const normalized = id === 'stats' ? 'highlights' : id
  return normalized in SPACE_PROFILE_BLOCKS ? (normalized as ProfileBlockId) : null
}

/** A block title as the Space page shows it: the website's `*accent*` marks stripped (the Space page has
 *  no accent italic, so the asterisks would show literally). Titles only; the website keeps the marks. */
function titleOf(title: string | undefined): string | undefined {
  return title === undefined ? undefined : withoutAccentMarks(title) || undefined
}

/** The owner's header override for a DATA block (resolveDataHeader), its title without accent marks. */
function spaceDataHeader(id: string, props: Record<string, unknown> | undefined): { eyebrow?: string; heading?: string } {
  const header = resolveDataHeader(id, props)
  return { ...header, heading: titleOf(header.heading) }
}

type SpaceAuthored = ReturnType<typeof resolveSpaceAuthoredContent>

/** The Features block sourced from a Space DATA source (ADR-585): await the resolved items (offerings /
 *  events / memberships / tickets) and inject them as the block's `items`, then render through the shared
 *  ContentBlockView so a sourced Features looks identical to an authored one. FAIL-SAFE: the resolver returns
 *  [] on any miss, so the block degrades to its header (or nothing). Async server component. */
async function FeaturesSourceView({
  spaceId,
  source,
  props,
}: {
  spaceId: string
  source: string
  props: Record<string, unknown>
}) {
  const items = await resolveFeatureSourceItems(source, spaceId)
  return <ContentBlockView id="features" props={{ ...props, items }} />
}

/** A block addressed by registry id (the flat path, the editor's node map) as a node: the type's bag from
 *  the legacy sibling maps, and the id for its key. The LIVE-875 boundary still holds those paths to the
 *  type-keyed document, so one bag per type is exactly what they mean. */
function transientNode(id: string, layout: EntityLayout | null): BlockNode {
  const node: BlockNode = { nid: id, type: id }
  const content = layout?.content?.[id]
  if (content) node.content = content
  const style = layout?.style?.[id]
  if (style) node.style = style
  return node
}

/** Render ONE space block NODE into its fail-safe <Suspense> node (no owner frame), wrapped in its
 *  per-block STYLE frame (ADR-528). CONTENT types render the operator's inline-authored content (the
 *  node's own `content` bag, falling back to any legacy Puck-doc content); DATA types render live space
 *  data under the owner's authored eyebrow/title (folded into the block's own header). Shared by the live
 *  render and the render-all-once node map.
 *  Unknown / empty type → null. */
function renderSpaceNode(
  node: BlockNode,
  space: SpaceProfileContext,
  data: SpaceContentData,
  authored: SpaceAuthored,
  styled = true,
): React.ReactNode {
  const id = node.type
  if (id.length === 0) return null
  const block = entityBlockById(id)
  const style = node.style
  const contentProps = node.content

  let inner: React.ReactNode
  if (isDesignBlock(id)) {
    // The five design blocks (2026): rendered from their authored bag by the design-block adapter. A design
    // block has no live-data fallback, so an empty bag renders the component's own honest-empty state.
    inner = <DesignBlockView id={id} props={contentProps ?? {}} />
  } else if (block && block.category === 'content') {
    if (id === 'contactForm') {
      // THE ONE BLOCK THAT NEEDS TO KNOW WHICH SPACE IT IS ON. ContentBlockView is shared by the
      // member profile, the palette and the edit canvas, none of which have a Space, so it renders
      // the form dead (slug null). This path does, so it is where the live, submittable form is
      // mounted. The island posts the SLUG and the action re-resolves the Space server-side — a
      // spaceId is never handed to the client and never accepted back from it.
      const p = contentProps ?? {}
      // DECODE ON READ, the same line design-block-view.tsx carries for the same reason. `contactForm` is a
      // CONTENT block, so the sanitizer runs its two textareas (`body`, `successMessage`) through
      // sanitizeInlineHtml, which escapes `'` to `&#39;` and `"` to `&quot;`. Those fields are NOT in
      // INLINE_HTML_FIELDS, so this block renders them as plain React text — and a plain render of an escaped
      // string shows the entity verbatim. "We'd love to hear from you" reached the page as "We&#39;d love to
      // hear from you". decodeLegacyEntities heals it and is a no-op on a value carrying real markup, so it is
      // safe on every field and on values written before this fix.
      const str = (v: unknown) =>
        typeof v === 'string' && v.trim() ? decodeLegacyEntities(v) : undefined
      inner = (
        <ContactFormBlock
          slug={space.slug}
          eyebrow={str(p.eyebrow)}
          title={titleOf(str(p.title))}
          body={str(p.body)}
          showPhone={p.showPhone === true}
          showMessage={p.showMessage !== false}
          messageLabel={str(p.messageLabel)}
          optInLabel={str(p.optInLabel)}
          submitLabel={str(p.submitLabel)}
          successMessage={str(p.successMessage)}
        />
      )
    } else if (id === 'features' && isFeatureDataSource(contentProps)) {
      // The Features highlight engine (ADR-585) pulls its items from a Space DATA source (offerings / events /
      // memberships / tickets). Resolve them server-side and inject them as the block's `items` so the shared
      // ContentBlockView renders them exactly like authored items. Async so it can await the resolver; it sits
      // in the block's own <Suspense> below, so a slow read never blocks the rest of the page.
      inner = <FeaturesSourceView spaceId={space.id} source={featureSource(contentProps)} props={contentProps ?? {}} />
    } else if (hasContent(id, contentProps)) {
      // A Links block on a published Spotlight counts each press (LIVE-2327), on the same endpoint as the Link
      // cards (LIVE-856); on a website host the beacon stays on the site's origin.
      const counted =
        id === 'links' && inSpotlightRender()
          ? { url: spotlightSiteLinks() ? SPOTLIGHT_CLICK_PATH : '/api/spotlight/click', space: space.id }
          : null
      inner = <ContentBlockView id={id} props={contentProps ?? {}} counted={counted} />
    } else {
      const ContentBlock = (SPACE_CONTENT_BLOCKS as Record<string, SpaceContentBlockComponent | undefined>)[id]
      inner = ContentBlock ? <ContentBlock content={authored} /> : null
    }
  } else if (Object.hasOwn(EXTRA_DATA_BLOCKS, id)) {
    const Block = EXTRA_DATA_BLOCKS[id]
    // The owner's authored eyebrow/title REPLACE the block's real header (ADR-542), default-filled. A
    // function-backed block also carries its picker selection (ADR-573 item 5); empty === show all (item 7).
    inner = (
      <Block
        space={space}
        data={data}
        header={spaceDataHeader(id, contentProps)}
        featuredIds={pickerSelection(contentProps)}
        content={contentProps}
      />
    )
  } else {
    const blockId = toProfileBlockId(id)
    if (!blockId) return null
    const Block = SPACE_PROFILE_BLOCKS[blockId]
    // About + Story carry the owner's inline-authored body (ADR-542); it takes precedence over the data bag
    // inside the block. Other data blocks ignore the prop. Every data block draws the owner's real header
    // (authored eyebrow/title over the block default) — no separate header stacked above it. A function-backed
    // block (offerings/events/team/circles) also gets its picker selection (ADR-573 item 5); an empty
    // selection means show every live item (item 7's default).
    const authoredBody =
      (id === 'about' || id === 'story') && typeof contentProps?.body === 'string' ? contentProps.body : undefined
    inner = (
      <Block
        space={space}
        data={data}
        header={spaceDataHeader(id, contentProps)}
        authoredBody={authoredBody}
        featuredIds={pickerSelection(contentProps)}
        content={contentProps}
      />
    )
  }
  if (inner == null) return null
  // `styled=false` (the owner live-preview node map) leaves the style frame to LiveProfileGrid, which
  // applies it CLIENT-side from the shared store so a style edit shows instantly (no server round-trip).
  const body = styled ? <BlockStyleFrame style={style}>{inner}</BlockStyleFrame> : inner
  return (
    <Suspense key={node.nid} fallback={null}>
      {body}
    </Suspense>
  )
}

/**
 * Render EVERY candidate space block once, server-side, into a node map keyed by unified block id (ADR-516
 * Phase D — the space mirror of renderMemberBlockNodes). This is what makes the in-rail builder's
 * bench↔page placement instant: the node already exists, so placing/benching a block just moves it in the
 * LiveProfileGrid — no round-trip. Each block already sits in its own <Suspense fallback={null}> and
 * renders nothing when its slice is absent, so an unplaced block is cheap and fail-safe.
 */
export function renderSpaceBlockNodes(
  space: SpaceProfileContext,
  data: SpaceContentData,
  authored: SpaceAuthored,
  layout: EntityLayout | null,
): Record<string, React.ReactNode> {
  const nodes: Record<string, React.ReactNode> = {}
  // styled=false: LiveProfileGrid applies each block's style frame client-side (instant live style edits).
  for (const b of blocksForKind('space')) nodes[b.id] = renderSpaceNode(transientNode(b.id, layout), space, data, authored, false)
  return nodes
}

export async function SpaceProfileModules({
  space,
  layout,
  grid,
  editHref,
  wrapRow,
}: {
  space: SpaceProfileContext
  /** Override the derived layout (e.g. a caller-supplied order). Omitted = the operator's saved
   *  block-picker layout merged over the fresh default (effectiveProfileLayout), fail-safe. Ignored when
   *  `grid` is supplied. */
  layout?: ProfileBlockId[]
  /** The GRID layout (U2b) — an effective EntityLayout (from mergeEntityLayout) in the unified block
   *  vocabulary. When present its template + slots drive the render; otherwise the flat list is used. */
  grid?: EntityLayout | null
  /** OWNER click-to-edit (Spaces item 6): given a block id, return the href of the surface's existing
   *  layout editor. When set, each block is wrapped in an OwnerBlockFrame that overlays a hover pencil
   *  linking there. Omitted (the default, and every visitor / non-owner render) leaves the render
   *  byte-identical — no frame, no overlay. */
  editHref?: (blockId: string) => string
  /** GRID path only: wrap each row (the Space website's full-width section bands, components/sites). The
   *  row stack then drops its own spacing, since the bands carry theirs. Omitted = the page render. */
  wrapRow?: (rowId: string, node: React.ReactNode) => React.ReactNode
}) {
  // ONE request-cached pass for every section's live data, with the SAME identity/profile inputs the
  // live Puck landing feeds, so the preview shows the operator's real content (not editor placeholders).
  const data = await getSpaceContentData(space.id, {
    name: space.brandName,
    type: space.type,
    logoUrl: space.logoUrl,
    coverUrl: space.coverUrl,
    tagline: space.tagline,
    primaryCta: { label: defaultPrimaryCtaLabel(space.type), href: `/spaces/${space.slug}/book` },
    slug: space.slug,
    profile: space.profile,
  })

  // The operator's AUTHORED content, grouped by unified content id (fail-safe to an empty bag when they
  // have written none). Rendered by the content ids alongside the live-data section blocks, so authored
  // headings/text/images the operator wrote in their Home doc appear as their own blocks.
  // Loaded, not resolved: the load seam refreshes every stored AssetRef cache so an authored image
  // follows a Loom replace / rollback without a re-save (PROG-D2). No refs in the bag ⇒ no query.
  const authored = await loadSpaceAuthoredContent(space.preferences, space.brandName)

  // OWNER wrap (fail-safe): when `editHref` is set, sheathe a block in the click-to-edit frame; the frame
  // collapses itself when the block renders honest-empty, so a hidden block never leaves a phantom pencil.
  // Absent (visitor / non-owner), the block returns exactly as before. The `key` moves onto whichever
  // node is outermost, so React keys the list the same either way.
  // The frame and the editor href still address the block by TYPE: the rail builder is type-keyed until
  // task 12b hands it `selectedNid`.
  const wrap = (node: BlockNode, rendered: React.ReactNode) =>
    editHref ? (
      <OwnerBlockFrame key={node.nid} blockId={node.type} editHref={editHref(node.type)} label={node.type}>
        {rendered}
      </OwnerBlockFrame>
    ) : (
      rendered
    )

  // The Spotlight editor's preview frame (LIVE-2453) finds each block by its node id, so a click on the page
  // opens the block's settings and a pick in the editor scrolls the page to it. Only that preview is stamped;
  // every visitor render is byte-identical.
  const stamp = inSpotlightPreview()

  // PER-DEVICE SETTINGS (PROG-E5C, owner ruling 2026-11-29). A node may carry tablet and phone overrides of
  // its content. They are drawn only when all three hold: the SPACE_PAGE_DEVICE_OVERRIDES switch is on, this
  // document has at least one override, and the Space page node render path is on (the only path that can
  // have written one). Otherwise every node draws its desktop `content`, exactly as before, and no flag read
  // is made. The rows are resolved once here and handed to the grid below.
  const gridRows = grid ? resolveNodeRowsFor(grid, 'space') : null
  const deviceOverrides =
    gridRows !== null &&
    envFlag('SPACE_PAGE_DEVICE_OVERRIDES') &&
    hasDeviceOverrides(gridRows) &&
    (await renderPathEnabled('space_profile'))
  const draw = (node: BlockNode) => renderSpaceNode(node, space, data, authored)

  const renderNode = (node: BlockNode) => {
    const rendered = deviceOverrides ? renderDeviceVariants(node, draw) : draw(node)
    if (rendered === null) return null
    return stamp ? (
      <div key={node.nid} data-spotlight-nid={node.nid} data-spotlight-block={node.type}>
        {wrap(node, rendered)}
      </div>
    ) : (
      wrap(node, rendered)
    )
  }

  // GRID path (ADR-516): resolve the effective rows AS NODES and render them. Fail-safe: unknown types drop.
  if (gridRows) {
    return (
      <div className="@container/profile">
        <EntityGrid
          rows={gridRows}
          renderBlock={renderNode}
          wrapRow={wrapRow}
          className={wrapRow ? '' : undefined}
        />
      </div>
    )
  }

  // Flat single-column fallback (S2). `@container/profile`: the sections size to THIS slot's width, not
  // the viewport, so the module render drops cleanly into any column.
  const resolved = layout ?? effectiveProfileLayout(space, space.preferences)
  return (
    <div className="@container/profile space-y-14">
      {resolved.map((id) => renderNode(transientNode(id, grid ?? null)))}
    </div>
  )
}
