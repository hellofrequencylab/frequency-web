<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# How to read this file

This is the **session index**, not a second copy of the canons. Each locked contract lives in one doc. If this file and that doc disagree, **the canon wins**, and this file gets shortened, not restated. Readings, counts, and "what shipped last week" live in PR bodies and `pnpm backlog`, never here ([ADR-1355](docs/DECISIONS.md), [ADR-1446](docs/DECISIONS.md)).

Orientation for a human: [`docs/START-HERE.md`](docs/START-HERE.md).

| If you are about to… | Read this, then stop restating it |
|---|---|
| Merge, debug a deploy, touch a `postbuild` gate, or add a route | [`docs/DEPLOY-SAFETY.md`](docs/DEPLOY-SAFETY.md) |
| Respond to an incident (a cron, the queue, a webhook, the database, AI, a bad deploy) | [`docs/RUNBOOKS.md`](docs/RUNBOOKS.md) |
| Pick up work, file a finding, or close a row | [`docs/BUILD-BACKLOG.json`](docs/BUILD-BACKLOG.json) · `pnpm backlog` · `pnpm packets` |
| Name something a human will read | [`docs/NAMING.md`](docs/NAMING.md) then [`docs/CONTENT-VOICE.md`](docs/CONTENT-VOICE.md) ; web copy follows [`docs/marketing/voice-and-language-guide.md`](docs/marketing/voice-and-language-guide.md) (the language authority) |
| Change a page layout, or add a public marketing page (kit components only, `check:marketing-kit`) | [`docs/PAGE-FRAMEWORK.md`](docs/PAGE-FRAMEWORK.md) |
| Add or change a create/edit field | [`docs/STUDIO.md`](docs/STUDIO.md) |
| Touch a payment button | [`docs/CHECKOUT.md`](docs/CHECKOUT.md) |
| Add an admin / Space menu item | [`docs/MENU-CONTRACT.md`](docs/MENU-CONTRACT.md) |
| Route a doc after a change | [`docs/DOCS-PROTOCOL.md`](docs/DOCS-PROTOCOL.md) |
| Write a PR, report, or in-product empty state | [`docs/PRESENTATION.md`](docs/PRESENTATION.md) |
| Touch a block, block registry, or the page editor | [`docs/EDITOR-ARCHITECTURE.md`](docs/EDITOR-ARCHITECTURE.md) |

# Deploy safety

`main` is protected. **Merging deploys to production.** The 2026-08-11 outage: a green source tree shipped an artifact the container could not hold. Full incident and rules: [`docs/DEPLOY-SAFETY.md`](docs/DEPLOY-SAFETY.md).

- **The artifact is gated in `postbuild`, not CI.** CI never builds. Vercel runs `pnpm build` (`vercel.json` pins it). Seven gates fail that build: `check:build-budget`, `check:og-trace`, `check:cache-budget`, `check:shell-weight`, `check:build-fanout`, `check:notfound-routes`, `check:editor-bundle-bytes`. Watch the trend those gates print. Do not paste a reading into this file.
- **When a budget gate fires, fix the fan-out, do not raise the budget.** Anything reachable from a root layout, a ROOT metadata file, or a shared server module is multiplied by every route beneath it. Client twin: anything statically reachable from `components/layout/app-shell.tsx` is parsed on every phone on every `app/(main)` route.
- **Run the control before theorising.** Redeploy the last known-good tree before inventing a platform story. Let builds finish; cancelling destroys the evidence.
- **Every fail-safe needs a gate that notices it fired.** A swallowed error is an invisible regression.
- A build-blocking gate that has never seen a real artifact is the 2026-08-11 incident with the roles reversed. Wire the gate in the same change as the green build that proves it.

# The one list

**[`docs/BUILD-BACKLOG.json`](docs/BUILD-BACKLOG.json) is the only record of what is done** ([ADR-1043](docs/DECISIONS.md)). `pnpm backlog` is the working view. `pnpm packets` is the next agent-workable row per derived lane.

