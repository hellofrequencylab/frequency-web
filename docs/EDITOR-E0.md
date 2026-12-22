# E0 — Foundations: the implementation breakdown

> **The answer, first.** E0's data migration is **41 documents**, not a fleet. Every risk below is
> about *code paths*, not backfill volume. The critical path is one chain of six items
> (§1.7 → 8→9→10→11→12→13); everything else runs beside it.
>
> Parent spec: [`EDITOR-ARCHITECTURE.md`](EDITOR-ARCHITECTURE.md) · Decisions:
> [ADR-974](DECISIONS.md) · [ADR-975](DECISIONS.md) · [ADR-976](DECISIONS.md).
> **Verified against the live tree and the production database on 2026-08-10, and RE-VERIFIED
> 2026-08-25** ([ADR-1129](DECISIONS.md)) — §0's table, §1.2's fold, §4.1's blocker and four rows
> of §8 all moved. This document explains the work; **it does not track whether it is done** —
> `docs/BUILD-BACKLOG.json` is the only record of that.
> `tsc --noEmit` exits 0; `rows-ops` + `layout` + `templates` suites are 128/128 green.
>
> Legend: ✅ built · ⏳ partial · 📋 specced · 🔴 blocked / wrong today.
> Lift: **XS** under an hour · **S** one PR · **M** 1–3 PRs · **L** a wave · **XL** multiple waves.

---

## 0. The measurement that should shape everyone's expectations

✅ **Re-measured against the live database 2026-08-25 ([ADR-1129](DECISIONS.md)).** Four figures
moved and one row's subject no longer exists. The 2026-08-10 reading is kept in the right-hand
column, because a figure that moved is worth more than a figure that was silently overwritten.

| Store | Rows (2026-08-25) | Was (2026-08-10) | Note |
|---|---:|---:|---|
| `spaces.preferences.profileLayout` | **18** | 17 | all in `rows` shape; **0** legacy `slots`; 18 carry `content`, 15 carry `style`, 1 carries `hidden` |
| `spaces.preferences.profileLayoutDraft` | **0** | 0 | no in-flight drafts to reconcile |
| `profiles.meta.entityGrid` | **0** | 0 | 🎉 the member grid has **zero** stored documents |
| `pages` | **4** (1 published) | 5 (2) | all root-Space marketing. Puck-shaped, NOT `EntityLayout` |
| `campaigns.block_json` | **12** | 12 | `EntityLayout`, email kind |
| `email_templates.block_json` | **7** | 7 | `EntityLayout`, email kind |
| `nurture_steps.block_json` | **0** | 0 | — |
| 🔴 `app_instances` | **the table is gone** | 0 | dropped 2026-08-19 by `20270316000000` (OWN-031). See §4.1 |
| `page_settings` | 36 | 36 | untouched by node-id keying; relevant to §4 |

**41 documents total — the same number, differently composed** (one `pages` row fewer, one Space
layout more). Of those, **37 are `EntityLayout`** and are frozen structurally in
`scripts/entity-layout-corpus.json`; the 4 `pages` rows are Puck-shaped and belong to
`scripts/stored-block-types.json`.

The scary-sounding storage-shape migration is a fixture file. The genuine risk is concentrated in
**19 email documents on two cron send paths with no visual gate** (and email is actively sending —
297 in the last 30 days, most recent today), in the ~40 code files that assume one block per type,
and — newly measured — in **35 authored content bags that no cell references**, §1.2.

---

## 1. Node-id keying

### 1.1 What is actually true today

✅ **Task 10 landed 2026-10-19** ([ADR-1830](DECISIONS.md), LIVE-960): the six `seen` sets below are
gone. Every site asks `typeLimiter()` from `lib/entity-blocks/block-limits.ts`, which caps a `data`
block at one, a design block at three, and leaves authored content blocks unlimited. Two `text`
blocks coexist and a second `offerings` is refused at parse, sanitize (twice), merge, resolve and
every mutation, and `entity-grid.tsx` keys each block by position. The paragraphs below describe the
tree as it was. What they say about `content` / `style` and `hidden` being keyed by type is still
true until task 11: two Text blocks share one authored bag and the pickers still offer
"palette minus placed", so no editor exposes a duplicate yet.

`lib/entity-blocks/rows-ops.ts:52` opened `normalize()` with `const seenBlocks = new Set<string>()`
and `:61` refuses any block id already in it. **The same dedupe is implemented five more times,
independently:**

| Site | Function | Line |
|---|---|---|
| `lib/entity-blocks/rows-ops.ts` | `normalize` | 52, 61 |
| `lib/entity-blocks/layout.ts` | `parseRows` | 204, 226 |
| `lib/entity-blocks/layout.ts` | `sanitizeRows` | 258, 266 |
| `lib/entity-blocks/layout.ts` | `sanitizeEntityLayout` | 405, 408 |
| `lib/entity-blocks/layout.ts` | `resolveRows` | 644, 652 |
| `lib/entity-blocks/layout.ts` | `mergeEntityLayout` (`placed`) | 373 |

