// ─────────────────────────────────────────────────────────────────────────────
// THE STUDIO KERNEL — the entity manifest (docs/STUDIO.md, ADR-986).
//
// ONE declaration per creatable entity. Every wizard (the guided Spark), every review
// board, and every edit re-entry renders from this shape, so a change to the KERNEL lands
// in every entity at once and a change to an ENTITY lands nowhere else. This is the same
// locked-catalog law as SPACE_MODULES (ADR-553) and ENTITY_BLOCKS (ADR-508): behaviour is
// DECLARED here, never re-coded per surface.
//
// STRICT BOUNDARY (enforced by `pnpm check:studio`): nothing under lib/studio/kernel/ may
// import from lib/studio/entities/. The dependency arrow points one way only —
//     entities/*  ->  kernel/*  ->  (nothing)
// which is the mechanical guarantee behind "change a core element, it reflects site-wide".
//
// PURE: no React, no Next, no Supabase. Trivially testable, safe to import from a Server
// Component, a client surface, a server action, or a test alike.
//
// This supersedes the `lib/editing/schema.ts` sketch in ADR-450 §3 (never built). ADR-450 §2
// (the one Edit toggle + the two planes) is UNCHANGED and becomes this file's consumer: a
// field's `placement` is what lets ONE declaration serve creation (the Spark) and editing
// (the inline canvas + the Inspector rail) without the two ever drifting apart.
// ─────────────────────────────────────────────────────────────────────────────

// ── Field kinds ──────────────────────────────────────────────────────────────────────────

/**
 * The CLOSED set of field types a manifest may declare. Closed on purpose: a kind is a
 * promise that the kit renders it, the Spark can ask for it, and the review board can paint
 * it. Adding a kind is a deliberate kernel change (one entry here + one renderer) that every
 * entity then inherits; it is never something an entity bolts on locally.
 */
export const FIELD_KINDS = [
  // text
  'text',
  'longtext',
  'slug',
  'select',
  'tags',
  // A CLOSED multi-select: pick any number from a fixed vocabulary. Distinct from `tags`, whose
  // whole point is that a member invents the values. The difference is not cosmetic — a Housing
  // listing's amenities and accessibility tags are backed by DB CHECK constraints
  // (housing_listings_amenities_vocab, housing_listings_accessibility_vocab), so a free-text tag
  // control would happily collect a value the database then rejects at write. Added when the
  // Housing manifest hit exactly that; `tags` was the only multi-value kind and it was the wrong
  // one. Like `select` and `reference`, it MUST declare where its choices come from.
  'multiselect',
  // A pointer to another row (a Circle, a Space, a booking calendar), stored as an id and shown
  // as a name. Distinct from `select`, whose options are a closed set known up front: a reference
  // must be LOADED, so its control fetches. Three manifests reached for this independently.
  'reference',
  // A design token name or a hex value. Distinct from `text` so the control can offer swatches
  // and a renderer never prints a raw token key at a member.
  'color',
  // An icon key (a lucide name or an emoji), not free text.
  'icon',
  // contact + web
  'url',
  'email',
  'phone',
  'address',
  'hours',
  // commerce
  'price',
  'rating',
  'number',
  'duration',
  // time + place
  'date',
  // A wall-clock date AND time. Distinct from `date` because most things that happen (an event's
  // start, a booking window) are meaningless without the time of day, and a `date` control would
  // silently drop it. Added when the Event manifest hit exactly that.
  'datetime',
  'daterange',
  'cadence',
  // A REPEAT RULE — how often a thing happens, as an RFC 5545 RRULE value (ADR-1299,
  // lib/events/repeat-rule.ts). Distinct from `cadence`, which is free text a member writes
  // ("Wednesdays, coffee after"), and from `select`, which was what the Event manifest used while
  // the model was a four-value enum. It is one field and not three because "every other Wednesday
  // until the end of term" is ONE answer: a pattern, an interval and an end that can contradict
  // each other the moment they are edited apart. Added when the enum could no longer say what
  // hosts were asking for.
  'repeat',
  'place',
  // media
  'image',
  'images',
  // A REFERENCE to one Loom asset, not a url. Distinct from `image`, whose value is the cached url
  // and nothing else: a reference survives a version rollback, and it is what the usage index reads
  // when it answers "which records use this asset?" before a delete (ADR-1130, ADR-1502, PROG-D4).
  // An `image` field is the right kind for a painted picture whose column is TEXT; this is the kind
  // for a field whose whole job is to say WHICH asset, so retiring that asset can see it first.
  // Its control is the same Loom picker every image field opens, so it adds no upload path.
  'asset',
  // flags
  'toggle',
] as const

