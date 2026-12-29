import { ENTITY_BLOCKS, entityBlockById, type EntityBlockDef } from './registry'
import { parseEmbedUrl, parseLinkCard } from '@/lib/spotlight/embeds'
import { assetRefUrl, isAssetRef, type AssetRef, type AssetValue } from '@/lib/library/asset-ref'

// PER-BLOCK AUTHORED CONTENT + STYLE (ADR-528). The freeform grid (ADR-516/526) arranged blocks but their
// CONTENT was still authored in the Puck Home doc. This module gives every block an inline-editable content
// bag + a small style bag, both keyed by block id and stored on the opaque EntityLayout blob
// (profiles.meta.entityGrid / spaces.preferences.profileLayout) alongside `rows`. PURE + FAIL-SAFE (no
// React / Next / Supabase): every value is validated on read AND write, so a tampered blob can never inject
// a bad prop name (a block id key is allowlisted against the registry) or an unsafe URL.
//
// Two shapes:
//   • CONTENT blocks (heading/text/links/image/gallery/quote/embed/divider) — the operator authors their
//     content inline; each field is edited in the rail and rendered by our own ContentBlockView.
//   • DATA blocks (about/offerings/events/...) — bound to live data; they carry an EYEBROW + TITLE that
//     REPLACE the block's real rendered header (About/Story also carry a body), plus on/off (hidden).
// Every block also carries an optional STYLE bag: a card background on/off, a spacing step, and alignment.

// ── Style ────────────────────────────────────────────────────────────────────────────────────────────

/** A vertical MARGIN step (ADR-569 C2/C3): the space above / below a block or row. Token-driven (mapped
 *  to a spacing utility in the render frame), so it never hardcodes a pixel value. Absent === `md` (the
 *  sensible content-block default so a fresh page is not cramped — C2). `none` is an explicit "flush". */
export type MarginStep = 'none' | 'sm' | 'md' | 'lg' | 'xl'

/** A text SIZE step (ADR-569 C1): relative to the block's own type scale, not an absolute pixel. Absent ===
 *  the block's default size. */
export type TextSizeStep = 'sm' | 'md' | 'lg' | 'xl'
/** A font WEIGHT step (C1). Absent === the block's default weight. */
export type TextWeightStep = 'normal' | 'medium' | 'semibold' | 'bold'
/** A TOKEN color name (C1): the design tokens + the Space accent, never a raw hex (theming-safe). Absent ===
 *  the block's default text color. `accent` maps to the Space's primary accent so it re-skins with the theme. */
export type TextColorToken = 'default' | 'muted' | 'subtle' | 'accent' | 'success' | 'info' | 'danger'
/** A text SHADOW preset (C1): off (absent), a subtle lift, or a stronger pop. Token-driven. */
export type TextShadowStep = 'none' | 'soft' | 'strong'

/** The reusable TEXT-STYLE bag (ADR-569 C1): size / weight / align / token-color / shadow, each sparse
 *  (absent === the block's own default). Attached to text-bearing blocks; drives the shared text-style
 *  primitives in the editor and the render frame. Every field is a fixed enum, so a tampered blob can only
 *  ever pick a known token — no raw CSS reaches the page. */
export interface TextStyle {
  size?: TextSizeStep
  weight?: TextWeightStep
  color?: TextColorToken
  shadow?: TextShadowStep
  /** The typeface (EMAIL-243): absent === the theme's own; `sans`, `serif` or `mono` pick an email-safe stack. */
  font?: 'sans' | 'serif' | 'mono'
}

/** The distinct TEXT ELEMENTS a rich block exposes for PER-ELEMENT styling (item 4: "unique to each text
 *  block — Eyebrow, Heading, Text"). A block with more than one of these (the design blocks, Callout,
 *  Features) gets one text-style bag PER role; a single-text block (Heading, Text, Quote) keeps the one
 *  whole-block `text` bag. The render targets each role in the block's DOM: `eyebrow` by a shared marker
 *  (`data-text-role`), `heading` by heading tags, `body` by paragraph tags — see textByRoleClass. */
export type TextRole = 'eyebrow' | 'heading' | 'body'
const TEXT_ROLES: readonly TextRole[] = ['eyebrow', 'heading', 'body']

/** Per-block presentation: an optional card background, inner padding, alignment, vertical margins, and a
 *  reusable text-style bag. Every field is sparse — absent means the block's own default — so the stored
 *  blob stays minimal (ADR-528 → ADR-569). */
export interface BlockStyle {
  /** The box's white card (border + padded surface). Three states (ADR-542 item 6):
   *  - `true`   — force a card (a block that draws none, e.g. Text, gains one).
   *  - `false`  — force NO card: strip the card a self-carding block draws (the owner's "turn the white box off").
   *  - absent   — the block's own default (a self-carding block keeps its card; others stay flat). */
  background?: boolean
  /** Inner padding step. Absent === 'none'. */
  pad?: 'none' | 'sm' | 'md' | 'lg'
  /** Text / content alignment. Absent === 'start'. */
  align?: 'start' | 'center' | 'end'
  /** Top margin step (ADR-569 C3). Absent === the render default (C2). */
  mt?: MarginStep
  /** Bottom margin step (ADR-569 C3). Absent === the render default (C2). */
  mb?: MarginStep
  /** Reusable text-style bag (ADR-569 C1): size / weight / token-color / shadow. Absent === all defaults.
   *  Used by SINGLE-text blocks (Heading, Text, Quote) and the live DATA blocks — it styles ALL of the
   *  block's text at once. Multi-element blocks use `textByRole` instead (item 4). */
  text?: TextStyle
  /** PER-ELEMENT text-style bags (ADR-580, item 4): one TextStyle per text role the block exposes
   *  (eyebrow / heading / body), so an operator styles the Heading distinctly from the Body and the
   *  Eyebrow. Only the multi-element blocks (design blocks, Callout, Features) carry it; each role is
   *  sparse (absent === the block's own default). */
  textByRole?: Partial<Record<TextRole, TextStyle>>
  /** How a Button reads (EMAIL-243): absent === filled in the accent; `dark` filled in the ink, `outline` a
   *  ring in the accent, `link` underlined words. */
  button?: 'dark' | 'outline' | 'link'
  /** A Button that spans the email's width (EMAIL-243). Absent === it fits its words. */
  full?: true
  /** A photo narrower than the email (EMAIL-243): `wide` about four fifths, `half` half. Absent === full width. */
  width?: 'wide' | 'half'
  /** Corners on photos and the card (EMAIL-243): `square` or `round`. Absent === the theme's soft corner. */
  corners?: 'square' | 'round'
}

const PAD_VALUES: ReadonlySet<string> = new Set(['none', 'sm', 'md', 'lg'])
const ALIGN_VALUES: ReadonlySet<string> = new Set(['start', 'center', 'end'])
const MARGIN_VALUES: ReadonlySet<string> = new Set(['none', 'sm', 'md', 'lg', 'xl'])
const TEXT_SIZE_VALUES: ReadonlySet<string> = new Set(['sm', 'md', 'lg', 'xl'])
const TEXT_WEIGHT_VALUES: ReadonlySet<string> = new Set(['normal', 'medium', 'semibold', 'bold'])
const TEXT_COLOR_VALUES: ReadonlySet<string> = new Set([
  'default',
  'muted',
  'subtle',
  'accent',
  'success',
  'info',
  'danger',
])
const TEXT_SHADOW_VALUES: ReadonlySet<string> = new Set(['none', 'soft', 'strong'])

/** Validate a text-style bag to the safe enum subset; drops any field that matches its default so the blob
 *  stays sparse. Returns undefined when nothing survives. Pure + total. */
export function sanitizeTextStyle(raw: unknown): TextStyle | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const o = raw as Record<string, unknown>
  const out: TextStyle = {}
  if (typeof o.size === 'string' && TEXT_SIZE_VALUES.has(o.size) && o.size !== 'md') out.size = o.size as TextSizeStep
  if (typeof o.weight === 'string' && TEXT_WEIGHT_VALUES.has(o.weight)) out.weight = o.weight as TextWeightStep
  if (typeof o.color === 'string' && TEXT_COLOR_VALUES.has(o.color) && o.color !== 'default')
    out.color = o.color as TextColorToken
  if (typeof o.shadow === 'string' && TEXT_SHADOW_VALUES.has(o.shadow) && o.shadow !== 'none')
    out.shadow = o.shadow as TextShadowStep
  if (o.font === 'sans' || o.font === 'serif' || o.font === 'mono') out.font = o.font
  return Object.keys(out).length ? out : undefined
}

/** Validate a style bag to the safe subset; returns undefined when nothing survives (keep the blob sparse). */
export function sanitizeBlockStyle(raw: unknown): BlockStyle | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const o = raw as Record<string, unknown>
  const out: BlockStyle = {}
  // Keep BOTH booleans: `true` forces a card, `false` forces none (item 6). Only `absent` = the default.
  if (o.background === true) out.background = true
  else if (o.background === false) out.background = false
  if (typeof o.pad === 'string' && PAD_VALUES.has(o.pad) && o.pad !== 'none') out.pad = o.pad as BlockStyle['pad']
  if (typeof o.align === 'string' && ALIGN_VALUES.has(o.align) && o.align !== 'start')
    out.align = o.align as BlockStyle['align']
  // Margins (ADR-569): a valid step is kept AS-IS, including an explicit `none` (a deliberate flush that
  // overrides the C2 render default). Only garbage is dropped.
  if (typeof o.mt === 'string' && MARGIN_VALUES.has(o.mt)) out.mt = o.mt as MarginStep
  if (typeof o.mb === 'string' && MARGIN_VALUES.has(o.mb)) out.mb = o.mb as MarginStep
  const text = sanitizeTextStyle(o.text)
  if (text) out.text = text
  // Per-element text bags (item 4): sanitize each known role's bag, drop empties, keep the map only when a
  // role survives. Iterating the fixed TEXT_ROLES allowlist means a tampered key can never be written.
  if (o.textByRole && typeof o.textByRole === 'object' && !Array.isArray(o.textByRole)) {
    const src = o.textByRole as Record<string, unknown>
    const byRole: Partial<Record<TextRole, TextStyle>> = {}
    for (const role of TEXT_ROLES) {
      const bag = sanitizeTextStyle(src[role])
      if (bag) byRole[role] = bag
    }
    if (Object.keys(byRole).length) out.textByRole = byRole
  }
  // EMAIL-243: the button look, full width, photo width and corners. Fixed enums; anything else is dropped.
  if (o.button === 'dark' || o.button === 'outline' || o.button === 'link') out.button = o.button
  if (o.full === true) out.full = true
  if (o.width === 'wide' || o.width === 'half') out.width = o.width
  if (o.corners === 'square' || o.corners === 'round') out.corners = o.corners
  return Object.keys(out).length ? out : undefined
}

// ── Field schema (drives the editor + the sanitizer) ──────────────────────────────────────────────────

/** The kinds of field the inline editor can render, and the sanitizer enforces. Two families:
 *
 *  CONTENT field types — author the block's content bag (validated by sanitizeBlockContent):
 *    text · textarea · url · links · images · features · toggle (a boolean switch, e.g. "show this button").
 *
 *  PRIMITIVE control field types (ADR-569 C6) — a declarative catalog of the reusable INSPECTOR controls a
 *  feature agent attaches to a block. Each maps a value key onto a fixed enum, rendered by a shared control
 *  primitive (components/entity-blocks/controls). A feature is added by DECLARING one of these on a block,
 *  never by writing bespoke panel JSX:
 *    segmented       — a generic segmented pick over the field's `options`.
 *    align           — a Left | Center | Right alignment icon-group.
 *    height          — a 3-way Short | Medium | Tall selector.
 *    buttonOrientation — a Row | Stacked button-layout selector.
 *    color           — the token/accent swatch picker (theming-safe; no raw hex).
 *    shadow          — an on/off + preset shadow control.
 *    margin          — a compact top/bottom spacing control.
 *
 *  A `toggle` (and every primitive) is persisted only when it differs from its default, so the stored bag
 *  stays sparse. */