The invariant is enforced on parse, on sanitize (twice), on merge, on every mutation, **and again on
render.** Fixing one does nothing. ⚠️ An earlier draft counted five sites and missed
`sanitizeEntityLayout` — the count is **six**, and a missed site is exactly how this survives a
refactor.

Three structures depend on uniqueness and collapse without it:

- **`content` / `style` are keyed by block id** (`EntityLayout.content?: Record<string, …>`,
  `layout.ts:168-171`). Two `text` blocks would share one bag.
- **`deriveBench()`** (`rows-ops.ts:142`) is `blocksForKind(kind) − placed − hidden`. "The palette
  minus what you used" is only meaningful when a type can be used once.
- **`hidden: string[]`** is a set of block ids, so hiding one `text` hides every `text`.

The renderer contract is `renderBlock: (blockId: string) => ReactNode` (`entity-grid.tsx:62`), fed by
`nodes: Record<string, ReactNode>` (`live-profile-grid.tsx:47`). **The block-id key runs from storage
to DOM.**

### 1.2 The target shape — go straight to the inline tree

Do **not** ship the intermediate "cells hold node ids, `content` stays a sibling map re-keyed by node
id." The reason is security, not elegance.

`sanitizeContentMap` / `sanitizeStyleMap` (`block-content.ts:1291`, `:1305`) iterate
`KNOWN_BLOCK_IDS` as the write-key allowlist **precisely so a user-supplied key is only ever read,
never used as a write property name** — CodeQL `js/remote-property-injection`, stated outright at
`layout.ts:443-447`. Node ids are minted client-side and arrive over the wire. Re-keying those maps
by node id **destroys the allowlist** and replaces it with a regex guard, which is strictly weaker.

An inline tree has no user-controlled property names at all, because `cells` is an array of objects:

```ts
// lib/entity-blocks/layout.ts
type BlockNode = {
  nid: string        // NODE_ID_RE = /^n[0-9a-z]{6,12}$/i — generated, STABLE FOREVER
  type: string       // the registry block id (what `cells: string[]` used to hold)
  v: number
  content?: Record<string, unknown>
  style?: BlockStyle
  hidden?: boolean   // replaces the document-level `hidden: string[]`
}

interface RowDef { id, columns, cells: BlockNode[][], ratio?, title?, headerOn?, mt?, mb? }
```

`EntityLayout.content` and `.style` are **deleted, not re-keyed.**

🔴 **CORRECTED 2026-08-25 ([ADR-1129](DECISIONS.md)): deleting them is a PARTITION, not a
projection, and the literal reading loses author work.** The sibling map is the only storage a
**benched** block's content has — `rows-ops.ts:13-15` says so outright: *"benching a block removes
it from its column so it falls back to the derived bench tray **with its config intact**."* Intact
in `content[id]`, which after benching no cell references. Measured live: **35 such bags (34
`content`, 1 `style`) across 18 of 18 Space documents** — `about` on 17, `story` on 16, `cardGrid`
on 1, a `heading` style bag on 1. A fold that walks only `cells` deletes every one.

So `upgradeLayout` matches every `content` / `style` / `hidden` key to a placed node **or mints a
bench node for it**, and `NodeLayout.bench` is *stored* — which §1.3 already wanted, arrived at
there from design and here from data. ✅ Shipped and proven over the frozen corpus
(`lib/entity-blocks/node-tree.ts`, `benchLoss()` asserts the partition held on all 37 documents).

### 1.3 What replaces the dedupe

Per-**type** limits, not global uniqueness — and the policy already exists in the sibling system.
`lib/page-editor/block-limits.ts` caps `PRIMARY_BLOCK_LIMIT = 1` and `DESIGN_BLOCK_LIMIT = 3`
"because a second instance would double-render the same live content." Port that reasoning: cap
`data`-category and `CORE_PROFILE_BLOCK_IDS` blocks at 1 per document; leave `content`-category
blocks (`heading`, `text`, `image`, `quote`, `divider`, `button`) unlimited.

**That is what makes two text blocks legal while keeping two `offerings` blocks illegal** — which is
the actual requirement, not "remove the check."

`deriveBench` splits in two: `palette(kind)` (every legal type, always insertable, no subtraction)
and a **stored** `bench: BlockNode[]`. Benching then moves the node out of `cells` with its content
intact — which is what the docstring at `rows-ops.ts:13-15` already claims and cannot deliver,
because today a benched node has no identity off the row.

### 1.4 Files that change

**Core model (7)** — `layout.ts` · `rows-ops.ts` · `block-content.ts` · `layout-equal.ts` ·
`member-grid-meta.ts` · `registry.ts` · a new `lib/entity-blocks/block-limits.ts`.

**Renderers + editor (13)** — `entity-grid.tsx` (`renderBlock(id)` → `renderNode(node)`) ·
`live-profile-grid.tsx` · `profile-layout-context.tsx` (`selectedId` → `selectedNid`) ·
`profile-page-builder.tsx` · `space-canvas/*` (4) · `admin/email-studio/*` (4) ·
`member-profile-modules.tsx` · `space-profile-modules.tsx` · `owner-profile-layout-preview.tsx` ·
`profile-spotlight-blocks.tsx` · `owner-space-layout-preview.tsx`.