export type FieldKind = (typeof FIELD_KINDS)[number]

/** Whether a string names a known field kind. Total. */
export function isFieldKind(v: string): v is FieldKind {
  return (FIELD_KINDS as readonly string[]).includes(v)
}

/**
 * Kinds that MUST say what they are choosing between. Deliberately just these three: `cadence` also
 * has closed sets in some entities ("none / daily / weekly / monthly") but is genuinely free text
 * in others ("Wednesdays, coffee after"), so forcing options on it would make the honest case
 * unrepresentable. A closed recurrence used to be a `select`; a real one is now a `repeat`, whose
 * "options" are derived from the thing's own start date and so cannot be declared here at all.
 */
const CHOICE_KINDS: readonly FieldKind[] = ['select', 'reference', 'multiselect']

/** One choice for a `select`. Value is what persists; label is what a human reads. */
export interface FieldOption {
  value: string
  label: string
}

/**
 * Where a choice field's options come from. Two cases, because they behave differently:
 *  - `options`    — a CLOSED set known at declaration time (a Pillar, a visibility, a price model).
 *                   Declared right here, so the control needs nothing else.
 *  - `optionsFrom` — a named collection the SURFACE must load (Circles, Spaces, themes). The
 *                   manifest says WHICH collection; the page supplies the rows, because they are
 *                   queried, not literal.
 * Exactly one is required on a choice field, which `validateManifest` enforces: 42 `select` fields
 * arrived across the first manifests with no way to state their options at all.
 */
export type FieldChoices =
  | { options: readonly FieldOption[]; optionsFrom?: never }
  | { optionsFrom: string; options?: never }

// ── Placement (the ADR-450 seam) ─────────────────────────────────────────────────────────

/**
 * WHERE a field is edited, across the entity's whole life:
 *  - `spark`  — asked during guided creation (the wizard's scoped questions). Where it is edited
 *               LATER is derived when it can be and declared when it cannot (see `editPlane`).
 *  - `inline` — content that IS the page; edited in place on the live entity (ADR-450 inline canvas).
 *  - `rail`   — configuration; edited in the Inspector rail (ADR-450 rail plane).
 * One list, three filters. The Spark shows `spark`; Edit Mode splits `inline` from `rail`.
 * Absent === 'rail' (config by default; content opts in).
 */
export type FieldPlacement = 'spark' | 'inline' | 'rail'

/**
 * The two planes a field can be edited on AFTER creation. A `spark` field that is prose lands on
 * the inline canvas from what it is (a description is content, ADR-450); one that is not (a name,
 * a start, a place, a price) has nothing to derive from, so it declares its later plane here or
 * is asked once and never edited (ADR-1281).
 */
type EditPlane = Exclude<FieldPlacement, 'spark'>

/**
 * WHEN a `required` field must be present (ADR-1280):
 *  - `create`  — the row cannot be inserted without it. The default, and what `required` alone
 *                has always meant.
 *  - `publish` — the row may be born as a DRAFT without it, and it becomes required the moment
 *                the entity is published. An Event scanned off a flyer is real, unaudited create
 *                volume the day it is saved, and it has no start time until somebody reads the
 *                date off the poster; `publish` is how the manifest says both things at once.
 * A field declaring `requiredAt` must also declare `required` (the validator refuses the other
 * shape), so the Spark still always asks for it: deferring WHEN it is enforced never makes it
 * optional to ask.
 */
type RequiredAt = 'create' | 'publish'

// ── Field definition ─────────────────────────────────────────────────────────────────────