export type FieldType =
  | 'text'
  | 'textarea'
  | 'url'
  // A MEDIA-EMBED link: the operator pastes a normal share URL; it is kept ONLY when it resolves to a
  // known embed provider (YouTube / Spotify / SoundCloud / Vimeo) or a supported link-card host (Insight
  // Timer). The renderer re-derives a known-safe iframe src or a link card — never the raw URL (ADR-437).
  | 'embedUrl'
  | 'links'
  | 'images'
  | 'features'
  // The CARD-GRID cards repeater (email editor overhaul, 2026): a richer sibling of `features`. Each card is
  // a PHOTO card (image on top) OR a STAT box (a big number + a label), plus a title + text, an optional
  // whole-card link, and an optional separate button. Validated by sanitizeCard. Deliberately DISTINCT from
  // `features` (which is text-forward, icon + title + text, no images) so the two blocks read + behave apart.
  | 'cards'
  // The PRODUCT reference (Email Studio Phase 4): a single data-bound product picked from a maker / Space
  // catalog. Stores a small ref object `{ id, ownerKind?, ownerId? }` (validated by sanitizeProductRef); the
  // editor sets it with the search-by-owner product picker, and the email compile path
  // (lib/email-studio/product-block.ts) resolves the live image / title / price / link from that id at send
  // time so the card never goes stale. Distinct from `picker` (a multi-select of a Space's own live items).
  | 'product'
  // The EVENT and CIRCLE references (EMAIL-025): the Product card's two siblings. Same `{ id, ownerId? }` ref
  // shape (sanitizeProductRef), set by the search-a-Space pickers (components/admin/email-studio/data-picker)
  // and refreshed from the live event / circle row at send time (lib/email-studio/data-blocks.ts).
  | 'event'
  | 'circle'
  | 'toggle'
  // ADR-569 C6 primitives (attached to a block by a feature agent; validated against `options` / enum):
  | 'segmented'
  | 'align'
  | 'height'
  | 'buttonOrientation'
  | 'color'
  | 'shadow'
  | 'margin'
  // Airwaves (ADR-608, P1): a SINGLE-select picker of the current Space's Recordings. Its choices are the
  // Space's real Recordings, fetched at edit time by the control (not a fixed enum); the stored value is one
  // Recording id (a bounded string). The renderer resolves that id's gate server-side. Distinct from the
  // multi-select `picker` above (which stores string[] and rides the function data-source seed).
  | 'recordingPicker'
  // Function-aware DATA-SOURCE picker (ADR-573, item 5): a multi-select of the Space's own live items for a
  // function-backed block (which offerings / events / team members to feature). Its choices are NOT a fixed
  // enum baked into the schema — they are the Space's real data, resolved server-side (blockDataList) and
  // handed to the editor at runtime. The stored value is a `string[]` of the SELECTED item ids (a narrowing
  // + ordering of the block's items); an EMPTY / absent value means "show every item" (the function's live
  // default, item 7). A tampered id can only ever be a bounded string here; the render intersects it with
  // the block's live id set, so no unknown id reaches the page.
  | 'picker'

/** The value set a `height` field accepts (3-way selector, C6). */
export const HEIGHT_VALUES = ['short', 'medium', 'tall'] as const
/** The value set a `buttonOrientation` field accepts (C6). */
const BUTTON_ORIENTATION_VALUES = ['row', 'stacked'] as const

/** One option in an enum-style primitive field (`segmented`). `label` is the accessible name; `icon` is an
 *  optional short token the control may render (voice-neutral). */
export interface FieldOption {
  value: string
  label: string
}

/** One editable field on a block's content bag, OR a declared primitive control (ADR-569 C6). A feature
 *  agent adds a control by pushing one of these onto the block's schema — the editor dispatches on `type`
 *  and the sanitizer validates the stored value against the same declaration, so declaring the field is the
 *  ONLY step. */
export interface FieldDef {
  key: string
  label: string
  type: FieldType
  placeholder?: string
  /** Image field: the inline editor offers an UPLOAD control (ADR-542) beside the URL input, wired to the
   *  surface's gated upload action. Set on the image URL / image-list fields (callout image, gallery). */
  upload?: boolean
  /** Toggle field: the DEFAULT boolean (what "on" means). A `toggle` is persisted only when it differs from
   *  this default, so the stored bag stays sparse. The button toggles default ON. */
  default?: boolean
  /** A `segmented` field's choices (its allowlist). Ignored for the fixed-enum primitives (align / height /
   *  buttonOrientation / color / shadow / margin), which carry their own value set. */
  options?: readonly FieldOption[]
  /** The DEFAULT value for an enum primitive (segmented / align / height / …). The value is persisted only
   *  when it differs from this default (sparse blob). Absent === the primitive's own first / neutral value. */
  defaultValue?: string
  /** A `picker` field's data source (ADR-573, item 5): the block id whose live items feed the picker (its
   *  own id). The editor resolves the choices with `blockDataList(pickerBlock, spaceId)` and the empty-state
   *  create link with `blockCreateHref(pickerBlock, slug)`. Ignored for every non-picker field type. */
  pickerBlock?: string
}

/** The fixed value set a primitive `type` accepts, or null when the field is not a fixed-enum primitive
 *  (a `segmented` field carries its own `options`). Drives both the editor control and the sanitizer, so
 *  the two can never drift. Pure. */
export function primitiveValues(field: FieldDef): readonly string[] | null {
  switch (field.type) {
    case 'align':
      return ['start', 'center', 'end']
    case 'height':
      return HEIGHT_VALUES
    case 'buttonOrientation':
      return BUTTON_ORIENTATION_VALUES
    case 'color':
      return ['default', 'muted', 'subtle', 'accent', 'success', 'info', 'danger']
    case 'shadow':
      return ['none', 'soft', 'strong']
    case 'margin':
      return ['none', 'sm', 'md', 'lg', 'xl']
    case 'segmented':
      return field.options?.map((o) => o.value) ?? []
    default:
      return null
  }
}

/** The shared image SHAPE control (item 2: "set image aspect ratio Horizontal, Vertical, Square, Original").
 *  One declaration reused on EVERY block that places a single photo (Image, Callout, Zigzag), so the same
 *  four-way shape picker appears on all of them and the render maps the choice to a fixed ratio (or the
 *  photo's natural shape for `original`). Sanitizer + editor dispatch on the `segmented` type. */
const IMAGE_ASPECT_FIELD: FieldDef = {
  key: 'aspect',
  label: 'Shape',
  type: 'segmented',
  defaultValue: 'original',
  options: [
    { value: 'original', label: 'Original' },
    { value: 'horizontal', label: 'Horizontal' },
    { value: 'vertical', label: 'Vertical' },
    { value: 'square', label: 'Square' },
  ],
}

// ── Features + Card grid shared vocabulary (ADR-585) ──────────────────────────────────────────────────

/** A COLUMN count a grid-style block accepts (Features `columns` / `stats` / `cards` layouts + Card grid).
 *  Stored as a string so it rides the `segmented` primitive sink; the render maps it to a grid utility. */
export const COLUMN_VALUES = ['2', '3', '4'] as const
/** The `columns` segmented options, reused by Features + Card grid so the two never drift. */
const COLUMN_OPTIONS: readonly FieldOption[] = [
  { value: '2', label: '2' },
  { value: '3', label: '3' },
  { value: '4', label: '4' },
]

/** Where a Features block gets its items (ADR-585). `custom` = the operator authors them; every other value
 *  names a Space DATA source the items auto-populate from (title + blurb + price + link resolved server-side
 *  by lib/entity-blocks/block-data-sources.ts). The value doubles as the data-source block id for the
 *  offering sources, so the resolver needs no second map. */
const FEATURE_SOURCE_VALUES = ['custom', 'offerings', 'events', 'memberships', 'tickets'] as const
type FeatureSource = (typeof FEATURE_SOURCE_VALUES)[number]
/** The `source` segmented options for the Features block. */
const FEATURE_SOURCE_OPTIONS: readonly FieldOption[] = [
  { value: 'custom', label: 'Custom' },
  { value: 'offerings', label: 'Offerings' },
  { value: 'events', label: 'Events' },
  { value: 'memberships', label: 'Memberships' },
  { value: 'tickets', label: 'Tickets' },
]

/** The Features block's five layouts (ADR-585). The renderer dispatches on this; `twoUp` is a legacy alias
 *  for `columns` (kept only for read-time back-compat, never offered). */
const FEATURE_LAYOUT_VALUES = ['list', 'columns', 'stats', 'cards', 'spotlight'] as const
export type FeatureLayout = (typeof FEATURE_LAYOUT_VALUES)[number]

/** The Features `source` of a content bag, defaulting to `custom` and validated to the known set. Pure; used
 *  by the render path (to decide whether to auto-populate) and the server resolver. */
export function featureSource(props: Record<string, unknown> | undefined): FeatureSource {
  const v = props?.source
  return typeof v === 'string' && (FEATURE_SOURCE_VALUES as readonly string[]).includes(v)
    ? (v as FeatureSource)
    : 'custom'
}

/** Whether a Features block pulls its items from a Space DATA source (any `source` other than `custom`).
 *  When true the render path resolves the items server-side rather than reading the authored `items`. Pure. */
export function isFeatureDataSource(props: Record<string, unknown> | undefined): boolean {
  return featureSource(props) !== 'custom'
}

/** The Features `layout` of a content bag, defaulting to `list`, validated, with the legacy `twoUp` alias
 *  folded to `columns`. Pure; the renderer switches on the result. */
export function featureLayout(props: Record<string, unknown> | undefined): FeatureLayout {
  const v = props?.layout
  if (v === 'twoUp') return 'columns'
  return typeof v === 'string' && (FEATURE_LAYOUT_VALUES as readonly string[]).includes(v)
    ? (v as FeatureLayout)
    : 'list'
}

/** The column count of a grid-style bag, defaulting to 3, clamped to the {2,3,4} set. Pure. */
export function gridColumns(props: Record<string, unknown> | undefined): 2 | 3 | 4 {
  const v = props?.columns
  return v === '2' ? 2 : v === '4' ? 4 : 3
}

/** The Events block's three layouts (Events block upgrade). `list` is today's rows and the default,
 *  so an existing saved page renders exactly as before (sparse blob: the default is never stored). */
type SpaceEventsView = 'list' | 'cards' | 'calendar'

/** The Events block `view` of a content bag, defaulting to `list`, validated to the known set. Pure;
 *  the space Events section dispatches on the result. */
export function spaceEventsView(props: Record<string, unknown> | undefined): SpaceEventsView {
  const v = props?.view
  return v === 'cards' || v === 'calendar' ? v : 'list'
}