- **A new plan / TODO / roadmap / audit file is allowed; an undeclared one is not.** Add it to `scripts/planning-docs.txt` in the same PR — that is the whole cost, and the set is shrinking. `pnpm check:one-list` does not ban documents; it bans a second record of status. A finding that needs no spec is a backlog row, not a file.
- **Never record status in prose.** Specs and ADRs explain the work. Every planning doc must point at the JSON in its first 25 lines, or carry a SUPERSEDED banner.
- Every open row has `priority` (P0–P3) and a `verify` probe that measures a **consequence**. `pnpm check:backlog` fails both ways (stale `open`, regressed `done`).
- Close a row by making its probe pass. Never delete the probe.
- **Re-test a row's premise before you work it**, especially when it says it cannot be checked ([ADR-1082](docs/DECISIONS.md)).
- **A feature PR never edits `docs/BUILD-BACKLOG.json` or `docs/DECISIONS.md`. It writes fragments** ([ADR-1635](docs/DECISIONS.md), `pnpm ledger:view --adr 1635` until it is compacted): `docs/ledger/rows/<ID>.json` (a new row's full object, or `{"id", "patch": {...}, "append": {"detail": "..."}, "wave": "W7"}` to edit one) and `docs/ledger/adr/ADR-<n>.md` (the ADR, heading first). `pnpm ledger:close <ID> --verify-file <probe> --note <text>`, `ledger:add <row.json> --wave W7` and `ledger:adr <adr.md>` write them (`ledger:next` gives free ids). `scripts/lib/ledger.mjs` merges them; every check reads that merged view, and `pnpm ledger:view <ID>` prints a row from it. Past 30 fragments, a housekeeping PR runs `pnpm ledger:compact` (safe any time: it re-points rows that cited a fragment, ADR-1730). A done or parked row leaves its wave by itself: no slate edit. A probe that reads a row or an ADR uses the loader, never the raw file. Fragment PRs do not conflict, so they merge in parallel.
- **A branch that already edits the two files converts before it merges:** `git fetch origin main && pnpm ledger:from-diff`, commit, then `git merge origin/main`. It refuses, writing nothing, when an edit cannot be a fragment.
- **Legacy path** (a refused conversion, a `meta` edit, a compaction): a conflict on the two files is still not hand-work. `git merge origin/main`, then `pnpm fold`, then `pnpm check:adr && pnpm check:backlog`. It merges both by key and REFUSES naming the id when both sides changed the same one. Never hand-edit the JSON.
- **Bring main into a branch with `pnpm merge:main`**, not a bare `git merge` ([HYG-273](docs/ledger/rows/HYG-273.json)). Theme registries are one-line lists that probes read with `[^\n]*`, so parallel theme branches collide on the same line; it merges those token by token against the merge base (a removal stays removed, both additions kept), stacks two record entries added at one spot, and leaves anything else marked for you. Read the lines it prints, run their probes, then push.
- **An ADR that retires another links it** in its Status line (`**Supersedes** [ADR-n]`, linked to the entry). The old entry must say who replaced it; compaction writes that pointer, and `pnpm check:adr` fails on a one-way link in the base file ([ADR-1730](docs/DECISIONS.md)). On any theme, read the newest ADR first.
- **Evidence goes stale too.** When a row's open evidence says a migration is unapplied or a flag is off and that changes, append it to the row the same day.
- After a ready PR, arm squash auto-merge. Stay off `cursor/cloud-agent-workspace-8978`. One row per feature PR; a housekeeping PR (compaction, meta scan) may append to many rows but closes only rows whose probes it makes pass. Never merge red.

# Which plan is live

Status is the JSON. These four docs explain the work; they do not track it:

- [`docs/UX-MATURITY-PLAN.md`](docs/UX-MATURITY-PLAN.md) — near-term program (ADR-925).
- [`docs/BUILD-LIST.md`](docs/BUILD-LIST.md) — phase runway, including parked phases (ADR-921).
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — ADRs. A plan that contradicts an ADR is stale.
- [`docs/EDITOR-ARCHITECTURE.md`](docs/EDITOR-ARCHITECTURE.md) — editor program E0–E10. Read before any block or page editor.

`BUILD-CATALOG`, `A-PLUS-ROADMAP`, `OPEN-THREADS`, `REMAINING-WORK`, `DEVELOPMENT-MAP`, `BACKLOG`, `MASTER-PLAN`, `BUILD-PHASES`, `CHECKLIST`, `PATCH-LIST` are history. Each has a superseded banner. Do not update them for status. `BUILD-SEQUENCE` and `MASTER-TODO` were absorbed into [`docs/BUILD-BACKLOG.json`](docs/BUILD-BACKLOG.json) (HYG-104) and removed.

When the code and a doc disagree, **the code wins**, and the doc is fixed in the same pass.

# Naming, voice, docs, presentation

- **Names:** [`docs/NAMING.md`](docs/NAMING.md) always wins.
- **Voice:** [`docs/CONTENT-VOICE.md`](docs/CONTENT-VOICE.md). Camp counselor you actually respect. No em dashes in brand copy. AI paths read `lib/ai/voice.ts`.
- **Docs router:** technical → git (`docs/` + ADR). Instructional / operator → Notion training DB (`collection://96c71490-1114-4c73-9547-88b5140126ed`), update in place. Member how-to → `content/help/`. Full spec: [`docs/DOCS-PROTOCOL.md`](docs/DOCS-PROTOCOL.md).
- **Presentation:** [`docs/PRESENTATION.md`](docs/PRESENTATION.md). Lead with the answer. No hardcoded hex in UI.

# Locked product contracts (do the small change, not a parallel system)

**Pages.** Pick a shell from `@/components/templates` by what the content is: Stream, Index, Detail, Dashboard, Focus, WizardShell, Admin. `RailGrid` is a layout primitive, not a shell. The right rail is on every member page; `railFor(pathname)` is the code default and a stored override can beat it. Compose `PageHeading`, `StatCard`, `EntityCard`, `EmptyState`. Server Components by default; slow work behind `<Suspense>`.

**Wizards.** Edit `lib/studio/entities/*.ts` and register it. Kernel change → every wizard. The kernel stays entity-blind. Placement (`spark` / `inline` / `rail`) is the create/edit seam; rails derive from `*-rail-plan.ts`.

**Checkout.** Route both halves through `lib/billing/checkout-ui.ts` and render `components/billing/checkout-panel.tsx`. `!session.url` is true for every on-page session. A fallback must pass `forceHosted`. Status values are per-table; read the live constraint. Prices and fees follow [`docs/CHECKOUT.md`](docs/CHECKOUT.md) §9: the $3 floor, the card fee date and the donation fee each live in one module, and a free door beside a paid one refuses on the server.

**Rollout switches.** An on/off env switch reads `envFlag` (`lib/env/string.ts`: `1` / `true` / `on`), is listed in `.env.example` blank with a one-line gate, and its activation gate lives in `docs/RUNBOOKS.md`. Never read `process.env.X === 'true'` by hand.

**Admin menu.** Add a row in one of the four registered catalogs (`REGISTERED_CATALOGS` in `scripts/check-menu.mjs`). Never rewrite the rail to add an item. Frozen menu debt may shrink and never grow except the OWN-058 raise (11 → 13) that admitted Circle and Event Settings doors; the count lives in `scripts/check-menu.mjs` and MENU-CONTRACT.

Product-first ([ADR-1403](docs/DECISIONS.md)): product work outranks craft when they collide. The older bar on starting Editor / Sites / Etsy / App Platform from a scan or a docs pass is lifted by the owner (2026-10-20, [ADR-1814](docs/DECISIONS.md)): a scan or docs pass may now start those rows.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