**Actions + routes (12)** and **downstream libs (14)** — email-studio (6), nurture (3), importer (5),
`spotlight/data.ts`, `beta/launch-emails.ts`, `ai/messaging-generator.ts`.

**68 files import the three core modules.** ~2,800 lines of test to rewrite.

### 1.5 Ordered steps

1. Add `BlockNode`, `NODE_ID_RE`, `genNodeId()`. Ship the type only.
2. Write `upgradeLayout(raw): EntityLayout` — pure, total, **idempotent**, minting `nid`
   **deterministically** (`n` + hash of `rowId:col:index:type`) so re-running is stable. Test against
   all 41 real production documents in a frozen fixture.
3. Call it at the top of `parseEntityLayout`. **Every reader is now node-shaped and nothing has been
   written.** This is the safe halfway point — the app runs on both shapes.
4. Convert `resolveRows`, `sanitizeRows`, `mergeEntityLayout`: delete the five `seen` sets, add the
   per-type limit.
5. Convert `rows-ops.ts` to `nid` ops; fold content/style into the node; split `deriveBench`.
6. Convert `entity-grid.tsx`, then the 13 renderer/editor files, then the store.
7. Convert the 12 action/route files and the 14 downstream libs.
8. Replace `sanitizeContentMap`/`sanitizeStyleMap` with per-node `sanitizeBlockContent(node.type, …)`.
9. Backfill. **Keep `upgradeLayout` in the read path forever** — it costs nothing on an upgraded
   document and it is the only defence against a stale row in a preview branch.

### Email read and compilation boundary (LIVE-877)

The read-only email compiler supports native placements with independent content and style,
including repeated types. Native-safe parsing is used by nurture's compiler, the Space's email
compilation reads, and platform campaign compilation. Stored bench placements retain their
identities and bags even when their type is placed or benched elsewhere; bench, hidden nodes
and unknown types are not rendered. Campaign voice checks see native placed content, and each
placed Product card refreshes its own catalog snapshot with the existing missing-product fallback.

All 19 historical email census shapes have complete pre-change HTML/text goldens, committed
before the renderer changed and pinned by SHA. Their authored field markers are synthetic;
they are not tenant-copy snapshots. The parser/compiler probe compares legacy and upgraded
native output and exercises full authored repeated/hidden/unknown/nested/benched fixtures.

Editors still use the legacy type-keyed contract. Space, platform campaign and nurture layout
saves reject incompatible incoming or stored native work before sanitization/writes; subject-only
changes remain possible. This is not completion of tasks 10–13 or E0. Native editor/writer
conversion, per-type limits, web rendering, rollout/backfill, fresh production recapture and
owner-deferred Yjs remain open. No outbound mail or production writes ran for this slice.

Native raw markers also prevent a blank-envelope campaign from being called pristine. Draft
reuse/reset and empty-draft cleanup preserve placed, benched, hidden, unknown and malformed
native work without upgrading or sanitizing it. Actual action fixtures and the runner-free
probe pin zero destructive writes, while ordinary untouched legacy draft reuse and owner-scoped
cleanup remain unchanged. The final release must integrate after LIVE-887 and LIVE-875.

Email body writer (LIVE-1057, ADR-1858): `prepareEmailLayoutWrite` (lib/email-studio/layout-write.ts) is the one
decision behind `saveEmailCampaign` and `saveSpaceEmailDraft`. While `render_path_email` is on, an incoming node
document is stored as nodes, rich text sanitised per node by its own type (`sanitizeEmailRichNodes`); with the
switch off, a node document is refused as before. A legacy save over stored nodes is refused either way. The
editors do not send nodes yet, and nurture saves still refuse them.

### Member writer compatibility boundary (LIVE-875)

The session-owned member grid save refuses incoming native node cells or stored bench, and
stale legacy saves or clears against native `meta.entityGrid`, before sanitization or either
metadata RPC. Parsed legacy projections and ordinary legacy saves/clears remain supported.
The actual-action probe checks 164 refusal cases against pinned historical storage-shape
reconstructions with synthetic authored values, an adversarial synthetic nested fixture, and
malformed stored native documents, then proves the real metadata helper only
writes the signed-in member's grid key. This does not enable native storage or rendering,
remove type dedupe, or close task 10, task 11, or the parent E0 programme.

### Space writer compatibility boundary (LIVE-887)

The current Space page editor still writes the legacy type-keyed document. Its autosave,
publish and draft-discard actions refuse incoming native object cells or stored `bench`, and
refuse stale legacy mutations when either stored published or draft layout is native. Rejection
happens after authorization and before sanitization or a preferences write, preserving authored
node identities, nested bags and bench work. A legacy read's sibling `nodes` projection remains
compatible and is still omitted from storage.

This is a bounded safety prerequisite, not task 10 or 11 completion. All six type-dedupe sites,
node mutations, inline rendering and the other member/email/importer writer conversions remain
open. Native documents cannot be edited through the legacy Space lifecycle; no backfill or new
node persistence is enabled. `check-space-node-write-safety.mjs` runs the real actions with framework,
auth and data imports stubbed, over pinned historical storage-shape reconstructions with synthetic
authored markers and an adversarial synthetic full document, checking zero writes and byte-identical
preserved preferences.