/** The CONTENT-block field schemas (the operator authors these). */
const CONTENT_FIELDS: Readonly<Record<string, readonly FieldDef[]>> = {
  // The SPACE free-form blocks (ADR-542).
  // Instructional placeholders (Fix 7): each slot's placeholder EXPLAINS what to write there, in the
  // Frequency voice, so an operator understands the block at a glance. Real content replaces them on type.
  callout: [
    { key: 'title', label: 'Title', type: 'text', placeholder: 'Your headline goes here' },
    { key: 'body', label: 'Message', type: 'textarea', placeholder: 'Tell your story in plain, honest sentences' },
    { key: 'buttonOn', label: 'Show button', type: 'toggle', default: true },
    { key: 'buttonLabel', label: 'Button label', type: 'text', placeholder: 'Button text' },
    { key: 'buttonUrl', label: 'Button link', type: 'url', placeholder: 'https:// (leave blank to set later)' },
    { key: 'image', label: 'Image', type: 'url', placeholder: 'https://', upload: true },
    IMAGE_ASPECT_FIELD,
  ],
  // FEATURES (2026 redesign — the FLEXIBLE highlight engine, ADR-585). Deliberately the RICH, distinct sibling
  // of the simple Card grid. Three things make it flexible:
  //   • SOURCE — "Custom" (author the items) OR pull them from the Space's own live data (offerings / events /
  //     memberships / tickets): title + blurb + price + link auto-fill server-side (reuses the block-data
  //     source pattern; see lib/entity-blocks/block-data-sources.ts resolveFeatureSourceItems).
  //   • LAYOUT — one segmented switch over FIVE presentations the renderer dispatches on: list (today's icon +
  //     title + text stack), columns (2-4 up), stats (big value + label), cards (image cards), spotlight
  //     (alternating image-left / image-right rows).
  //   • PER ITEM — an icon OR an image, a title, text, an optional price, and an optional CTA link.
  // Backward compatible: an existing Features block carries none of the new keys, so it defaults to source
  // `custom` + layout `list` and renders exactly as it did (icon + title + text). The legacy `twoUp` layout
  // value maps to `columns` in the renderer.
  features: [
    { key: 'eyebrow', label: 'Eyebrow', type: 'text', placeholder: 'Small text above the features' },
    { key: 'title', label: 'Heading', type: 'text', placeholder: 'What makes this place different' },
    {
      key: 'source',
      label: 'Content',
      type: 'segmented',
      defaultValue: 'custom',
      options: FEATURE_SOURCE_OPTIONS,
    },
    { key: 'items', label: 'Features', type: 'features' },
    {
      key: 'layout',
      label: 'Layout',
      type: 'segmented',
      defaultValue: 'list',
      options: [
        { value: 'list', label: 'List' },
        { value: 'columns', label: 'Columns' },
        { value: 'stats', label: 'Stats' },
        { value: 'cards', label: 'Cards' },
        { value: 'spotlight', label: 'Spotlight' },
      ],
    },
    { key: 'columns', label: 'Columns', type: 'segmented', defaultValue: '3', options: COLUMN_OPTIONS },
  ],
  heading: [{ key: 'text', label: 'Heading', type: 'text', placeholder: 'Your heading goes here' }],
  // A first-class CALL-TO-ACTION button (Email Studio, 2026): a label, a link, and an alignment. The `align`
  // primitive reuses the shared enum sink in sanitizeBlockContent (start | center | end), so no bespoke
  // sanitize is needed. Shared by web (member / space) and email.
  button: [
    { key: 'label', label: 'Button label', type: 'text', placeholder: 'Get started' },
    { key: 'url', label: 'Button link', type: 'url', placeholder: 'https://' },
    { key: 'align', label: 'Alignment', type: 'align', defaultValue: 'start' },
  ],
  text: [{ key: 'text', label: 'Text', type: 'textarea', placeholder: 'Tell your story in plain, honest sentences' }],
  links: [
    { key: 'items', label: 'Links', type: 'links' },
    // The look every link wears unless it picks its own (LIVE-2454). `button` is how a Links block has always drawn.
    {
      key: 'linkStyle',
      label: 'Link style',
      type: 'segmented',
      defaultValue: 'button',
      options: [
        { value: 'button', label: 'Buttons' },
        { value: 'card', label: 'Cards' },
        { value: 'text', label: 'Text links' },
      ],
    },
  ],
  image: [
    { key: 'src', label: 'Image', type: 'url', placeholder: 'https://', upload: true },
    { key: 'alt', label: 'Alt text', type: 'text', placeholder: 'Describe the image' },
    IMAGE_ASPECT_FIELD,
    // EMAIL-243: a photo can open a page when tapped (email and website both honour it).
    { key: 'href', label: 'Link when tapped', type: 'url', placeholder: 'https://' },
  ],
  // The image GALLERY: the photos plus a LAYOUT (three views) and a SPACING step. Both are declared enum
  // primitives, so the editor renders a segmented control and the sanitizer validates the stored value —
  // no bespoke JSX (ADR-569 C6). The render (content-block-view) reads both.
  gallery: [
    { key: 'images', label: 'Images', type: 'images', upload: true },
    {
      key: 'view',
      label: 'Layout',
      type: 'segmented',
      defaultValue: 'grid',
      options: [
        { value: 'grid', label: 'Grid' },
        { value: 'masonry', label: 'Masonry' },
        { value: 'carousel', label: 'Carousel' },
      ],
    },
    {
      key: 'gap',
      label: 'Spacing',
      type: 'segmented',
      defaultValue: 'standard',
      options: [
        { value: 'tight', label: 'Tight' },
        { value: 'standard', label: 'Standard' },
        { value: 'roomy', label: 'Roomy' },
      ],
    },
    // The Shape control also drives the GRID view's tile crop (item 2), so gallery photos are selectable too;
    // `original` keeps the uniform square grid, the others crop every tile to a fixed ratio. Masonry keeps
    // each photo's natural shape and the carousel is a fixed strip, so Shape only affects the grid.
    IMAGE_ASPECT_FIELD,
  ],
  quote: [
    { key: 'text', label: 'Quote', type: 'textarea', placeholder: 'The words you want to quote' },
    { key: 'by', label: 'Attribution', type: 'text', placeholder: 'Who said it' },
  ],
  embed: [
    { key: 'url', label: 'Media link', type: 'embedUrl', placeholder: 'Paste a YouTube, Spotify, SoundCloud, Vimeo, or Insight Timer link' },
  ],
  // Airwaves (ADR-608, P1): pick one of the Space's Recordings and choose how it sits on the page. The
  // `recordingPicker` control lists the Space's Recordings and stores one id; the renderer (content-block-view)
  // mounts the gated client player. Autoplay defaults OFF (respect the reader); the transcript shows by default
  // (SEO / AIO + a11y), and an operator can hide it.
  recording: [
    { key: 'recordingId', label: 'Recording', type: 'recordingPicker' },
    {
      key: 'display',
      label: 'Style',
      type: 'segmented',
      defaultValue: 'full',
      options: [
        { value: 'full', label: 'Full' },
        { value: 'compact', label: 'Compact' },
      ],
    },
    { key: 'autoplay', label: 'Autoplay', type: 'toggle', default: false },
    { key: 'showTranscript', label: 'Show transcript', type: 'toggle', default: true },
  ],
  divider: [],
  // The five DESIGN blocks (2026), now editable in the rail arranger. The rail's field kit is text / textarea
  // / url / images / links / features, so each block exposes its CORE authored content through those types;
  // the richer Puck-only controls (variant, scrim, body mode, per-card repeaters) keep sensible defaults in
  // the render adapter (space-profile-modules.tsx) until the arranger grows those field types.
  // The Banner (stored id `photoHero`). ADR-571 adds a HEIGHT primitive (Short | Medium | Tall) and a
  // DISPLAY segmented (how the copy sits relative to the photo: over it, beside it, or below it). Both are
  // declared FieldDefs — the editor renders the shared primitive control and the sanitizer validates the
  // stored value against the same declaration, so no bespoke panel JSX is needed (ADR-569 C6). The render
  // adapter (design-block-view.tsx) reads both and passes them to the PhotoHeroBlock component.
  photoHero: [
    { key: 'eyebrow', label: 'Eyebrow', type: 'text', placeholder: 'Small text above the headline' },
    { key: 'title', label: 'Headline', type: 'textarea', placeholder: 'The big opener' },
    { key: 'subtitle', label: 'Subtitle', type: 'textarea', placeholder: 'A line under the headline' },
    { key: 'image', label: 'Background photo', type: 'url', placeholder: 'https://', upload: true },
    { key: 'alt', label: 'Photo description', type: 'text', placeholder: 'Describe the photo' },
    { key: 'height', label: 'Height', type: 'height', defaultValue: 'medium' },
    {
      key: 'display',
      label: 'Content',
      type: 'segmented',
      defaultValue: 'overlay',
      options: [
        { value: 'overlay', label: 'Over photo' },
        { value: 'beside', label: 'Beside photo' },
        { value: 'below', label: 'Below photo' },
      ],
    },
    { key: 'buttonOn', label: 'Show button', type: 'toggle', default: true },
    { key: 'buttonLabel', label: 'Button label', type: 'text', placeholder: 'Get started' },
    { key: 'buttonUrl', label: 'Button link', type: 'url', placeholder: 'https://' },
  ],
  editorial: [
    { key: 'eyebrow', label: 'Eyebrow', type: 'text', placeholder: 'Small text above the heading' },
    { key: 'title', label: 'Heading', type: 'textarea', placeholder: 'Section heading' },
    { key: 'body', label: 'Body', type: 'textarea', placeholder: 'Write a paragraph or two' },
  ],
  // CARD GRID (2026 redesign — the SIMPLE block, ADR-585). Deliberately plain + manual, the opposite of the
  // Features highlight engine: a heading + subheading over a hand-authored row of image cards, with three
  // presentation controls (how many columns, whether the photo sits on top or to the left, and whether the
  // cards are rounded / shadowed). NO data source, NO layout modes — that flexibility is Features' job, so the
  // two blocks read + behave clearly apart. Backward compatible: an existing Card grid keeps its `title` +
  // `cards`; its legacy eyebrow / browse-link keys are simply ignored by the simple renderer.
  cardGrid: [
    { key: 'eyebrow', label: 'Eyebrow', type: 'text', placeholder: 'Small text above the heading' },
    { key: 'title', label: 'Heading', type: 'textarea', placeholder: 'What you offer' },
    { key: 'subtitle', label: 'Subheading', type: 'textarea', placeholder: 'A line under the heading' },
    { key: 'cards', label: 'Cards', type: 'cards' },
    { key: 'columns', label: 'Columns', type: 'segmented', defaultValue: '3', options: COLUMN_OPTIONS },
    {
      key: 'shape',
      label: 'Card shape',
      type: 'segmented',
      defaultValue: 'top',
      options: [
        { value: 'top', label: 'Image top' },
        { value: 'left', label: 'Image left' },
      ],
    },
    { key: 'rounded', label: 'Rounded corners', type: 'toggle', default: true },
    { key: 'shadow', label: 'Shadow', type: 'toggle', default: true },
  ],
  // PRODUCT CARD (Email Studio, Phase 4): a single data-bound product / offering. The `product` ref is set by
  // the search-by-owner picker (components/admin/email-studio/product-picker); the title / price / image / url
  // hold a SNAPSHOT taken when the product is picked, so a preview reads immediately AND a deleted product
  // still renders a graceful fallback. The compile path (lib/email-studio/product-block.ts) REFRESHES those
  // four from the live catalog at send time (the card is data-bound, so it never goes stale). `ctaLabel` is the
  // button text.
  productCard: [
    { key: 'product', label: 'Product', type: 'product' },
    { key: 'title', label: 'Title', type: 'text', placeholder: 'Pick a product to fill this in' },
    { key: 'price', label: 'Price', type: 'text', placeholder: 'Pulled from the product' },
    { key: 'image', label: 'Image', type: 'url', placeholder: 'https://', upload: true },
    { key: 'url', label: 'Link', type: 'url', placeholder: 'https://' },
    { key: 'ctaLabel', label: 'Button label', type: 'text', placeholder: 'View product' },
  ],
  // EVENT CARD and CIRCLE CARD (EMAIL-025): the Product card's siblings. The `event` / `circle` ref is set by
  // the search-a-Space picker; the other fields hold the SNAPSHOT taken at pick time (so the canvas reads at
  // once and a removed row still renders its last-known card), and lib/email-studio/data-blocks.ts refreshes
  // them from the live row at send time.
  eventCard: [
    { key: 'event', label: 'Event', type: 'event' },
    { key: 'title', label: 'Title', type: 'text', placeholder: 'Pick an event to fill this in' },
    { key: 'when', label: 'When', type: 'text', placeholder: 'Pulled from the event' },
    { key: 'where', label: 'Where', type: 'text', placeholder: 'Pulled from the event' },
    { key: 'image', label: 'Image', type: 'url', placeholder: 'https://', upload: true },
    { key: 'url', label: 'Link', type: 'url', placeholder: 'https://' },
    { key: 'ctaLabel', label: 'Button label', type: 'text', placeholder: 'RSVP' },
    // EMAIL-192 (canvas D4 "A live Event card with its settings"): what the card shows. Absent = shown.
    { key: 'showImage', label: 'Photo', type: 'toggle', default: true },
    { key: 'showWhen', label: 'Date and time', type: 'toggle', default: true },
    { key: 'showWhere', label: 'Place', type: 'toggle', default: true },
    { key: 'buttonOn', label: 'Button', type: 'toggle', default: true },
  ],
  circleCard: [
    { key: 'circle', label: 'Circle', type: 'circle' },
    { key: 'title', label: 'Name', type: 'text', placeholder: 'Pick a circle to fill this in' },
    { key: 'blurb', label: 'About', type: 'text', placeholder: 'Pulled from the circle' },
    { key: 'image', label: 'Image', type: 'url', placeholder: 'https://', upload: true },
    { key: 'url', label: 'Link', type: 'url', placeholder: 'https://' },
    { key: 'ctaLabel', label: 'Button label', type: 'text', placeholder: 'Join the circle' },
  ],
  // EMAIL-238: the email Gallery (registry `photoGrid`). The photos, one line that describes them (each photo's
  // alt text), and how many sit in a row. Rendered as plain tables by lib/email-studio/render.ts.
  photoGrid: [
    { key: 'images', label: 'Photos', type: 'images', upload: true },
    { key: 'alt', label: 'Photo description', type: 'text', placeholder: 'Describe the photos' },
    {
      key: 'columns',
      label: 'Photos in a row',
      type: 'segmented',
      defaultValue: '3',
      options: [
        { value: '2', label: '2' },
        { value: '3', label: '3' },
      ],
    },
  ],
  zigzag: [
    { key: 'eyebrow', label: 'Eyebrow', type: 'text', placeholder: 'Small text above the heading' },
    { key: 'title', label: 'Heading', type: 'textarea', placeholder: 'The story beat' },
    { key: 'body', label: 'Body', type: 'textarea', placeholder: 'Tell this part of the story' },
    { key: 'image', label: 'Photo', type: 'url', placeholder: 'https://', upload: true },
    { key: 'alt', label: 'Photo description', type: 'text', placeholder: 'Describe the photo' },
    {
      key: 'mediaSide',
      label: 'Photo side',
      type: 'segmented',
      defaultValue: 'left',
      options: [
        { value: 'left', label: 'Left' },
        { value: 'right', label: 'Right' },
      ],
    },
    IMAGE_ASPECT_FIELD,
  ],
  accentBeat: [
    { key: 'eyebrow', label: 'Eyebrow', type: 'text', placeholder: 'Small text above the headline' },
    { key: 'title', label: 'Headline', type: 'textarea', placeholder: 'The call to action' },
    { key: 'body', label: 'Message', type: 'textarea', placeholder: 'Say a bit more' },
    { key: 'buttonOn', label: 'Show button', type: 'toggle', default: true },
    { key: 'buttonLabel', label: 'Button label', type: 'text', placeholder: 'Join now' },
    { key: 'buttonUrl', label: 'Button link', type: 'url', placeholder: 'https://' },
  ],
  // The two TEXT design blocks (ADR-571). Each carries a single authored string; the rich size / weight /
  // color / shadow live on the shared C1 text-style bag (blockBearsText → the editor's Text style group).
  // The face is the theme's: a Space picks its fonts once, in its theme, not per heading.
  displayHeading: [
    { key: 'text', label: 'Heading', type: 'textarea', placeholder: 'A big, bold title' },
  ],
  prose: [
    { key: 'text', label: 'Paragraph', type: 'textarea', placeholder: 'Write a paragraph of body text' },
  ],
  // CONTACT FORM (lead capture, door 6). The operator authors every WORD on the form; what happens to
  // a submission is the engine's business and is deliberately not configurable here.
  //
  // 🔴 THERE IS NO "pre-tick the opt-in" FIELD, AND THERE MUST NOT BE. A pre-ticked consent box is not
  // consent in most of the places this ships, and the whole reason the contact-form door is not
  // consent-native (lib/crm/lead-capture.ts isMailableDoor) is that the sender's own tick is the only
  // thing that makes them mailable. An operator-flipped default would route straight around that.
  // `optInLabel` only changes the WORDS beside the box, never its starting state.
  contactForm: [
    { key: 'eyebrow', label: 'Eyebrow', type: 'text', placeholder: 'Small text above the heading' },
    { key: 'title', label: 'Heading', type: 'text', placeholder: 'Get in touch' },
    { key: 'body', label: 'Intro', type: 'textarea', placeholder: 'A line about what to write, or when you reply' },
    // The backdrop of the website Contact page's form hero (components/sites/house-sections.tsx); empty
    // falls back to the Space cover. The Space page's own form does not draw it.
    { key: 'image', label: 'Website Contact page photo', type: 'url', placeholder: 'https://', upload: true },
    { key: 'showPhone', label: 'Ask for a phone number', type: 'toggle', default: false },
    { key: 'showMessage', label: 'Ask for a message', type: 'toggle', default: true },
    { key: 'messageLabel', label: 'Message label', type: 'text', placeholder: 'Your message' },
    { key: 'optInLabel', label: 'Opt-in wording', type: 'text', placeholder: 'Email me about what’s happening' },
    { key: 'submitLabel', label: 'Button label', type: 'text', placeholder: 'Send' },
    { key: 'successMessage', label: 'Thank-you message', type: 'textarea', placeholder: 'Thanks. We will be in touch.' },
  ],
}