/**
 * ONE declared field. This is the DECLARATION; `FieldState` (review-kernel.ts) is its runtime
 * projection once a draft value, a confidence signal, and provenance are resolved against it.
 *
 * `path` is the draft field path the provenance ledger is also keyed by ('contact.phone').
 * Inside a `RepeatDef` it is RELATIVE to the item ('price'), and the kernel expands it to the
 * item's real location ('offerings[0].price', 'focus_details.<key>.timing') so the ledger key and
 * the rendered row always agree. A repeat over bare scalars declares `REPEAT_ITEM_SELF`.
 */
export interface FieldDef {
  path: string
  label: string
  kind: FieldKind
  /** The `SectionDef.key` this field groups under. */
  section: string
  placement?: FieldPlacement
  /**
   * Where a NON-PROSE `spark` field is edited after creation (ADR-1281). Until this existed such
   * a field was on no edit plane at all: the selectors could derive a plane for prose (inline) and
   * for everything not asked at creation (rail by default), and had no rule for a name or a start
   * that the wizard asks and a rail then edits, so every rail that rendered one was hand-declared.
   * Meaningful ONLY on a non-prose `spark` field; `validateManifest` rejects it anywhere else,
   * because everywhere else the plane is already derived and a second statement could disagree.
   */
  editPlane?: EditPlane
  /** Creation cannot complete without it. Always asked in the Spark regardless of placement. */
  required?: boolean
  /**
   * When `required` is enforced: at the create (default) or only at publish, so a draft-status
   * row may be born without it (ADR-1280). Only meaningful beside `required: true`.
   */
  requiredAt?: RequiredAt
  /** The most characters a typed field takes. Match what the writer keeps, so nothing is cut on save. */
  maxLength?: number
  /**
   * PROSE: free narrative that can hide a commercial claim, so it publishes only when a
   * verified fact backs it OR nothing in the ledger claims it (hand-supplied === trusted).
   */
  prose?: boolean
  /**
   * COMMERCIAL FACT: a price / hours / address / phone / rating. May never auto-publish
   * without a cited, verified ledger entry. Re-checked server-side at apply; the board only
   * mirrors the gate, it never decides it.
   */
  commercial?: boolean
  /** Vera drafts this field. `false` means only a human (or a source) may fill it. */
  veraDrafts?: boolean
  /** Drop the row entirely when the read value is empty. Default: keep it (so gaps are visible). */
  omitWhenEmpty?: boolean
  /** A closed option set, for a `select`. Mutually exclusive with `optionsFrom`. */
  options?: readonly FieldOption[]
  /**
   * The named collection a `select` or `reference` draws from when the options must be LOADED
   * (Circles, Spaces, page themes). The surface resolves the name to rows and hands them to the
   * control; the manifest never queries.
   */
  optionsFrom?: string
  /**
   * Derive the displayed string from the draft. Use for a composed value (a rating rendered
   * as "4.8 (126)") or a defaulted one. PURE. Absent === read the scalar at `path`.
   * Inside a repeat, `scope` is the ITEM, not the whole draft.
   */
  read?: (scope: Record<string, unknown>) => string
}

// ── Repeat groups ────────────────────────────────────────────────────────────────────────

/**
 * HOW a repeated collection is stored, and therefore how its rows are keyed (ADR-992):
 *  - `array` is an ordered list. Row keys are indexed: `offerings[0].price`.
 *  - `map` is an object keyed by an id, one entry per key (a Practice's `focus_details`, one
 *    entry per Pillar). Row keys are dotted: `focus_details.<pillarId>.instructions`.
 * Both forms produce the REAL persisted path, which is the whole point: the row key a board
 * shows and the ledger key a server re-checks have to be the same string.
 */
type RepeatOver = 'array' | 'map'

/**
 * The `path` a repeat field uses to mean THE ITEM ITSELF, for a collection of bare scalars
 * (a Circle's `agreements`, stored as `string[]`). Its row key is the item's own path with no
 * suffix (`agreements[0]`), because there is no sub-key to name (ADR-992).
 *
 * Before this existed the only way to declare such a field was to invent a sub-key
 * (`agreements[0].text`), which reads like a path and is not one. That was harmless only while
 * nothing keyed a ledger by it, and would have mis-keyed every entry the day one did.
 *
 * A repeat that uses it declares exactly ONE field, which `validateManifest` enforces: a scalar
 * item has one value, so a second field would have nowhere to live.
 */