### 1.6 Data migration

**No SQL migration.** All five stores are opaque JSONB. Recommended: **lazy upgrade-on-read plus a
one-shot script.** `upgradeLayout` in `parseEntityLayout` makes every read correct on day one; then
`scripts/upgrade-entity-layouts.mjs` (service-role, `--dry-run`, per-row diff) normalizes the 41
rows. If it is never run, nothing breaks.

A SQL `jsonb`-surgery migration is **not** viable: the transform needs the registry to know a type's
category and validate its content, and SQL does not have the registry.

Snapshot first — `create table _entity_layout_backup_20260810 as select id, preferences from
public.spaces where preferences ? 'profileLayout'`, and the same for the 19 email documents.

### 1.7 What could break

| Risk | Detail |
|---|---|
| 🔴 **The email crons — TWO, not three** | `/api/cron/nurture` and `/api/cron/space-campaigns` render the 19 email documents through `renderEmailLayout` (`render.ts:637`), which does `content[id]`. ⚠️ **`/api/cron/space-drips` does NOT touch block documents at all** — `lib/spaces/drip-runner.ts:63` builds HTML from a plain-text `space_drip_steps.body` and never imports `compileEmailDoc`. An earlier draft counted it. **Two outbound send paths, no visual gate.** Golden-string tests land *before* `render.ts` is touched, not after |
| 🔴 **`layout-equal.ts` is a byte comparison** | It powers the "unpublished changes" badge and draft-discard. Changing the canonical shape makes every Space read dirty exactly once — harmless, but expect it. Worse: `layout-equal.test.ts:94-111` asserts on the **source text** of `actions.ts`, so those fail on any rename |
| ⚠️ **`selectedId` is the shared editor selection** | With duplicate types allowed, selection must key on `nid` or clicking the second text block focuses the first |
| ⚠️ **`MEMBER_CHROME_BLOCK_IDS` locked rows** | `profile-page-builder.tsx:1062` passes `lockedIds` — a type-level lock over what is now a node list. Becomes "lock every node of these types" |
| ⚠️ **`lib/importer/compose.ts`** | Builds `content[id] = bag` from Vera's plan (`:120`, `:128`). Both `compose_page` and `planToLayout()` assume one node per type |
| ✅ **Member grids** | Zero stored rows. No migration risk at all on `profiles.meta.entityGrid` |

**Lift: L** on its own. With §7 (the CRDT) it is the reason E0 is **XL**.

---

## 2. Unknown-block preservation

### 2.1 The bug, and how much of the fix already exists

`lib/page-editor/templates/index.ts:50-54` — `content.every(b => KNOWN_BLOCKS.has(b.type))`. **10
call sites in 9 route files.** Eight of them degrade a live page to a template. The ninth is the
destructive one:

`app/(main)/edit/[slug]/page.tsx:28` — *"Prefer the saved draft, but only if every block in it is
still a known block type."* **One renamed block type and the operator opens the editor to a code
template, publishes, and the draft is gone.**

✅ **The renderer is already correct and the plan should absorb that.** `block-render.tsx:171`
(`if (!ctx.config.components[item.type]) return null`), `:185` and `:223` already skip an unknown
item without throwing — documented as deliberate Puck parity. The editor is already tolerant too
(`desktop-editor.tsx:448`, `mobile-editor.tsx:598`/`:677`, `data-ops.ts:57` all fall back to
`entry?.label ?? block.type`). **Nothing preserves-or-discards at the render layer. The entire bug is
one loader predicate.**

### 2.2 The replacement

```ts
/** Well-formed: content is a non-empty array of {type:string}. Says NOTHING about whether the
 *  types are known — that is the renderer's problem, not the loader's. */
export function isWellFormed(data: unknown): data is Data

/** Every block resolves. Used ONLY to decide whether to seed a brand-new page from a template.
 *  NEVER to discard a stored document. */
export function isFullyKnown(data: Data): boolean

/** The unknown types present, for the editor placeholder and check:doc-safety. */
export function unknownTypes(data: Data): string[]
```

- **Live page:** `isWellFormed(published) ? published : template`. An unknown node renders nothing
  (already true). The rest of the page survives.
- **Editor:** the draft is never discarded. An `UnknownBlock` placeholder renders a selectable,
  movable, deletable card naming the type — `puck.isEditing`-only, so a visitor never meets it.
- **Round-trip:** the placeholder holds the original `props` **by reference** and re-emits it
  untouched. `data-ops.ts` mutations already spread `Item` opaquely, so this is free. `makeItem`
  throwing on an unknown type (`data-ops.ts:100`) is correct and stays.

### 2.3 What could break

- ⚠️ **`check:render-path` is exact-match** and all 8 gated route files are in the change set. It
  counts top-level components declared **beside the default export**, so `UnknownBlock` must live in
  `lib/page-editor/config.tsx` or a `components/page-editor/blocks/` sibling — **not** in a route
  file. Any count that does move edits `scripts/render-path-bodies.txt` in the same PR.
- ⚠️ **A document that was silently falling back is now rendered.** If either of the 2 published
  `pages` rows currently fails the predicate, its page **changes appearance on deploy.** Diff
  `isFullyKnown` over both before shipping.