/** The header fields every DATA block carries (ADR-542): an EYEBROW (the small pre-text kicker) and a
 *  TITLE (the heading), which REPLACE what the block actually renders — its real eyebrow + heading —
 *  falling back to the block's default when left empty. This is the owner directive "edit the block's real
 *  eyebrow / title", not a second header stacked above it. */
const DATA_HEADER_FIELDS: readonly FieldDef[] = [
  { key: 'eyebrow', label: 'Eyebrow', type: 'text', placeholder: 'Small text above the title' },
  { key: 'title', label: 'Title', type: 'text', placeholder: 'The section heading' },
]

/** Per-id DATA-block field schemas that go BEYOND the eyebrow/title (ADR-542). About + Story are the
 *  space's identity prose: the owner writes the actual body right here (a `body` textarea, persisted in the
 *  authored bag and rendered by the block, taking precedence over the space's stored about/story data), so
 *  the section is never empty for want of a place to type. The eyebrow/title still lead. */
const DATA_BLOCK_FIELDS: Readonly<Record<string, readonly FieldDef[]>> = {
  // WHAT I GIVE BACK (SPL-05): the member only chooses WHICH pills show. The numbers are resolved server-side
  // and a zero never renders, so a switch can hide a stat but never invent one.
  memberContributions: [
    { key: 'showCrew', label: 'Show my Crew badge', type: 'toggle', default: true },
    { key: 'showEvents', label: 'Show events I have hosted', type: 'toggle', default: false },
    { key: 'showJourneys', label: 'Show Journeys I have finished', type: 'toggle', default: false },
    { key: 'showZaps', label: 'Show my Zaps', type: 'toggle', default: true },
  ],
  about: [
    ...DATA_HEADER_FIELDS,
    { key: 'body', label: 'About text', type: 'textarea', placeholder: 'A short intro to your space' },
  ],
  story: [
    ...DATA_HEADER_FIELDS,
    { key: 'body', label: 'Story text', type: 'textarea', placeholder: 'The longer story of your space' },
  ],
  // Function-backed blocks (ADR-573, item 5): the eyebrow / title header PLUS a data-source PICKER of the
  // Space's own live items, so the operator chooses WHICH offerings / events / team / journeys / circles the
  // section features. The picker's choices are the Space's real data (resolved server-side at edit time via
  // blockDataList); an empty pick shows every item (item 7). The `pickerBlock` names the block whose data
  // source feeds this picker (its own id here). When the Space has none of that function's items, the editor
  // shows a "Create ..." link instead (blockCreateHref).
  offerings: [
    ...DATA_HEADER_FIELDS,
    { key: 'items', label: 'Offerings to feature', type: 'picker', pickerBlock: 'offerings' },
    // The website's session cards each carry a booking button (the house theme, components/sites).
    { key: 'ctaLabel', label: 'Button label', type: 'text', placeholder: 'Book this session' },
  ],
  // MEMBERSHIPS: the header, the intro under it, the join button's label, and (on the website's community
  // band) a pull quote above the plans and a line of small print under them. Every word is the owner's.
  memberships: [
    ...DATA_HEADER_FIELDS,
    { key: 'body', label: 'Intro text', type: 'textarea', placeholder: 'Why people join' },
    { key: 'ctaLabel', label: 'Button label', type: 'text', placeholder: 'See memberships' },
    { key: 'quote', label: 'Quote', type: 'textarea', placeholder: 'A line that sums up your community' },
    { key: 'note', label: 'Small print', type: 'text', placeholder: 'A note under the plans' },
  ],
  // EVENTS (block upgrade): the header + picker, PLUS a three-way Layout (List = today's rows, the
  // default so saved pages never shift; Cards = the events index card treatment; Calendar = a month
  // grid) and a Columns count for the Cards layout. Both are declared enum primitives, so the editor
  // renders the shared segmented control and the sanitizer validates the stored value (ADR-569 C6).
  // MEMBER PROGRAMS (SPL-04): three switches, all OFF until the member turns a kind on. Only public Circles,
  // Journeys and Spaces ever show, whatever is switched on.
  memberPrograms: [
    ...DATA_HEADER_FIELDS,
    { key: 'showCircles', label: 'Show my Circles', type: 'toggle', default: false },
    { key: 'showJourneys', label: 'Show my Journeys', type: 'toggle', default: false },
    { key: 'showSpaces', label: 'Show my Spaces', type: 'toggle', default: false },
  ],
  events: [
    ...DATA_HEADER_FIELDS,
    { key: 'items', label: 'Events to feature', type: 'picker', pickerBlock: 'events' },
    {
      key: 'view',
      label: 'Layout',
      type: 'segmented',
      defaultValue: 'list',
      options: [
        { value: 'list', label: 'List' },
        { value: 'cards', label: 'Cards' },
        { value: 'calendar', label: 'Calendar' },
      ],
    },
    { key: 'columns', label: 'Columns', type: 'segmented', defaultValue: '3', options: COLUMN_OPTIONS },
  ],
  team: [...DATA_HEADER_FIELDS, { key: 'items', label: 'Team to feature', type: 'picker', pickerBlock: 'team' }],
  journeys: [...DATA_HEADER_FIELDS, { key: 'items', label: 'Journeys to feature', type: 'picker', pickerBlock: 'journeys' }],
  // DONATE (Space Spotlight): the header only; the fund and its amounts are set once, in the Donate tab's settings.
  donate: [...DATA_HEADER_FIELDS],
  // LINK CARDS (Space Spotlight): the header + a picker over every linkable item (block-data-sources
  // listLinkCards), so each card is one product / Journey / event / membership / the Book or Contact door.
  linkCards: [...DATA_HEADER_FIELDS, { key: 'items', label: 'Cards to show', type: 'picker', pickerBlock: 'linkCards' }],
  // CIRCLES (Circles block redesign): the header + picker, PLUS the same Columns control the Events
  // cards view carries. The block now draws the shared CircleCard, so the column count is the only
  // layout choice worth exposing — the card owns everything inside itself. Declared as the shared
  // enum primitive, so the editor control and the sanitizer both come from this one line (ADR-569 C6)
  // and cannot drift.
  circles: [
    ...DATA_HEADER_FIELDS,
    { key: 'items', label: 'Circles to feature', type: 'picker', pickerBlock: 'circles' },
    { key: 'columns', label: 'Columns', type: 'segmented', defaultValue: '3', options: COLUMN_OPTIONS },
  ],
}

/** The block ids whose data-block schema carries a data-source picker (ADR-573, item 5). The seed getter
 *  reads each of these blocks' live items + create-href so the editor can render the picker. Derived from
 *  the schema above so the two never drift. */
export const PICKER_DATA_BLOCK_IDS: readonly string[] = Object.entries(DATA_BLOCK_FIELDS)
  .filter(([, fields]) => fields.some((f) => f.type === 'picker'))
  .map(([id]) => id)

/** A content block is one whose category is `content` in the registry. */
function isContentBlock(block: EntityBlockDef): boolean {
  return block.category === 'content'
}

/** The content ids that draw their OWN white card (so the Background toggle DEFAULTS to on for them, and
 *  turning it off strips that card). Every DATA block also self-cards. The plain content blocks (Text,
 *  Heading, Links, Image, Gallery, Quote, Embed, Divider) draw no card, so their toggle defaults off and
 *  turning it ON adds a frame card. */
const SELF_CARDING_CONTENT_IDS: ReadonlySet<string> = new Set([
  'callout',
  'features',
  // The design blocks that draw their OWN filled background (a photo / an accent wash) default the Background
  // toggle ON, so turning it off strips that frame — true to what is on the page. The OPEN design blocks
  // (editorial / cardGrid / zigzag) render with no card by default, so they are deliberately ABSENT here: the
  // Background toggle defaults OFF and turning it ON wraps the block in a white card, so the control has a
  // real, visible effect on every block (the two flat TEXT design blocks displayHeading / prose match, and so
  // do Heading / Text).
  'photoHero',
  'accentBeat',
])

/** Whether a block renders its own white card by default (item 6). Drives the Background toggle's default
 *  state + write semantics so the control reads true to what is on the page. */
export function blockDrawsOwnCard(id: string): boolean {
  const block = entityBlockById(id)
  if (!block) return false
  return block.category === 'data' || SELF_CARDING_CONTENT_IDS.has(id)
}

/** THE BLOCKS WHOSE EVERY FIELD IS EDITED IN THE RAIL, because they have no inline slots on the canvas.
 *
 *  🔴 THIS SET IS ONE HALF OF A TWO-PART CONTRACT, AND IT IS HERE BECAUSE IT WAS PREVIOUSLY ONLY A HALF.
 *  A Space page edits a block's TEXT on the page itself (inline slots) and its SETTINGS in the rail, and the
 *  two lists are complements: `isStructuralField` in block-edit-panel.tsx drops text/textarea from the rail
 *  precisely because the canvas is about to offer them as slots. A block listed here has no slots — the canvas
 *  draws a faithful read-only preview of the published block instead (space-canvas-block's
 *  STRUCTURAL_PREVIEW_IDS, which now reads this set) — so for these ids the rail must keep the text or nobody
 *  can ever author it.
 *
 *  That is exactly what went wrong when `contactForm` joined the canvas side: the preview was correct (a form
 *  is not inline-authorable), but nothing added the matching rail exemption, so SEVEN of its nine fields —
 *  eyebrow, title, body, messageLabel, optInLabel, submitLabel, successMessage — were unreachable from every
 *  Space surface. The block shipped looking finished; only the AI re-seed could write to it.
 *
 *  Both consumers import this module already, so keeping the one set HERE is what stops the two halves
 *  drifting apart again. `rail-only-blocks.test.ts` pins the contract: no field of a member id may be
 *  unreachable. */