export const REPEAT_ITEM_SELF = ''

/**
 * A repeated child collection (a Space's offerings, an Event's ticket tiers, a Practice's
 * per-Pillar instructions). The kernel walks the collection at `arrayPath` and emits `fields`
 * once per item with fully expanded paths, so each item's individually-gated facts (a price!)
 * get their own reviewable, individually-cleared row.
 *
 * Three shapes, one declaration, all four combinations legal:
 *   array of records  ->  `offerings[0].price`
 *   array of scalars  ->  `agreements[0]`            (a field at REPEAT_ITEM_SELF)
 *   map of records    ->  `focus_details.<key>.timing`
 *   map of scalars    ->  `links.<key>`
 */
export interface RepeatDef {
  /**
   * The collection's path on the draft, e.g. 'offerings' or 'focus_details'. Named `arrayPath`
   * for the array case it was born for; it addresses a keyed map just as well (see `over`).
   */
  arrayPath: string
  /**
   * What a HUMAN calls the whole collection ("Schedule", "Pricing"), for a surface that heads the
   * group with a name rather than prefixing each row with `itemLabel`. Optional because the review
   * board never needed one: it labels ROWS. An editor labels the GROUP, and deriving that from the
   * path is only right by luck ('details.other' is not "Other" on the page, it is "Details"), so
   * where the guest-facing heading differs the manifest says it. `repeatLabel()` derives the
   * fallback, and nothing reads `arrayPath` for display.
   */
  label?: string
  /** Whether the collection is an ordered array (the default) or an object keyed by an id. */
  over?: RepeatOver
  section: string
  /**
   * A human name for one item, used to prefix its field labels. PURE. `key` is the array index
   * as a string, or the map key. For a scalar item, `item` IS the scalar.
   */
  itemLabel: (item: Record<string, unknown>, index: number, key: string) => string
  /**
   * The per-item fields. Their `path` is relative to the item, or `REPEAT_ITEM_SELF` for a
   * collection of bare scalars; `section` is inherited.
   */
  fields: Omit<FieldDef, 'section'>[]
}

/**
 * What to head a repeat group with: its declared `label`, else the last segment of its path read as
 * words ('details.focusDetails' -> "Focus details"). PURE and total, so a surface never has to reach
 * for `arrayPath` — a persisted path is a key, not copy, and printing one at an operator is how
 * "profileData.socials" ends up on a screen.
 */
export function repeatLabel(def: RepeatDef): string {
  if (def.label) return def.label
  const tail = def.arrayPath.split('.').filter(Boolean).pop() ?? def.arrayPath
  const words = tail
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : def.arrayPath
}

// ── Sections ─────────────────────────────────────────────────────────────────────────────

/** A group of fields on the review board and in the rail. Array order === render order. */
export interface SectionDef {
  key: string
  title: string
  /** One line, plain, on what the section holds. Voice canon: no em dashes. */
  desc: string
}

// ── Kernel capability switches ───────────────────────────────────────────────────────────

/** What an entity's Spark will accept as source material on its first screen. */
export type SparkAccepts = 'url' | 'document' | 'image' | 'paste'

/**
 * How hard the entity verifies AI-drafted facts before they may publish:
 *  - `none`        — no ledger; everything the author writes publishes (a Practice, a Circle).
 *  - `citation`    — a fact needs a source snippet or a human confirm.
 *  - `adversarial` — plus the Opus refuter pass over every commercial fact (the Business Seeder).
 */
type VerifyMode = 'none' | 'citation' | 'adversarial'

/** The steering dials the entity's Spark and re-seed expose (all kernel behaviour). */
export interface SteerCapabilities {
  /** The mood dial (kernel/moods.ts): tone, CTA posture, accent emphasis, page theme. */
  mood?: boolean
  /** The free-text "how should this be approached" box, folded into the AI brief. */
  directions?: boolean
  /** Field paths (or group names) a re-seed must not touch when locked, e.g. ['hero']. */
  lock?: readonly string[]
}

// ── The manifest ─────────────────────────────────────────────────────────────────────────

/**
 * ONE creatable entity, declared. The kernel + the kit read this; nothing else about the
 * entity's wizard, review board, or edit rail is written by hand.
 */