- ⚠️ `pricing/page.tsx:303` uses the predicate as a branch, not a ternary — verify the else-branch.

**Lift: M.** One predicate, nine routes, one new CI gate and its corpus.

---

## 3. `page_versions` + publish as a pointer swap

### 3.1 Today

`app/(main)/edit/actions.ts:24-41` — publish is a single upsert writing `data` **and**
`published_data` to the same value. **The previous published document is gone.** `unpublishPage`
nulls `published_data` and keeps `data`; that is the only recovery that exists, and it only rescues
the draft.

### 3.2 On RLS — the house convention here is *not* a quad

`pages` is service-role-only and fail-closed: RLS on, **no policies**, listed `internal` in
`scripts/table-grants.txt:188` and in `scripts/rls-deny-all.txt:60`. **A version table holding the
same documents must not be more reachable than the table it versions.** So the correct posture is
RLS-on-no-policy plus the explicit `revoke` that `check:grants` requires — exactly `signup_leads`.
(`claim_tokens` was the other example until it was dropped on 2026-08-24, [ADR-1108](DECISIONS.md).)

The permissive quad becomes correct only when E10 un-gates per-Space authoring. Write it into the
migration as a **commented Phase 2 block**, which is precisely what `20260924000100_app_instances.sql`
did, and it worked.

```sql
create table if not exists public.page_versions (
  id            uuid primary key default gen_random_uuid(),
  page_id       uuid not null references public.pages(id) on delete cascade,
  space_id      uuid references public.spaces(id) on delete cascade,  -- denormalized: the tenancy wall
  revision      integer not null,        -- monotonic per page_id, 1-based
  data          jsonb not null,          -- IMMUTABLE. Never updated after insert.
  title         text,
  seo_title     text,
  seo_description text,
  og_image_url  text,
  note          text,                    -- optional operator label
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now()
);

create unique index if not exists page_versions_page_revision_key
  on public.page_versions (page_id, revision);
create index if not exists page_versions_page_created_idx
  on public.page_versions (page_id, created_at desc);
-- An unindexed FK makes a profile delete scan this table.
create index if not exists page_versions_created_by_idx on public.page_versions (created_by);

alter table public.page_versions enable row level security;
revoke all on table public.page_versions from anon, authenticated;
```

Plus on `pages`: `add column if not exists published_version_id uuid references public.page_versions(id) on delete set null`.

**Publish becomes:** insert an immutable version row, then `update pages set published_version_id = …`.
That update is the pointer swap. **Rollback is one row update** — no data movement — which is what
makes it a real rollback rather than a restore.

`published_data` is kept and dual-written for one full release, then dropped once the read path moves.

⚠️ **Ledger edits in the same PR:** `scripts/table-grants.txt` (`page_versions internal`) and
`scripts/rls-deny-all.txt`. `check:grants` enforces a **bijection**, so a new table with no verdict
fails CI.

### 3.3 What could break

- 🔴 **`published_data` has two readers on the marketing critical path.** Dual-write for a full
  release; **do not flip the read in the same PR as the write.**
- ⚠️ **Concurrent publish races** on `max(revision)+1`. The unique index is what makes the race
  *safe*; retry on `23505` or take an advisory lock on `page_id`.
- ⚠️ **Unbounded growth.** Ship a retention decision now (keep last 50 per page + every version ever
  pointed at) or it becomes an E2 cleanup.
- ⚠️ `pages.space_id` is nullable; `page_versions.space_id` must mirror that or the FK fails on an
  untenanted row.

**Lift: M.**

---

## 4. `app_instances` writers

### 4.1 🔴 SUPERSEDED 2026-08-25 — there is no constraint, because there is no table

**`app_instances` was dropped on 2026-08-19** by `20270316000000_drop_app_instances_until_e0.sql`
(OWN-031, *"do best practice"*), whose own text names E0 as the owner that will **re-create it with
its writers**. Verified absent in the live database 2026-08-25 ([ADR-1129](DECISIONS.md)).

That deletes the blocker rather than solving it, and it makes task 16 **cheaper, not harder**:

| The plan said | The tree says |
|---|---|
| Widen the `surface_type` CHECK from 6 values | There is no CHECK. There is no column. There is no table |
| **NOT ADDITIVE** — drop-and-add, deliberate-apply per `WORKFLOW.md` | A `create table` is **additive**. No ceremony |
| Pre-flight is trivial: 0 rows | Still trivial: 0 rows, because there is no table |
| Task 16 (widen) precedes task 17 (writer) | **16 and 17 are one PR**: create the table WITH its first writer, which is the whole lesson OWN-031 drew |

The vocabulary question below is still live and still the right answer — the new table takes the
architecture's four values, not the old six. The migration version for that work is assigned
centrally; do not derive it from the ledger head.

<details>
<summary>The superseded §4.1, kept because its reasoning about the vocabulary is what task 16 still needs</summary>

### 4.1 (superseded) A vocabulary collision that blocks the first writer