export const RAIL_ONLY_BLOCK_IDS: ReadonlySet<string> = new Set(['links', 'embed', 'recording', 'contactForm'])

/** Whether every field of `id` is authored in the rail (it has no canvas slots). See RAIL_ONLY_BLOCK_IDS. */
export function blockEditsAllFieldsInRail(id: string): boolean {
  return RAIL_ONLY_BLOCK_IDS.has(id)
}

/** The editable fields for a block id: the content schema for a content block, the quick fields for a data
 *  block, or [] for an unknown id. */
export function fieldsForBlock(id: string): readonly FieldDef[] {
  const block = entityBlockById(id)
  if (!block) return []
  if (isContentBlock(block)) return CONTENT_FIELDS[id] ?? []
  return DATA_BLOCK_FIELDS[id] ?? DATA_HEADER_FIELDS
}

/** A list a person fills item by item: links, gallery images, features, cards. An EMPTY one means "nothing
 *  here", unlike a `picker`, where empty means "show every item". So a tablet or phone setting may hold an
 *  empty one, and it hides the desktop list on that device instead of inheriting it (LIVE-4634). */
export function isAuthoredListField(field: Pick<FieldDef, 'type'>): boolean {
  return field.type === 'links' || field.type === 'images' || field.type === 'features' || field.type === 'cards'
}

/** The block ids that render NO stylable text, so the C1 text-style controls are hidden for them: a raw
 *  image, an image gallery, a horizontal rule, and an external embed. EVERY other block — the plain content
 *  blocks (Heading, Text, Quote, Callout, Features), the design blocks, AND the live DATA blocks (About,
 *  Story, Offerings, Contact, ...) — bears text worth styling, and the render frame now applies the text
 *  style to the block's descendant text, so the controls take effect there too. */
const NO_TEXT_BLOCK_IDS: ReadonlySet<string> = new Set(['image', 'gallery', 'divider', 'embed'])

/** Whether a block bears text and so exposes the C1 text-style controls (size / weight / align / color /
 *  shadow). True for every real block EXCEPT the purely-visual ones (image / gallery / divider / embed), so
 *  an operator can style the text on any content, design, or data block (Fix: "settings for any text"). */
export function blockBearsText(id: string): boolean {
  const block = entityBlockById(id)
  if (!block) return false
  return !NO_TEXT_BLOCK_IDS.has(id)
}

/** Whether a block supports the ALIGNMENT control (item 5 audit). Alignment sets text-align on the block
 *  wrapper, which only does anything for a block that carries inline TEXT; a full-width visual block (image,
 *  gallery, divider, embed) has nothing to align, so the editor hides the control there. Same set as
 *  blockBearsText, expressed as its own name so the editor reads by intent. */
export function blockSupportsAlign(id: string): boolean {
  return blockBearsText(id)
}

/** Whether a block supports the BACKGROUND (card) control (item 5 audit). Every real block can gain / strip a
 *  card EXCEPT the Divider, which is a hairline rule — a card around it is meaningless, so the editor hides
 *  the control for it. */
export function blockSupportsBackground(id: string): boolean {
  const block = entityBlockById(id)
  if (!block) return false
  return id !== 'divider'
}

/** The PER-ELEMENT text roles a block exposes (ADR-580, item 4). A block listed here has more than one
 *  distinct authored text element, so the editor gives it one text-style bag PER role (Eyebrow / Heading /
 *  Text) and the render targets each element separately (textByRoleClass). Every OTHER text-bearing block
 *  (the single-text content blocks Heading / Text / Quote, and the live DATA blocks whose body is data)
 *  returns [] and keeps the single whole-block `text` bag. Explicit (not derived) so the role set is exactly
 *  what each block actually renders — no drift from a field-key heuristic. */
const BLOCK_TEXT_ROLES: Readonly<Record<string, readonly TextRole[]>> = {
  // The design blocks carry an eyebrow, a heading, and body copy.
  photoHero: ['eyebrow', 'heading', 'body'],
  editorial: ['eyebrow', 'heading', 'body'],
  // Card grid (ADR-585) simplified to a heading + subheading, so it styles just those two roles.
  cardGrid: ['heading', 'body'],
  zigzag: ['eyebrow', 'heading', 'body'],
  accentBeat: ['eyebrow', 'heading', 'body'],
  // The two multi-element content blocks. Callout is a heading + body (no eyebrow). Features now leads with an
  // eyebrow (email overhaul), then its items' titles (heading role) + texts (body role).
  callout: ['heading', 'body'],
  features: ['eyebrow', 'heading', 'body'],
}

/** The ordered per-element text roles for a block id, or [] when the block styles its text as one whole
 *  (a single-text content block or a live data block). Drives the editor (per-role groups vs the single
 *  Text style group) and the render (textByRoleClass). Pure. */
export function blockTextRoles(id: string): readonly TextRole[] {
  return BLOCK_TEXT_ROLES[id] ?? []
}

/** The owner's authored header OVERRIDE for a DATA block: the `eyebrow` field maps to the block's real
 *  eyebrow, the `title` field to its real heading. Each is undefined when blank, so the block keeps its own
 *  default (the wrapper owns the fallback copy — one source, no drift). Pure; used by the render path so a
 *  data block draws the owner's real header instead of a separate one stacked above it (ADR-542). */
export function resolveDataHeader(
  id: string,
  props: Record<string, unknown> | undefined,
): { eyebrow?: string; heading?: string } {
  void id
  const eyebrow = typeof props?.eyebrow === 'string' && props.eyebrow.trim() ? props.eyebrow.trim() : undefined
  const heading = typeof props?.title === 'string' && props.title.trim() ? props.title.trim() : undefined
  return { eyebrow, heading }
}

/** The picker SELECTION for a block's authored bag (ADR-573, item 5): the operator's chosen item ids, as a
 *  clean `string[]`, or [] when none is stored. Pure; the render intersects these with the block's LIVE ids
 *  (resolvePickedIds) so a stale / removed item never renders. */
export function pickerSelection(props: Record<string, unknown> | undefined, key = 'items'): string[] {
  const v = props?.[key]
  if (!Array.isArray(v)) return []
  return v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
}

/** Resolve the picker's stored selection against the block's LIVE item ids (ADR-573, items 5 + 7): keep the
 *  selected ids that still exist, in the operator's chosen ORDER; an empty / all-stale selection falls back
 *  to EVERY live id (the "show everything" default, item 7). Pure + fail-safe: a tampered / removed id is
 *  simply dropped, so the render only ever draws real items. */
export function resolvePickedIds(selected: readonly string[], liveIds: readonly string[]): string[] {
  const live = new Set(liveIds)
  const kept = selected.filter((id) => live.has(id))
  return kept.length ? kept : [...liveIds]
}

// ── URL safety ────────────────────────────────────────────────────────────────────────────────────────

/** A base that cannot resolve, used only to turn a relative path into a parsed URL. `.invalid` is
 *  reserved by RFC 2606, so nothing is fetchable from it even if one ever leaked into an href.
 *  Same constant, same reasoning, as lib/safe-image-src.ts — and FIXED rather than
 *  window.location.origin, so this helper answers identically on the server and in the browser. */
const RELATIVE_BASE = 'https://relative.invalid'

/** Keep only a safe href: http(s), mailto, tel, or a same-origin relative path (`/` or `#`). Everything
 *  else (javascript:, data:, vbscript:, protocol-relative) becomes '' so it never reaches an href/src.
 *
 *  PARSED, not prefix-matched. A leading `/` is not proof of same-origin: `//evil.com/x` is
 *  protocol-relative and `/\evil.com` folds into the same thing under the URL parser's backslash
 *  fix-up. The `startsWith('/')` test this function used to open with returned both verbatim, which
 *  made the sentence above a guarantee the body did not keep — and a shared helper that documents an
 *  origin guarantee it does not provide is wrong for the next caller, not just for this one. Resolving
 *  against a base that cannot exist and keeping the value only while the origin is still that base is
 *  the shape lib/safe-image-src.ts uses for <img src>. What comes back from that branch is the
 *  parser's own path, not the caller's string — the check and the returned value have to agree, or
 *  the caller gets back the exact text the check just refused to trust.
 *
 *  The absolute branch parses too (the scheme comes from the URL parser, not from reading the first
 *  characters) but hands back the caller's string, NOT `u.toString()`. It is the one place this
 *  deliberately differs from safe-image-src: an allowlisted scheme has no origin left to hide, and
 *  sanitizeBlockContent WRITES this value to storage and defaults a links row's label to it — so
 *  normalising here would rewrite what an operator typed and publish `https://x.com/` as the visible
 *  label of a link they entered as `https://x.com`. A cosmetic edit to member-visible copy is not
 *  something a URL guard should be making on its own.
 *
 *  `#...` is returned untouched on purpose: a fragment carries no origin, and resolving it would
 *  rewrite an in-page `#section` into `/#section`, which is a different page anywhere but the root. */
export function safeUrl(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const v = raw.trim()
  if (!v) return ''
  if (v.startsWith('#')) return v
  try {
    if (v.startsWith('/')) {
      const u = new URL(v, RELATIVE_BASE)
      return u.origin === RELATIVE_BASE ? `${u.pathname}${u.search}${u.hash}` : ''
    }
    return /^(?:https?|mailto|tel):$/.test(new URL(v).protocol) ? v : ''
  } catch {
    return ''
  }
}

// ── Image values: a URL string OR an AssetRef (ADR-1245) ────────────────────────────────────────────────
// The Puck page editor stores a picked Loom image as { assetId, url } (lib/library/asset-ref.ts, ADR-1130)
// so a later edit of the asset re-points every document that references it. This block system stored a
// bare URL string, and sanitizeBlockContent coerced every image field through safeUrl, which returns ''
// for an object: a picker that started writing the ref here did not store a broken reference, it stored
// NOTHING, and the image vanished on save with no error anywhere (HYG-066). These two functions are the
// seam: an image field now holds `string | AssetRef`, the sanitizer preserves a well-formed ref with the
// SAME shape it arrived in, and every renderer reads the URL through safeImageUrl. A legacy string is
// unchanged on both paths, so no stored document needs rewriting.

/** The renderable, safe URL of a stored image value: a string passes through safeUrl exactly as before; a
 *  ref yields its cached URL, guarded the same way; anything else is ''. The ONE image read on this side. */
export function safeImageUrl(raw: unknown): string {
  return safeUrl(assetRefUrl(raw))
}

/** Sanitize one stored image value to `string | AssetRef`, or undefined when nothing safe survives. A ref
 *  is kept ONLY when its id is a bounded string and its cached url passes safeUrl; it comes back with the
 *  keys it arrived with (`alt` only when present), never re-shaped, so a stored document round-trips
 *  byte-for-byte. A string is safeUrl as before. Pure + total. */
function sanitizeImageValue(raw: unknown): AssetValue | undefined {
  if (isAssetRef(raw)) {
    const assetId = str(raw.assetId, MAX_LABEL)
    const url = safeUrl(raw.url)
    if (!assetId || !url) return undefined
    const out: AssetRef = { assetId, url }
    const alt = typeof raw.alt === 'string' ? raw.alt.slice(0, MAX_LABEL) : ''
    if (alt) out.alt = alt
    return out
  }
  const u = safeUrl(raw)
  return u || undefined
}

// ── Inline rich text (Email Studio canvas, Slice A) ─────────────────────────────────────────────────────
// A `textarea` content field edited on the WYSIWYG email canvas (Tiptap) now stores LIMITED inline HTML, not
// plain text. This is the ONE sanitizer both the SAVE path and the email RENDERER run, so the stored value
// and the rendered value are always the same allowlisted string (defence in depth: sanitize on write AND
// re-sanitize on read, since a stored blob is user-originated and never trusted — mirrors the fail-safe care
// in sanitizeBlockContent / layout.ts). ALLOWLIST: <b> <strong> <i> <em> and <a href> (safe href only) and
// <br>. EVERYTHING else is escaped as text; every disallowed tag is dropped (its inner text survives, so a
// <script> becomes inert visible text); every attribute except a safe <a href> is stripped; every href runs
// through safeUrl (so javascript: / data: never reach an href). Unclosed marks are auto-closed. Pure + total.