export interface EntityManifest {
  /** Stable id. Matches the registry key and the AI feature prefix. */
  entity: string
  /** Member- or operator-facing name (naming + voice canon). */
  label: string
  sections: readonly SectionDef[]
  fields: readonly FieldDef[]
  repeats?: readonly RepeatDef[]
  /** What the first screen's drop zone takes. Empty === no upload affordance. */
  accepts?: readonly SparkAccepts[]
  steer?: SteerCapabilities
  /** Default `none`: most entities have no ledger and publish what the author wrote. */
  verify?: VerifyMode
}

// ── Validation (what `pnpm check:studio` and the drift-guard tests assert) ────────────────

/** One thing wrong with a manifest, as a plain sentence. */
type ManifestProblem = string

/**
 * Validate a manifest against the kernel's rules. PURE and total: returns the problems rather
 * than throwing, so the CI guard can report every one of them in a single pass instead of
 * failing on the first. An empty array means the manifest is well formed.
 */
export function validateManifest(m: EntityManifest): ManifestProblem[] {
  const problems: ManifestProblem[] = []
  const where = `[${m.entity}]`

  if (!m.entity.trim()) problems.push('An entity manifest needs a non-empty `entity` id.')
  if (!m.label.trim()) problems.push(`${where} needs a non-empty \`label\`.`)
  if (m.sections.length === 0) problems.push(`${where} declares no sections.`)

  const sectionKeys = new Set<string>()
  for (const s of m.sections) {
    if (sectionKeys.has(s.key)) problems.push(`${where} declares section "${s.key}" twice.`)
    sectionKeys.add(s.key)
  }

  const seenPaths = new Set<string>()
  const checkField = (
    f: Omit<FieldDef, 'section'> & { section?: string },
    ctx: string,
    // A repeat over bare scalars declares its one field at REPEAT_ITEM_SELF, which IS the empty
    // path. Everywhere else an empty path is a field with nowhere to read from or write to.
    allowSelfPath = false,
  ) => {
    if (!f.path.trim() && !allowSelfPath) problems.push(`${ctx} has a field with an empty \`path\`.`)
    if (!isFieldKind(f.kind)) {
      problems.push(`${ctx} field "${f.path}" uses unknown kind "${f.kind}". Add it to FIELD_KINDS with a renderer, or pick an existing kind.`)
    }
    if (f.section !== undefined && !sectionKeys.has(f.section)) {
      problems.push(`${ctx} field "${f.path}" points at section "${f.section}", which is not declared.`)
    }
    // A later plane is only a DECLARATION where nothing derives one (ADR-1281). On an inline or a
    // rail field it restates the placement; on a prose spark field it competes with the ADR-450
    // rule that prose is content. Either way two statements of one fact is how they come to disagree.
    if (f.editPlane !== undefined) {
      // Read as a plain string: the type says 'inline' | 'rail', and this guard exists for the
      // manifest that says otherwise, which the type cannot see.
      const plane: string = f.editPlane
      if (plane !== 'inline' && plane !== 'rail') {
        problems.push(`${ctx} field "${f.path}" declares \`editPlane: "${plane}"\`. A field is edited later on 'inline' or 'rail', and nowhere else.`)
      } else if (f.placement !== 'spark') {
        problems.push(`${ctx} field "${f.path}" declares \`editPlane\` without \`placement: 'spark'\`. Its plane is already its placement; remove editPlane.`)
      } else if (f.prose) {
        problems.push(`${ctx} field "${f.path}" is prose and declares \`editPlane\`. Prose asked at creation is edited inline by what it is (ADR-450); remove editPlane.`)
      }
    }
    // A choice field with no source of choices renders an empty dropdown: the field exists, looks
    // editable, and can never be set. Catch it at build time rather than in front of an operator.
    if (CHOICE_KINDS.includes(f.kind)) {
      const declared = [f.options ? 'options' : null, f.optionsFrom ? 'optionsFrom' : null].filter(Boolean)
      if (declared.length === 0) {
        problems.push(
          `${ctx} field "${f.path}" is a ${f.kind} with no choices. Declare \`options\` for a closed set, or \`optionsFrom\` for one the surface loads.`,
        )
      } else if (declared.length > 1) {
        problems.push(`${ctx} field "${f.path}" declares BOTH \`options\` and \`optionsFrom\`. Pick one.`)
      } else if (f.options && f.options.length === 0) {
        problems.push(`${ctx} field "${f.path}" declares an EMPTY \`options\` set, so it could never be set.`)
      }
    } else if (f.options || f.optionsFrom) {
      problems.push(`${ctx} field "${f.path}" is a ${f.kind}, which has no dropdown to fill. Remove its options, or make it a select.`)
    }
    // `requiredAt` says WHEN a required field is enforced. On a field that is not required it
    // says nothing, and a reader would take it for a requirement the check never applies.
    if (f.requiredAt !== undefined) {
      if (f.requiredAt !== 'create' && f.requiredAt !== 'publish') {
        problems.push(`${ctx} field "${f.path}" declares \`requiredAt: "${String(f.requiredAt)}"\`. It is enforced at 'create' or at 'publish', and nothing else.`)
      }
      if (!f.required) {
        problems.push(`${ctx} field "${f.path}" declares \`requiredAt\` without \`required\`. Deferring a requirement needs one to defer; add \`required: true\` or drop \`requiredAt\`.`)
      }
    }
  }

  for (const f of m.fields) {
    if (seenPaths.has(f.path)) problems.push(`${where} declares field path "${f.path}" twice.`)
    seenPaths.add(f.path)
    checkField(f, where)
  }

  for (const r of m.repeats ?? []) {
    const rwhere = `${where} repeat "${r.arrayPath}"`
    if (!sectionKeys.has(r.section)) {
      problems.push(`${rwhere} points at section "${r.section}", which is not declared.`)
    }
    if (!r.arrayPath.trim()) problems.push(`${where} declares a repeat with an empty \`arrayPath\`.`)
    if (r.over !== undefined && r.over !== 'array' && r.over !== 'map') {
      problems.push(`${rwhere} declares \`over: "${r.over}"\`. It walks an 'array' or a 'map', and nothing else.`)
    }
    if (r.fields.length === 0) problems.push(`${rwhere} declares no fields.`)

    // A SCALAR repeat: the item has one value, so it gets exactly one row. A second field would
    // have nowhere to read from, and would silently key a ledger entry at the same path twice.
    const selfFields = r.fields.filter((f) => f.path === REPEAT_ITEM_SELF)
    if (selfFields.length > 0 && r.fields.length > 1) {
      problems.push(
        `${rwhere} mixes a REPEAT_ITEM_SELF field with ${r.fields.length - selfFields.length} named one(s). A collection of bare scalars has one value per item, so it declares exactly one field.`,
      )
    }

    const seenRepeatPaths = new Set<string>()
    for (const f of r.fields) {
      if (seenRepeatPaths.has(f.path)) {
        problems.push(`${rwhere} declares field path "${f.path}" twice, so both rows would key the same ledger entry.`)
      }
      seenRepeatPaths.add(f.path)
      checkField(f, rwhere, selfFields.length > 0)
    }
  }

  // A commercial fact with no verification mode can never be cleared, so the board would
  // withhold it forever with no way for an operator to resolve it. Catch that at build time.
  const hasCommercial = m.fields.some((f) => f.commercial) || (m.repeats ?? []).some((r) => r.fields.some((f) => f.commercial))
  if (hasCommercial && (m.verify ?? 'none') === 'none') {
    problems.push(`${where} declares commercial fields but \`verify: 'none'\`, so they could never clear. Set verify to 'citation' or 'adversarial'.`)
  }

  return problems
}

/**
 * Whether an entity is CATALOG-ONLY: declared so the catalog is complete, but with no guided flow.
 * Derived from what the manifest declares rather than a separate flag, so the two cannot disagree:
 * an entity with no source material to accept and nothing to steer has no wizard to build.
 *
 * A Channel or a Room is a name and a description on a modal that already works. Wrapping that in
 * two doors and a mood dial would be ceremony, and the catalog would be the thing lying about it.
 */
export function isCatalogOnly(m: EntityManifest): boolean {
  return (m.accepts?.length ?? 0) === 0 && !m.steer?.mood && !m.steer?.directions
}