`surface_type` carries `check (surface_type in ('page','space','email','spotlight','rail','other'))`.
[`EDITOR-ARCHITECTURE`](EDITOR-ARCHITECTURE.md) §3 declares a **different** vocabulary:
`profile-inapp | spotlight-public | space-profile | space-site`.

**These do not map one-to-one.** The architecture's headline finding is that `profile-inapp` and
`spotlight-public` are two surfaces of one kind — and the CHECK constraint has a single value
(`spotlight`) covering both. This *is* E0's "surface-vocabulary reconciliation" line item, and it is
**blocking**: the first writer either conforms to the old enum and immediately needs a widening
migration, or the enum is widened first. **Widen it first.** A CHECK change is drop-and-add, so it is
**NOT ADDITIVE** under `docs/WORKFLOW.md` and needs the deliberate-apply treatment. Pre-flight is
trivial — 0 rows.

</details>

### 4.2 The first writer

Not the Puck page editor and not `page_settings`. It is **`saveSpaceGridLayout`**
(`app/(main)/spaces/[slug]/settings/profile/actions.ts:158`) — the one place a node acquires a
durable placement identity, which §1 is what grants.

```ts
// lib/apps/instances.ts (new, ~120 LOC)
syncInstancesForSurface(
  spaceId: string,
  surface: { type: SurfaceType; ref: string | null },
  nodes: Array<{ nid; type; slot; position }>,
  actorProfileId: string,
): Promise<void>
```

Every clause earns its place:

1. **`app_instances.id = node.nid`.** The migration's own comment says `id == the layout slot's
   block_id`. §1's `nid` **is** that identity — which is why §4 lands after §1 and not before.
2. **`manifest_key` = the registry block type.** `app_asset_id` stays NULL; the column is nullable
   exactly so a code-only App still places.
3. **Reconcile, never replace.** Delete-all-then-insert loses `created_at` and breaks any analytics
   keyed on placement age.
4. **The layout JSONB stays the placement authority.** Do **not** start reading placements from this
   table in E0 — that is E2. E0's writer makes the table *true* so E2 can build the usage index on it.
5. **Best-effort, never blocking.** A failed instance sync must not fail a layout save; the table has
   no reader yet and a gap is recoverable by the rebuild scan §5 of the architecture already requires.
6. **Service-role**, matching every other writer. The Phase 2 quad exists for future anon reads.
7. **`space_id` comes from the server-resolved Space, never from the wire.**

Call it on **publish**, not on every 600 ms autosave.

**Lift: M** (S for the writer; M once the non-additive vocabulary migration is counted).

---

## 5. `platform_flags.render_path`

### 5.1 The constraint that shapes it

**`platform_flags.value` is `boolean`** (`lib/database.types.ts:9501`). There is no jsonb column, so
a per-surface map cannot live in one row.

**Decision: one boolean key per surface** — `render_path_marketing`, `render_path_space_profile`,
`render_path_spotlight`, `render_path_email`, `render_path_site`. Five rows, and every one gets
`platform_flag_events` audit and the existing `setPlatformFlag` writer for free.

Rejected: a JSON string in `platform_settings`. It loses the audit ledger (`listFlagEvents` reads
`platform_flag_events`, which `setPlatformSetting` never writes) and it needs a parser that can fail.

### 5.2 Default direction — the reflex is wrong

Seed every key **`false`** (the old path) and flip per surface at cutover. **The `catch` default must
also be `false`:** a database hiccup must never silently promote an unproven renderer onto a live
page.

⚠️ Note the asymmetry against `demoModeEnabled` and `referralsEnabled`, which default **true** on
error. A reviewer pattern-matching on those will copy the wrong default — **say why in the comment**,
the way `veraBreakerArmedFlag:210-212` does.

### 5.3 Where the toggle lives

`app/(main)/admin/page-layout/` — the console already exists, already has `actions.ts`, and already
manages per-route chrome, **so no `ADMIN_MODULES` / `SPACE_MODULES` row is needed and `check:menu`
stays green.**

⚠️ **A flag nobody reads is worse than no flag.** Ship the reader wired into at least one branch
point in the same PR, or it becomes another `surfaces.page = {}`.

**Lift: S.**

---

## 6. The `bindings.tsx` claim — 🔴 it was wrong

**`lib/apps/bindings.tsx` does not exist, nothing imports it, and the build is green.** An earlier
draft of [`EDITOR-ARCHITECTURE`](EDITOR-ARCHITECTURE.md) §2.4 and of E0's scope line said three
modules still imported a deleted file. That was false and both are corrected.

Evidence: `lib/apps/` has 16 files and no `bindings.tsx`; `git log` has never seen that path; the
three cited lines (`catalog.ts:7-8`, `types.ts:7-8`, `app-registry.tsx:14`) are **header comments**,
and two of them say the module is deliberately *not* used from there; a repo-wide grep returns 12
hits, **all comments**, in 8 files; `tsc --noEmit` exits **0**, and a missing module is `TS2307`,
which is not suppressible here.

**The underlying gap is real and worse than a broken import.** The resolver was never written, so
349 App rows still cannot resolve to a component — and unlike a broken import, that fails *silently*,
by letting the rows look resolvable. It is `check:surface-binding` work, and that gate lands in **E0** with the other four
([ADR-977](DECISIONS.md) D-10) — only its *green-on-the-new-registry* proof belongs to E1.

**Lift: XS**, and it *removes* an item from E0.

---

## 7. The CRDT — what [ADR-976](DECISIONS.md) D-2 adds

Multiplayer is the reason E0 is **XL** rather than **L**. Full design in
[`EDITOR-ARCHITECTURE`](EDITOR-ARCHITECTURE.md) §4.1; the E0-specific work:

| Item | Detail | Lift |
|---|---|:---:|
| **Add the dependencies** | ⚠️ `yjs`, `y-prosemirror`, `@tiptap/extension-collaboration` — **none is installed.** Tiptap 3.29 + ProseMirror are, but v3 dropped v2's `y-prosemirror` re-export, so this is three new packages, not zero. Check bundle impact against the public-render ratchet in the same PR | S |
| **Yjs document schema** | `Y.Array` of nodes, `Y.Map` per node's `content`, `Y.Text` for rich text | M |
| **Bidirectional mapping** | `toYDoc(tree)` / `serialize(ydoc)`, with `serialize(toYDoc(t)) === t` as a hard test over the frozen 41-document corpus | M |
| **Realtime channel + authz** | Supabase Realtime broadcast; a client may only join a page it can edit — checked server-side, not by the client's own claim | M |
| **Awareness** | Presence + cursors, ephemeral. **A cursor that reaches the database is a bug** | S |
| **Debounced snapshot** | Encoded state into the draft row; `page_versions` stores **serialized trees, not CRDT state**, so a restored version is readable without a CRDT runtime | S |
| **`Y.UndoManager`, per client** | Undo reverts *your* edit, never a collaborator's. A shared undo stack is a defect, not a simplification | S |
| **Reconnect / offline** | Update buffering and replay | M |

🔴 **The hard constraint: zero editor bytes on the public render.** No CRDT, no Realtime client, no
awareness in a visitor bundle. Ratcheted in `EDITOR-ARCHITECTURE` §7.3 because this regresses via an
innocent shared import, not via a decision.

⚠️ **Server authority weakens.** The server cannot reject an edit — clients converge independently —
so **schema validation moves to a boundary at snapshot-and-publish time**, and an invalid
intermediate state is normal rather than an error. This is a real change to where validation lives
and it must be designed in, not discovered.

**Sequencing:** the CRDT work depends on §1 (nodes must have stable ids before they can be CRDT
entries) and is otherwise parallel to §2–§6.

---

## 8. The ordered task list

Sequenced by hard dependency, not by size. One PR per row unless noted. The status marks in this
table are dated and several are behind the tree: `pnpm ledger:view PROG-E0` carries the status of
every task as re-tested on 2026-11-16.

| # | Task | Depends on | Lift | Gate to land it |
|---:|---|---|:---:|---|
| **1** | ✅ **DONE.** Correct the `bindings.tsx` claim in the docs; tidy the three header comments | — | XS | — |
| **2** | ✅ **DONE 2026-10-19 — [ADR-1833](DECISIONS.md), LIVE-1002.** Migration `20270346011400` seeds the 5 rows false; `lib/render-path.ts` reads fail-closed; the switch is on `/admin/page-layout`. First branch point lands with task 14 | — | S | Readable + auditable in `platform_flag_events`. ⚠️ Verified 2026-08-25: **0 of the 5 keys exist** in `platform_flags` (25 rows, none `render_path_*`) |
| **3** | ✅ **DONE — [ADR-978](DECISIONS.md).** `isWellFormed`/`isFullyKnown`/`unknownTypes` ship in `lib/page-editor/templates/index.ts`; `isRenderable` is a deprecated alias; the Space twin is `templates/space.ts` | — | M | `check:render-path` green, ledger untouched |
| **4** | ⏳ **HALF DONE.** `check:stored-blocks` + `scripts/stored-block-types.json` ([ADR-1055](DECISIONS.md)) cover the **Puck** catalog; `check:entity-layouts` + `scripts/entity-layout-corpus.json` ([ADR-1129](DECISIONS.md)) cover the **entity** catalog's 37 documents. The round-trip half runs in `check:node-document-safety` for the entity catalog (save, load, save through both write guards) and in `check:puck-document-safety` for the Puck catalog (LIVE-4632: 6 pinned documents covering all 362 registry types, nested slots, zones, parked and unknown blocks, through the `/edit`, Space page and website save paths; [`EDITOR-GATES.md`](EDITOR-GATES.md) §2); D6 has no gate yet | 3 | S | New gate green, wired into `ci.yml` |
| **5** | `page_versions` migration + both ledger rows + regenerate types | — | S | `check:migrations` · `check:rls` · `check:grants`. ⚠️ **Do not land it without task 6** — a table with a perfect schema and no writer is what OWN-031 dropped `app_instances` for |
| **6** | Publish as pointer swap; dual-write; `revertToVersion`; version-history **Focus** panel (one line in `page-chrome.ts`) | 5 | M | publish → revert → publish round-trips |
| **7** | Drop `published_data` from the read path, then the schema | 6, +1 release | S | Zero readers remain |
| **8** | ✅ **DONE — [ADR-1129](DECISIONS.md).** `BlockNode` + `upgradeLayout()` in `lib/entity-blocks/node-tree.ts` — pure, total, idempotent, deterministic ids, and the bench partition §1.2 was missing. NOT in any read path | 4 | M | `upgrade(upgrade(x)) === upgrade(x)` over the 37 frozen `EntityLayout` shapes; `benchLoss()` empty on every one |
| **9** | Call `upgradeLayout` in `parseEntityLayout` — readers node-shaped, nothing written | 8 | S | Full suite green; visual diff zero. Backlog `LIVE-119` |
| **10** | ✅ **DONE 2026-10-19 — [ADR-1830](DECISIONS.md), LIVE-960.** The six dedupe sets are deleted and `lib/entity-blocks/block-limits.ts` holds the one per-type policy. The stored `bench` already exists on the node tree (`NodeLayout.bench`, task 8); the legacy writers reach it at task 11 | 9 | M | Two `text` blocks coexist; two `offerings` refused |
| **11** | ✅ **DONE 2026-10-19 — [ADR-1831](DECISIONS.md), LIVE-1000.** `lib/entity-blocks/node-ops.ts`: the rows-ops mutations on nodes by `nid`, `sanitizeNodeLayout` (per-node `sanitizeBlockContent`, unknown types preserved, rows folded to the kind maximum) and `resolveNodeRows`. Pure; no writer or renderer switched (that is 12 and 14) | 10 | M | CodeQL clean; no user-originated write key anywhere |
| **12** | ⏳ **HALF DONE 2026-10-19 — [ADR-1832](DECISIONS.md), LIVE-1001.** READ half landed: `EntityGrid` is generic over its cell item, `resolveNodeRowsFor` in node-ops, and the member + Space profile renderers render nodes, proven byte-identical by goldens frozen before the switch. EDIT half: ✅ the node store (LIVE-1004, [ADR-1835](DECISIONS.md), `node-layout-store.tsx`, not yet imported); still open: the store (`selectedId` → `selectedNid`), `live-profile-grid`, `profile-page-builder`, `space-canvas/*`, `admin/email-studio/*`, the two owner previews | 11 | M | old ⇄ new `renderToStaticMarkup` equal per block |
| **13** | 🔴 **Email path** — `render.ts` + 6 siblings | 12 | M | **Email golden strings land first.** 19 live documents on 3 crons |
| **14** | ⏳ **SPACE WRITER DONE 2026-10-19 — [ADR-1834](DECISIONS.md), LIVE-1003** (flag-gated native store; nothing sends nodes yet). Actions, routes, importer, AI — 12 route/action + 8 lib files | 12 | M | `check:doc-safety` green on the corpus |
| **15** | Backfill `scripts/upgrade-entity-layouts.mjs` — dry-run, per-row diff, snapshot first | 14 | S | 41 rows normalized; re-run is a no-op |
| **16+17** | 🔴 **RE-SCOPED 2026-08-25 (§4.1).** The table was DROPPED on 2026-08-19, so this is one **additive** `create table` carrying the four-value surface vocabulary, shipped in the SAME PR as `lib/apps/instances.ts` and the first writer on `saveSpaceGridLayout`'s publish path | 11 | M | Publishing writes N rows whose `id` = the node ids. Migration version assigned centrally |
| **18** | **CRDT** (§7) — schema, mapping, channel + authz, awareness, snapshot, undo, reconnect | 11 | L | Round-trip exact; two clients converge; **zero editor bytes public** |

**Critical path: 8 → 9 → 10 → 11 → 12 → 13**, with **18** branching off 11. Items 1–7 and 16+17 are
fully parallel. ✅ **8 is done, so the head of the critical path is now 9** ([ADR-1129](DECISIONS.md)).

⚠️ **Item 3 should land first regardless of everything else.** It is the only item on this list that
is *currently destroying author work* every time a block type is renamed.

---

## 9. Two prerequisites from outside E0

- ⏳ **`FINALIZE-PLAN` 1.2/1.3** (recapture the 72 stale visual baselines) **gate E0's START** —
  re-read 2026-08-25: **1.2 is ✅ done** (62 of 72 recaptured on run `31422100196`); **1.3 is still
  open** (`/feed` and `/settings` have no `a11y-baselines.json` entry, so seeding them is a
  deliberate `--force`). Items that touch no rendered surface — task 8 and this pass — are not held
  by it; anything that moves pixels is.
  ([ADR-976](DECISIONS.md) D-8); the *rest* of FINALIZE Phase 1 gates E1. An earlier draft of this
  bullet said 1.2 gates "E1, not E0" and then cited D-8 saying the opposite in the same sentence.
  Items 8–14 are additionally covered by `renderToStaticMarkup` equivalence, which works even while
  the visual suite is red — that is a second net, not the reason to start early.
- ✅ **Branch protection — CLOSED 2026-08-10.** The ruleset now requires `checks` · `analyze` ·
  **`lint`** · **`test`**, verified by reading it back. Every gate specified above is a real gate.
  ⚠️ `pr-compare` remains advisory on purpose: requiring it before the baselines are recaptured
  would block every PR on a pre-existing failure. Pair the two changes.