/** Escape a string for a safe HTML text/attribute context (local copy — block-content stays framework-free). */
function escapeHtmlText(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** The inline formatting marks the rich editor may store (canonicalised, attribute-free on output). */
const RICH_INLINE_TAGS: ReadonlySet<string> = new Set(['b', 'strong', 'i', 'em'])

/** Pull a raw href value out of an `<a ...>` tag's attribute blob (quoted or bare). */
function extractHref(attrs: string): string {
  const m = /href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(attrs)
  if (!m) return ''
  return m[1] ?? m[2] ?? m[3] ?? ''
}

/**
 * Sanitize a rich inline value to the safe allowlist HTML string (see the module note above). Idempotent, so
 * it is safe to run on save AND on every render. Bounds to MAX_RICH_TEXT. Pure + total: never throws, and a
 * non-string yields ''.
 */
export function sanitizeInlineHtml(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  // DECODE-FIRST (idempotency + self-heal): escapeHtmlText below escapes `&` `<` `>` `"` `'`, so running
  // sanitize on save AND on render used to COMPOUND — `"` -> `&quot;` -> `&amp;quot;` -> ... a new layer
  // every round-trip (the entity corruption bug). Decoding any existing entity artifacts back to their
  // characters FIRST, then re-escaping once, makes sanitize idempotent (`sanitize(sanitize(x)) == sanitize(x)`)
  // AND heals values already double/triple-escaped in storage. Security is unchanged: a decoded `<script>`
  // still hits the tag allowlist below and is dropped, its text escaped.
  const input = decodeEntitiesDeep(raw).slice(0, MAX_RICH_TEXT)
  const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>/g
  const open: string[] = []
  let out = ''
  let last = 0
  const text = (s: string) => {
    if (s) out += escapeHtmlText(s).replace(/\r?\n/g, '<br>')
  }
  let m: RegExpExecArray | null
  while ((m = tagRe.exec(input)) !== null) {
    text(input.slice(last, m.index))
    last = tagRe.lastIndex
    const closing = m[1] === '/'
    const name = m[2].toLowerCase()
    const attrs = m[3] ?? ''
    if (name === 'br') {
      if (!closing) out += '<br>'
      continue
    }
    if (name === 'a') {
      if (closing) {
        const idx = open.lastIndexOf('a')
        if (idx !== -1) {
          out += '</a>'
          open.splice(idx, 1)
        }
      } else {
        const href = safeUrl(extractHref(attrs))
        if (href) {
          out += `<a href="${escapeHtmlText(href)}" rel="noopener noreferrer">`
          open.push('a')
        }
        // An unsafe / missing href drops the tag; the link's inner text still survives.
      }
      continue
    }
    if (RICH_INLINE_TAGS.has(name)) {
      if (closing) {
        const idx = open.lastIndexOf(name)
        if (idx !== -1) {
          out += `</${name}>`
          open.splice(idx, 1)
        }
      } else {
        out += `<${name}>`
        open.push(name)
      }
      continue
    }
    // Any other tag (script, div, span, img, on*-carrying element, ...) is dropped; its inner text is escaped
    // as ordinary text on the next iteration.
  }
  text(input.slice(last))
  // Auto-close any marks left open so a stray `<b>` never bleeds into the rest of the document.
  for (let i = open.length - 1; i >= 0; i--) out += `</${open[i]}>`
  return out.trim()
}

/** Decode the 5 entities escapeHtmlText emits, back to their characters. `&amp;` LAST so an escaped `&lt;`
 *  (stored as `&amp;lt;`) round-trips to the literal `&lt;` rather than being over-decoded to `<`. */
function decodeInlineEntities(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

/** Decode entity artifacts REPEATEDLY until the string stabilises, so a value that was escaped N times
 *  (`&amp;amp;quot;` etc.) fully heals back to its characters, not just one layer. Bounded so a pathological
 *  input can never loop. This is what makes sanitizeInlineHtml idempotent under save+render. Pure + total. */
function decodeEntitiesDeep(s: string): string {
  let prev = s
  for (let i = 0; i < 6; i++) {
    const next = decodeInlineEntities(prev)
    if (next === prev) break
    prev = next
  }
  return prev
}

/** The entity artifacts escapeHtmlText emits, as a detector (any one present). */
const ENTITY_ARTIFACT_RE = /&(?:quot|#39|amp|lt|gt);/
/** The inline marks a rich value legitimately carries — if a stored value has one of these it is REAL markup,
 *  not a double-escape artifact, so it is left alone. */
const REAL_INLINE_TAG_RE = /<\/?(?:b|strong|i|em|a|br)\b/i

/** Heal a value that was DOUBLE-ESCAPED once (the regression where a plain-rendered field was authored through
 *  a rich editor and its text stored as HTML entities). When the value carries entity artifacts (`&quot;`
 *  `&#39;` `&amp;` `&lt;` `&gt;`) but NO real inline tag, the entities are literal text that should display as
 *  their characters, so decode them ONCE. A value with real markup (or none / no artifacts) is returned
 *  untouched, so this is safe to run before EITHER the plain render OR sanitizeInlineHtml on the rich render
 *  (it never strips a legitimate mark). Pure + total; a non-string yields ''. */
export function decodeLegacyEntities(raw: unknown): string {
  const v = typeof raw === 'string' ? raw : ''
  if (!v || REAL_INLINE_TAG_RE.test(v) || !ENTITY_ARTIFACT_RE.test(v)) return v
  // Deep-decode so a value escaped N times (`&amp;amp;quot;`) fully heals, not just one layer.
  return decodeEntitiesDeep(v)
}

/** The (blockId → field keys) whose PUBLISHED render honours inline HTML (rendered through
 *  dangerouslySetInnerHTML of sanitized inline HTML: ContentBlockView's InlineRichText and design.tsx's
 *  InlineRich). ONLY these fields may be authored in the canvas RICH mode (Bold / Italic / Link + getHTML);
 *  every OTHER textarea renders as PLAIN text (a data block's body, a design heading, a card subheading), so
 *  authoring it rich would store literal entities the plain render shows verbatim. A Map (not an object) so a
 *  block id is only ever a lookup key, never a write property (no remote-property-injection). */
const INLINE_HTML_FIELDS: ReadonlyMap<string, ReadonlySet<string>> = new Map<string, ReadonlySet<string>>([
  // Content blocks rendered by ContentBlockView's InlineRichText.
  ['text', new Set(['text'])],
  ['callout', new Set(['body'])],
  ['quote', new Set(['text'])],
  // Design blocks rendered by design.tsx's InlineRich (subtitle / lead / body / prose text).
  ['photoHero', new Set(['subtitle'])],
  ['editorial', new Set(['body'])],
  ['zigzag', new Set(['body'])],
  ['accentBeat', new Set(['body'])],
  ['prose', new Set(['text'])],
])

/** Whether a block's field renders through the inline-HTML path (so the canvas may edit it RICH). Every field
 *  not listed renders as PLAIN text and must be edited in the canvas plain mode, so bold / link / entities are
 *  never stored where the page would show them literally. Pure. */
export function fieldRendersInlineHtml(blockId: string, key: string): boolean {
  return INLINE_HTML_FIELDS.get(blockId)?.has(key) ?? false
}

/**
 * The PLAIN-TEXT projection of an inline rich value (the text/plain alternative for the email). Uses the SAME
 * tag TOKENIZER as sanitizeInlineHtml and emits ONLY the text nodes: every tag is dropped, `<br>` becomes a
 * newline, and the escaped entities are decoded. Because it reconstructs from tokenized text runs rather than
 * stripping tags with a catch-all `replace(/<[^>]+>/g, '')`, malformed or nested markup can never leak a tag
 * (or a `<script`) into the output — the projection is complete by construction. Pure + total; non-string → ''.
 */
export function inlineHtmlToText(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const input = raw.slice(0, MAX_RICH_TEXT)
  const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>/g
  let out = ''
  let last = 0
  let m: RegExpExecArray | null
  while ((m = tagRe.exec(input)) !== null) {
    out += input.slice(last, m.index)
    last = tagRe.lastIndex
    // A self-closing / opening <br> becomes a newline; every other tag contributes no text.
    if (m[2].toLowerCase() === 'br' && m[1] !== '/') out += '\n'
  }
  out += input.slice(last)
  return decodeInlineEntities(out).trim()
}

// ── Content sanitize ──────────────────────────────────────────────────────────────────────────────────

const MAX_TEXT = 2000
/** The bound on a RICH text value (a Text / Prose body, an email story). It was MAX_TEXT, and a long email
 *  section was cut at 2,000 characters on save with no warning: a Space owner's newsletter story ended
 *  mid-sentence (EMAIL-104). Long-form writing gets room; labels and data-block text keep MAX_TEXT. */
export const MAX_RICH_TEXT = 20_000
const MAX_ITEMS = 24
const MAX_LABEL = 120

function str(raw: unknown, max: number): string {
  return typeof raw === 'string' ? raw.slice(0, max).trim() : ''
}

/** Sanitize one link row to `{ label, url }`, dropping it (null) when it has no safe url. */
/** How one link is drawn (LIVE-2454, owner ruling 2026-11-19: a Links-block default plus a per-link override).
 *  `main` is the one big filled button at the top of a Spotlight, the owner's own pick; `button`, `card` and
 *  `text` are the everyday looks. Each theme draws them in its own colours. */
export const LINK_STYLES = ['main', 'button', 'card', 'text'] as const
export type LinkStyle = (typeof LINK_STYLES)[number]
export function asLinkStyle(v: unknown): LinkStyle | null {
  return typeof v === 'string' && (LINK_STYLES as readonly string[]).includes(v) ? (v as LinkStyle) : null
}

/** A sanitized link: a label, a safe address and, only when the owner set one, its own style. */
function sanitizeLink(raw: unknown): { label: string; url: string; style?: LinkStyle } | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const url = safeUrl(o.url)
  if (!url) return null
  const style = asLinkStyle(o.style)
  return { label: str(o.label, MAX_LABEL) || url, url, ...(style ? { style } : {}) }
}

/** A sanitized Features item (ADR-585): an icon token OR an image, a title + text, plus OPTIONAL price, a
 *  whole-item link, and a CTA label (the CTA renders as a button over `link`). Every optional sub-field is
 *  present only when it survives sanitize, so the stored blob stays sparse and legacy rows (icon + title +
 *  text [+ link]) round-trip unchanged. `price` + `link` are auto-filled when the item is sourced from an
 *  offering / event / tier (resolveFeatureSourceItems). */
interface SanitizedFeature {
  icon: string
  /** A URL string or an AssetRef (ADR-1245); read it through safeImageUrl. */
  image?: AssetValue
  title: string
  text: string
  price?: string
  link?: string
  cta?: string
}

/** A sanitized Card-grid card (email overhaul, 2026): a PHOTO card (image) OR a STAT box ({ value, label }),
 *  plus a title + text, an optional whole-card link, and an optional separate button. Every sub-field is
 *  present only when it survives sanitize, so the blob stays sparse and legacy cards (icon + title + text)
 *  round-trip. */
interface SanitizedCard {
  icon?: string
  /** A URL string or an AssetRef (ADR-1245); read it through safeImageUrl. */
  image?: AssetValue
  stat?: { value: string; label: string }
  title: string
  text: string
  link?: string
  button?: { label: string; href: string }
}

/** Sanitize one Features item to a `SanitizedFeature` (ADR-542 → ADR-585), dropping it (null) when it carries
 *  nothing to show (no title, text, or image). `icon` is a short free-text token (a Lucide icon name or an
 *  emoji); it is bounded and never used as an object key. `image`/`link` are kept only when they are safe
 *  urls; `price` + `cta` are bounded free text. Additive + fail-safe: a legacy row ({ icon, title, text
 *  [, link] }) round-trips unchanged. */
function sanitizeFeature(raw: unknown): SanitizedFeature | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const title = str(o.title, MAX_LABEL)
  const text = str(o.text, MAX_TEXT)
  const image = sanitizeImageValue(o.image)
  if (!title && !text && !image) return null
  const out: SanitizedFeature = { icon: str(o.icon, 40), title, text }
  if (image) out.image = image
  const price = str(o.price, MAX_LABEL)
  if (price) out.price = price
  const link = safeUrl(o.link)
  if (link) out.link = link
  const cta = str(o.cta, MAX_LABEL)
  if (cta) out.cta = cta
  return out
}

/** Sanitize one Card-grid card to a `SanitizedCard`, dropping it (null) when it carries nothing to show (no
 *  title, text, image, stat, or icon). Additive + fail-safe: a legacy card ({ icon, title, text }) survives
 *  unchanged, and the new photo / stat / link / button fields are each kept only when valid + safe. */
function sanitizeCard(raw: unknown): SanitizedCard | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const title = str(o.title, MAX_LABEL)
  const text = str(o.text, MAX_TEXT)
  const icon = str(o.icon, 40)
  const image = sanitizeImageValue(o.image)
  let stat: { value: string; label: string } | undefined
  if (o.stat && typeof o.stat === 'object' && !Array.isArray(o.stat)) {
    const so = o.stat as Record<string, unknown>
    const value = str(so.value, MAX_LABEL)
    const label = str(so.label, MAX_LABEL)
    if (value || label) stat = { value, label }
  }
  if (!title && !text && !icon && !image && !stat) return null
  const out: SanitizedCard = { title, text }
  if (icon) out.icon = icon
  if (image) out.image = image
  if (stat) out.stat = stat
  const link = safeUrl(o.link)
  if (link) out.link = link
  if (o.button && typeof o.button === 'object' && !Array.isArray(o.button)) {
    const bo = o.button as Record<string, unknown>
    const label = str(bo.label, MAX_LABEL)
    const href = safeUrl(bo.href)
    if (label) out.button = { label, href }
  }
  return out
}

/** A sanitized product reference (Email Studio Phase 4): the picked product's id plus an optional owner hint
 *  (which catalog it came from), used by the compile path to refresh the card from the live catalog. Every
 *  field is bounded; `id` is never used as an object key. */
interface SanitizedProductRef {
  id: string
  ownerKind?: 'profile' | 'space' | 'platform'
  ownerId?: string
}

/** Sanitize a product reference to `{ id, ownerKind?, ownerId? }`, dropping it (null) when there is no id.
 *  `ownerKind` is kept only when it is one of the known catalog owners; ids are bounded free text (never used
 *  as a key). Pure + total. */
function sanitizeProductRef(raw: unknown): SanitizedProductRef | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  const id = str(o.id, MAX_LABEL)
  if (!id) return null
  const out: SanitizedProductRef = { id }
  const ownerKind = str(o.ownerKind, 40)
  if (ownerKind === 'profile' || ownerKind === 'space' || ownerKind === 'platform') out.ownerKind = ownerKind
  const ownerId = str(o.ownerId, MAX_LABEL)
  if (ownerId) out.ownerId = ownerId
  return out
}

/**
 * Validate a block's authored content bag against its field schema (unknown keys dropped, values coerced +
 * bounded, urls made safe). Returns undefined when nothing usable survives, so the stored blob stays sparse.
 * PURE + total.
 */
export function sanitizeBlockContent(id: string, raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const o = raw as Record<string, unknown>
  const out: Record<string, unknown> = {}
  // A CONTENT block's textarea (Text / Callout / Quote AND the design blocks) is authored on the WYSIWYG
  // canvas and rendered as inline rich HTML (ContentBlockView / DesignBlockView run sanitizeInlineHtml on
  // read), so its stored value is sanitized to the SAME allowlist on SAVE — defence in depth, and so bold /
  // italic / link typed on the canvas survives. A DATA block's body (About / Story) renders as plain text,
  // so it keeps the plain-text projection (storing <br> / marks there would show literally).
  const block = entityBlockById(id)
  const richText = block ? isContentBlock(block) : false
  for (const field of fieldsForBlock(id)) {
    const v = o[field.key]
    switch (field.type) {
      case 'text':
        if (str(v, MAX_LABEL)) out[field.key] = str(v, MAX_LABEL)
        break
      case 'textarea': {
        // Content / design blocks store allowlisted inline HTML; data blocks store bounded plain text.
        if (richText) {
          const html = sanitizeInlineHtml(v)
          if (html) out[field.key] = html
        } else {
          const t = str(v, MAX_TEXT)
          if (t) out[field.key] = t
        }
        break
      }
      case 'url': {
        // An IMAGE field (`upload` on the schema) may hold an AssetRef as well as a URL string (ADR-1245);
        // the ref is preserved in the shape it arrived. A plain link field is a URL string and nothing else.
        if (field.upload) {
          const img = sanitizeImageValue(v)
          if (img) out[field.key] = img
          break
        }
        const u = safeUrl(v)
        if (u) out[field.key] = u
        break
      }
      case 'embedUrl': {
        // A media-embed link: keep the raw share URL ONLY when it resolves to a known embed provider or a
        // supported link-card host. An arbitrary URL is dropped, so it can NEVER become an iframe src
        // (ADR-437) — the renderer re-derives a reconstructed, host-allowlisted src from this on read.
        if (typeof v === 'string' && (parseEmbedUrl(v) || parseLinkCard(v))) out[field.key] = v.trim().slice(0, 400)
        break
      }
      case 'toggle': {
        // Persist a boolean toggle ONLY when it differs from the field's default (keeps the blob sparse):
        // the button toggles default ON, so only an explicit `false` is stored. A non-boolean / matching
        // value is dropped, so the default stands on read.
        const def = field.default ?? false
        if (typeof v === 'boolean' && v !== def) out[field.key] = v
        break
      }
      case 'segmented':
      case 'align':
      case 'height':
      case 'buttonOrientation':
      case 'color':
      case 'shadow':
      case 'margin': {
        // An enum primitive (ADR-569 C6): keep the value only when it is one of the field's allowed values
        // AND differs from the declared default (sparse). The allowlist comes from the field declaration, so
        // a tampered blob can only ever store a known token — no raw value reaches the render.
        const allowed = primitiveValues(field)
        const def = field.defaultValue ?? allowed?.[0]
        if (typeof v === 'string' && allowed?.includes(v) && v !== def) out[field.key] = v
        break
      }
      case 'recordingPicker': {
        // Airwaves (ADR-608): one Recording id, a bounded string. The choices are the Space's live
        // Recordings (resolved at edit time), so no allowlist is pinned here; the id is coerced to a bounded
        // string and the RENDERER resolves it through the gated resolve route (an unknown / stale id simply
        // renders nothing). A blank value is dropped so the block stays sparse.
        const id = str(v, MAX_LABEL)
        if (id) out[field.key] = id
        break
      }
      case 'picker': {
        // A data-source picker (ADR-573, item 5): the SELECTED item ids as a bounded, de-duped string[].
        // The choices are the Space's live data (resolved at edit time), so the schema cannot pin an
        // allowlist here — each id is coerced to a bounded string and de-duped, and the RENDER intersects
        // the stored ids with the block's current live id set (so a stale / tampered id shows nothing).
        // An empty result is dropped so the block falls back to "show every item" (item 7).
        if (Array.isArray(v)) {
          const seen = new Set<string>()
          const ids: string[] = []
          for (const raw of v.slice(0, MAX_ITEMS)) {
            const id = str(raw, MAX_LABEL)
            if (id && !seen.has(id)) {
              seen.add(id)
              ids.push(id)
            }
          }
          if (ids.length) out[field.key] = ids
        }
        break
      }
      case 'links': {
        const items = Array.isArray(v)
          ? v.slice(0, MAX_ITEMS).map(sanitizeLink).filter((x): x is NonNullable<ReturnType<typeof sanitizeLink>> => x !== null)
          : []
        if (items.length) out[field.key] = items
        break
      }
      case 'images': {
        // Each gallery entry is a URL string or an AssetRef (ADR-1245); an entry that survives keeps its shape.
        const imgs = Array.isArray(v)
          ? v.slice(0, MAX_ITEMS).map(sanitizeImageValue).filter((u): u is AssetValue => u !== undefined)
          : []
        if (imgs.length) out[field.key] = imgs
        break
      }
      case 'features': {
        const items = Array.isArray(v)
          ? v.slice(0, MAX_ITEMS).map(sanitizeFeature).filter((x): x is SanitizedFeature => x !== null)
          : []
        if (items.length) out[field.key] = items
        break
      }
      case 'cards': {
        const items = Array.isArray(v)
          ? v.slice(0, MAX_ITEMS).map(sanitizeCard).filter((x): x is SanitizedCard => x !== null)
          : []
        if (items.length) out[field.key] = items
        break
      }
      case 'product':
      case 'event':
      case 'circle': {
        // A single data-bound reference (the Product card, Phase 4; its Event and Circle siblings, EMAIL-025).
        // Kept only when it carries an id.
        const ref = sanitizeProductRef(v)
        if (ref) out[field.key] = ref
        break
      }
    }
  }
  return Object.keys(out).length ? out : undefined
}

// ── Map sanitize (keyed by block id — the allowlist that blocks prototype pollution) ──────────────────

// The allowlist of every real block id, as a Set. Gating a user-originated key on `KNOWN_BLOCK_IDS.has`
// makes the written property name a fixed, safe value (mirrors lib/entity-blocks/layout.ts KNOWN_SLOT_IDS)
// — a bad key like `__proto__` is never a registry id, so it can never reach an object property (CodeQL
// js/remote-property-injection). A membership Set is the pattern the analysis recognises as a sanitizer.
export const KNOWN_BLOCK_IDS: ReadonlySet<string> = new Set(ENTITY_BLOCKS.map((b) => b.id))

/** Validate the whole per-block content map. Iterates the ALLOWLIST (not the raw object), so every written
 *  key is a fixed registry id — a user key can only be READ, never used as a write property name (no
 *  remote property injection). Each value is sanitized to its schema. Returns undefined when empty. */
export function sanitizeContentMap(raw: unknown): Record<string, Record<string, unknown>> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const src = raw as Record<string, unknown>
  const out: Record<string, Record<string, unknown>> = {}
  for (const id of KNOWN_BLOCK_IDS) {
    if (!Object.hasOwn(src, id)) continue
    const clean = sanitizeBlockContent(id, src[id])
    if (clean) out[id] = clean
  }
  return Object.keys(out).length ? out : undefined
}

/** Validate the whole per-block style map. Iterates the ALLOWLIST (see sanitizeContentMap), so a user key
 *  is only ever read. Returns undefined when empty. */
export function sanitizeStyleMap(raw: unknown): Record<string, BlockStyle> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const src = raw as Record<string, unknown>
  const out: Record<string, BlockStyle> = {}
  for (const id of KNOWN_BLOCK_IDS) {
    if (!Object.hasOwn(src, id)) continue
    const clean = sanitizeBlockStyle(src[id])
    if (clean) out[id] = clean
  }
  return Object.keys(out).length ? out : undefined
}

// ── Style → utility-class mapping (ADR-569) ─────────────────────────────────────────────────────────────
// The ONE place a style token becomes a Tailwind utility. The render frame (BlockStyleFrame) and the editor
// controls both read these, so the class a swatch previews is always the class the page renders — no drift,
// no hardcoded hex (every class resolves to a DAWN semantic token / spacing scale). Each map is keyed on a
// FIXED enum value the sanitizer already guaranteed, so the literal strings are safe to concatenate.

/** The DEFAULT top/bottom margin a block-frame applies when the operator has not set one (ADR-569 C2/C3).
 *  It is `none` because the base inter-block RHYTHM is owned by the grid stack (entity-grid's `space-y-*`,
 *  bumped to a comfortable step for C2 so a fresh page is not cramped). Keeping the frame default `none`
 *  avoids DOUBLE-counting that rhythm; the C3 control then adds explicit extra space above / below a block
 *  only where the operator asks for it. `mt-0` / `mb-0` are still emitted so an explicit `none` genuinely
 *  flushes a block against its neighbour, overriding the stack gap. */
export const DEFAULT_BLOCK_MARGIN: MarginStep = 'none'

/** A margin step → top-margin utility. Absent leaves the stack rhythm untouched (no class); a set step ADDS
 *  space above (an explicit `none` emits `mt-0` to flush). */
const MARGIN_TOP_CLASS: Record<MarginStep, string> = {
  none: 'mt-0',
  sm: 'mt-4',
  md: 'mt-8',
  lg: 'mt-12',
  xl: 'mt-20',
}
const MARGIN_BOTTOM_CLASS: Record<MarginStep, string> = {
  none: 'mb-0',
  sm: 'mb-4',
  md: 'mb-8',
  lg: 'mb-12',
  xl: 'mb-20',
}

/** The top-margin utility for a block: the set step, or '' when absent (leave the stack rhythm alone). */
export function marginTopClass(step: MarginStep | undefined): string {
  return step ? MARGIN_TOP_CLASS[step] : ''
}
/** The bottom-margin utility for a block: the set step, or '' when absent (leave the stack rhythm alone). */
export function marginBottomClass(step: MarginStep | undefined): string {
  return step ? MARGIN_BOTTOM_CLASS[step] : ''
}

// The text-style bag is applied on a WRAPPER around the block. A block's own renderers hardcode their text
// utilities (e.g. `text-body text-muted`) directly on the <p>/<h2>, and an element's own class beats an
// inherited value — so a bare `text-body-lg` on the wrapper would silently no-op (the Size / Color bug). To make
// Size and Color actually take effect, size + color + weight target the wrapper's descendant TEXT elements
// with an `!important` child variant (`[&_:where(<tags>)]:!<util>`), so the operator's chosen value
// overrides the block's hardcoded one. The `:where()` keeps specificity flat; `!` is what wins. Shadow
// inherits cleanly (children never set it), so it stays a plain wrapper class.
//
// IMPORTANT (build): each value is written as a FULL, LITERAL class string — NOT interpolated from a shared
// tag const — because Tailwind's scanner reads source TEXT and cannot evaluate a template `${...}`, so an
// interpolated variant would never be generated in the CSS. The tag list (kept identical across every
// literal) is: h1,h2,h3,h4,h5,h6,p,span,li,blockquote,figcaption,dt,dd,a,strong,em. Scoped to text tags,
// so icons / buttons / media are untouched.
const TEXT_SIZE_CLASS: Record<TextSizeStep, string> = {
  sm: '[&_:where(h1,h2,h3,h4,h5,h6,p,span,li,blockquote,figcaption,dt,dd,a,strong,em)]:!text-body-sm',
  md: '',
  lg: '[&_:where(h1,h2,h3,h4,h5,h6,p,span,li,blockquote,figcaption,dt,dd,a,strong,em)]:!text-body-lg',
  xl: '[&_:where(h1,h2,h3,h4,h5,h6,p,span,li,blockquote,figcaption,dt,dd,a,strong,em)]:!text-lead',
}
const TEXT_WEIGHT_CLASS: Record<TextWeightStep, string> = {
  normal: '[&_:where(h1,h2,h3,h4,h5,h6,p,span,li,blockquote,figcaption,dt,dd,a,strong,em)]:!font-normal',
  medium: '[&_:where(h1,h2,h3,h4,h5,h6,p,span,li,blockquote,figcaption,dt,dd,a,strong,em)]:!font-medium',
  semibold: '[&_:where(h1,h2,h3,h4,h5,h6,p,span,li,blockquote,figcaption,dt,dd,a,strong,em)]:!font-semibold',
  bold: '[&_:where(h1,h2,h3,h4,h5,h6,p,span,li,blockquote,figcaption,dt,dd,a,strong,em)]:!font-bold',
}
/** Token color → a text-color utility. Every value resolves to a DAWN semantic token (never a raw hex), so
 *  `accent` re-skins with the Space theme and the whole set stays theming-safe (C1). Applied to descendant
 *  text elements with `!important` so it overrides a block's own hardcoded color. Full literals (see note). */
const TEXT_COLOR_CLASS: Record<TextColorToken, string> = {
  default: '',
  muted: '[&_:where(h1,h2,h3,h4,h5,h6,p,span,li,blockquote,figcaption,dt,dd,a,strong,em)]:!text-muted',
  subtle: '[&_:where(h1,h2,h3,h4,h5,h6,p,span,li,blockquote,figcaption,dt,dd,a,strong,em)]:!text-subtle',
  accent: '[&_:where(h1,h2,h3,h4,h5,h6,p,span,li,blockquote,figcaption,dt,dd,a,strong,em)]:!text-primary-strong',
  success: '[&_:where(h1,h2,h3,h4,h5,h6,p,span,li,blockquote,figcaption,dt,dd,a,strong,em)]:!text-success',
  info: '[&_:where(h1,h2,h3,h4,h5,h6,p,span,li,blockquote,figcaption,dt,dd,a,strong,em)]:!text-info',
  danger: '[&_:where(h1,h2,h3,h4,h5,h6,p,span,li,blockquote,figcaption,dt,dd,a,strong,em)]:!text-danger',
}
/** Shadow preset → a text-shadow utility (defined in globals; see `.text-shadow-soft` / `-strong`). Text
 *  shadow inherits cleanly (children never set their own), so this stays a plain wrapper class. */
const TEXT_SHADOW_CLASS: Record<TextShadowStep, string> = {
  none: '',
  soft: 'text-shadow-soft',
  strong: 'text-shadow-strong',
}

/** The utility classes for a text-style bag (ADR-569 C1), or '' when the bag is empty / all-default. Pure;
 *  the render frame applies the result to a wrapper. Size / weight / color target the wrapper's descendant
 *  text elements with an `!important` variant so the operator's choice overrides the block's own hardcoded
 *  utilities (otherwise Size / Color silently no-op); shadow inherits. A tampered value never reaches here
 *  (sanitizeTextStyle already gated it to the enum). */
export function textStyleClass(text: TextStyle | undefined): string {
  if (!text) return ''
  return [
    text.size ? TEXT_SIZE_CLASS[text.size] : '',
    text.weight ? TEXT_WEIGHT_CLASS[text.weight] : '',
    text.color ? TEXT_COLOR_CLASS[text.color] : '',
    text.shadow ? TEXT_SHADOW_CLASS[text.shadow] : '',
  ]
    .filter(Boolean)
    .join(' ')
}

// ── Per-element text style → role-scoped utility classes (ADR-580, item 4) ────────────────────────────────
// One text-style bag per ROLE targets only that element inside the block wrapper, so the Heading can be big
// and bold while the Body stays plain. The role is selected in the DOM three ways, all as FULL LITERAL class
// strings (the whole-block note applies: Tailwind scans source TEXT and cannot evaluate an interpolated
// `${role}`, so every literal is written out and kept in lockstep):
//   • eyebrow — the shared Eyebrow atom carries `data-text-role="eyebrow"`, matched by an attribute selector.
//   • heading — every heading tag (h1..h6); headings are reliably h-tags across every renderer.
//   • body    — paragraph tags (p / li / blockquote / figcaption / dd / dt), EXCLUDING the eyebrow (which is
//               itself a <p>) so the two never fight. Size / weight / color win with `!important`; shadow
//               inherits, so it needs no `!`.
const ROLE_SIZE_CLASS: Record<TextRole, Partial<Record<TextSizeStep, string>>> = {
  eyebrow: {
    sm: '[&_[data-text-role=eyebrow]]:!text-body-sm',
    lg: '[&_[data-text-role=eyebrow]]:!text-body-lg',
    xl: '[&_[data-text-role=eyebrow]]:!text-lead',
  },
  heading: {
    sm: '[&_:where(h1,h2,h3,h4,h5,h6)]:!text-body-sm',
    lg: '[&_:where(h1,h2,h3,h4,h5,h6)]:!text-body-lg',
    xl: '[&_:where(h1,h2,h3,h4,h5,h6)]:!text-lead',
  },
  body: {
    sm: '[&_:where(p,li,blockquote,figcaption,dd,dt):not([data-text-role=eyebrow])]:!text-body-sm',
    lg: '[&_:where(p,li,blockquote,figcaption,dd,dt):not([data-text-role=eyebrow])]:!text-body-lg',
    xl: '[&_:where(p,li,blockquote,figcaption,dd,dt):not([data-text-role=eyebrow])]:!text-lead',
  },
}
const ROLE_WEIGHT_CLASS: Record<TextRole, Record<TextWeightStep, string>> = {
  eyebrow: {
    normal: '[&_[data-text-role=eyebrow]]:!font-normal',
    medium: '[&_[data-text-role=eyebrow]]:!font-medium',
    semibold: '[&_[data-text-role=eyebrow]]:!font-semibold',
    bold: '[&_[data-text-role=eyebrow]]:!font-bold',
  },
  heading: {
    normal: '[&_:where(h1,h2,h3,h4,h5,h6)]:!font-normal',
    medium: '[&_:where(h1,h2,h3,h4,h5,h6)]:!font-medium',
    semibold: '[&_:where(h1,h2,h3,h4,h5,h6)]:!font-semibold',
    bold: '[&_:where(h1,h2,h3,h4,h5,h6)]:!font-bold',
  },
  body: {
    normal: '[&_:where(p,li,blockquote,figcaption,dd,dt):not([data-text-role=eyebrow])]:!font-normal',
    medium: '[&_:where(p,li,blockquote,figcaption,dd,dt):not([data-text-role=eyebrow])]:!font-medium',
    semibold: '[&_:where(p,li,blockquote,figcaption,dd,dt):not([data-text-role=eyebrow])]:!font-semibold',
    bold: '[&_:where(p,li,blockquote,figcaption,dd,dt):not([data-text-role=eyebrow])]:!font-bold',
  },
}
const ROLE_COLOR_CLASS: Record<TextRole, Partial<Record<TextColorToken, string>>> = {
  eyebrow: {
    muted: '[&_[data-text-role=eyebrow]]:!text-muted',
    subtle: '[&_[data-text-role=eyebrow]]:!text-subtle',
    accent: '[&_[data-text-role=eyebrow]]:!text-primary-strong',
    success: '[&_[data-text-role=eyebrow]]:!text-success',
    info: '[&_[data-text-role=eyebrow]]:!text-info',
    danger: '[&_[data-text-role=eyebrow]]:!text-danger',
  },
  heading: {
    muted: '[&_:where(h1,h2,h3,h4,h5,h6)]:!text-muted',
    subtle: '[&_:where(h1,h2,h3,h4,h5,h6)]:!text-subtle',
    accent: '[&_:where(h1,h2,h3,h4,h5,h6)]:!text-primary-strong',
    success: '[&_:where(h1,h2,h3,h4,h5,h6)]:!text-success',
    info: '[&_:where(h1,h2,h3,h4,h5,h6)]:!text-info',
    danger: '[&_:where(h1,h2,h3,h4,h5,h6)]:!text-danger',
  },
  body: {
    muted: '[&_:where(p,li,blockquote,figcaption,dd,dt):not([data-text-role=eyebrow])]:!text-muted',
    subtle: '[&_:where(p,li,blockquote,figcaption,dd,dt):not([data-text-role=eyebrow])]:!text-subtle',
    accent: '[&_:where(p,li,blockquote,figcaption,dd,dt):not([data-text-role=eyebrow])]:!text-primary-strong',
    success: '[&_:where(p,li,blockquote,figcaption,dd,dt):not([data-text-role=eyebrow])]:!text-success',
    info: '[&_:where(p,li,blockquote,figcaption,dd,dt):not([data-text-role=eyebrow])]:!text-info',
    danger: '[&_:where(p,li,blockquote,figcaption,dd,dt):not([data-text-role=eyebrow])]:!text-danger',
  },
}
const ROLE_SHADOW_CLASS: Record<TextRole, Partial<Record<TextShadowStep, string>>> = {
  eyebrow: {
    soft: '[&_[data-text-role=eyebrow]]:text-shadow-soft',
    strong: '[&_[data-text-role=eyebrow]]:text-shadow-strong',
  },
  heading: {
    soft: '[&_:where(h1,h2,h3,h4,h5,h6)]:text-shadow-soft',
    strong: '[&_:where(h1,h2,h3,h4,h5,h6)]:text-shadow-strong',
  },
  body: {
    soft: '[&_:where(p,li,blockquote,figcaption,dd,dt):not([data-text-role=eyebrow])]:text-shadow-soft',
    strong: '[&_:where(p,li,blockquote,figcaption,dd,dt):not([data-text-role=eyebrow])]:text-shadow-strong',
  },
}

/** The role-scoped utility classes for one role's text-style bag, or '' when it is empty / all-default. */
function roleTextClass(role: TextRole, text: TextStyle | undefined): string {
  if (!text) return ''
  return [
    text.size ? ROLE_SIZE_CLASS[role][text.size] ?? '' : '',
    text.weight ? ROLE_WEIGHT_CLASS[role][text.weight] : '',
    text.color ? ROLE_COLOR_CLASS[role][text.color] ?? '' : '',
    text.shadow ? ROLE_SHADOW_CLASS[role][text.shadow] ?? '' : '',
  ]
    .filter(Boolean)
    .join(' ')
}

/** The utility classes for a per-element text map (ADR-580, item 4), or '' when empty. Each role targets
 *  only its own element inside the block wrapper, so the Heading, Body, and Eyebrow style independently.
 *  Pure; the render frame (BlockStyleFrame) applies the result to the same wrapper as textStyleClass. */
export function textByRoleClass(byRole: Partial<Record<TextRole, TextStyle>> | undefined): string {
  if (!byRole) return ''
  return TEXT_ROLES.map((role) => roleTextClass(role, byRole[role]))
    .filter(Boolean)
    .join(' ')
}

/** A single swatch's PREVIEW class for the editor's color control: the background chip that shows a token.
 *  Reuses the SAME token names as the render map, so the picker chip and the rendered text agree. */
export function colorSwatchClass(token: TextColorToken): string {
  switch (token) {
    case 'default':
      return 'bg-text'
    case 'muted':
      return 'bg-muted'
    case 'subtle':
      return 'bg-subtle'
    case 'accent':
      return 'bg-primary'
    case 'success':
      return 'bg-success'
    case 'info':
      return 'bg-info'
    case 'danger':
      return 'bg-danger'
  }
}
