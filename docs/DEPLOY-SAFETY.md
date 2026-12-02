# Deploy safety — the rules the 2026-08-11 outage bought

**Read this before merging anything large, and before debugging a deploy that fails after a green
build.** Every rule below is here because breaking it cost real production time. Where a rule can be
machine-enforced it is, and the gate is named; a rule with no gate is a rule that will be forgotten.

---

## What happened, in four sentences

A 215-file PR ([#2098](https://github.com/hellofrequencylab/frequency-web/pull/2098), the Studio/Vera
wizard kernel) merged to `main`. It compiled clean, passed 26 contract guards, 9,000+ tests, lint and
typecheck — and then every production deploy died with `ENOSPC` about nineteen minutes into
`Deploying outputs`. Production served a week-old tree for a day, the wizards could not ship, and
roughly six hours went into two theories that were both wrong. The cause
([ADR-1002](DECISIONS.md)) was not in that PR at all: the build had been ~1.5× over the container's
disk budget for months, and #2098's five extra serverless functions were what finally did not fit.

---

## The rules

### 1. Measure the artifact, not only the source. 🔒 `check:build-budget`

Every gate in this repo measured the **source tree**. Not one measured the **thing that gets
deployed**. That is the whole reason a build could sit 1.5× over budget indefinitely with a green
board.

`scripts/check-build-budget.mjs` runs as `postbuild`, so it runs on Vercel's real build and fails it
before a bad artifact can ship. It sums `.next/server/**/*.nft.json` — the per-function traced set —
because **Vercel copies each function's files into that function's own directory**. A file reachable
from 400 routes is written 400 times.

> ⚠️ Vercel's own "Output files: 873 MB" line is the **unique** set. The real write was **16.73 GB**.
> Do not reason about deploy size from that number.

### 2. When a gate fails on size, fix the fan-out. Do not raise the budget. 🔒 the gate prints the fan-out

The budget is a ratchet in spirit: it may fall, and raising it needs a reason in the commit, not a
reflex. The failure output ranks costs by *size × number of functions carrying it*, which names the
cause directly. ADR-1002's was one file: `app/opengraph-image.tsx` was the ROOT metadata image, Next
inherits metadata images into every page's metadata module, that module imports `next/og`, and
`next/og` loads `sharp` — so `libvips-cpp.so` (17.7 MB) landed in 403 functions. **6.99 GB, 42% of
the build, for a codec 18 routes use.**

The general shape: **anything reachable from a root layout, a root metadata file, or a shared server
module is multiplied by every route beneath it.** That is where to look first, every time.

### 3. Run the control experiment before theorising. No gate — this one is discipline

Deploying the last known-good tree on the current infrastructure took **three minutes** and excluded
platform, region, container class and account state in one shot. Two hours of theorising before it
excluded nothing. **When something that used to work stops working, re-run the thing that worked.**

**Since HYG-259 (2026-12-02) the control on production is a Promote, not a Redeploy.** The Ignored
Build Step skips any production build whose commit is no longer main's head, so a late GitHub push
event cannot put an older commit back on the live site. A Redeploy of an older known-good commit to
production is skipped the same way. To run the control: Promote (or Instant Rollback to) that
commit's existing READY deployment, or Redeploy it as a Preview. A Redeploy of main's current head,
as in rule 9, still builds.

Both theories that ate the evening were plausible and both were dead ends, recorded in ADR-1002 so
nobody re-runs them: the Turbopack build cache (a build with the cache disabled at the platform level
failed identically) and an unpaid invoice (another project on the same account deployed throughout).

#### ⚠️ Retracted: the `node_modules` theory (2026-08-12)

A third theory outlived the other two because it was never written down as a theory. #2102's commit
message (`3a4436762`) offered, as the cache-free report's measured deltas, *"node_modules at 1073MB
against 948MB on the last healthy build, and 408 serverless functions against 403."* **The dependency
half is refuted, and nothing in the tree ever supported it.**

| Half of the claim | Verdict | Command |
|---|---|---|
| `node_modules` grew 125 MB | 🔴 **False** — the lockfile never changed | `git diff --numstat 3f8d62b89 origin/main -- pnpm-lock.yaml` → **empty** |
| 403 → 408 functions | ✅ True, and not a cause | `git diff --name-status 3f8d62b89 97443260d -- 'app/**/page.tsx' 'app/**/route.ts'` → **5 additions** |

`pnpm-lock.yaml` is byte-identical from `3f8d62b89` — the last tree that reached production — through
today's `main`, across the entire #2098 + #2099 + #2100 range. No dependency was added, removed or
bumped anywhere in the window. The reported growth was **self-inflicted measurement noise**: with
`VERCEL_FORCE_NO_BUILD_CACHE` set, pnpm re-materialises `.pnpm-store` on disk and the 106 MB
`@supabase/cli-linux-x64` binary is counted twice. That variable was removed again for this reason.

The five new functions are real, and they are the last straw rather than the weight — the build was
already ~1.5× over budget. **The two real causes, both found by measuring the artifact:**

1. **A root metadata image.** `app/opengraph-image.tsx` sat at the root of `app/`, Next inherits
   metadata images into every page's metadata module, that module imports `next/og`, and `next/og`
   loads `sharp` — putting `libvips-cpp.so` (17.7 MB) into **403 functions**: 6.99 GB, 42% of the
   build, for a codec 18 routes use ([ADR-1002](DECISIONS.md)).
2. **A path the tracer could not resolve.** `lib/ai/quality-gate.ts` called
   `join(process.cwd(), ...standard.rubricPath)`. `@vercel/nft` cannot resolve a spread of a runtime
   array, so it globbed the only thing it could — the repo root — into every function reaching that
   module, ~300 of them. The Studio tree measured **57.23 GB** with it ([ADR-1004](DECISIONS.md),
   which corrects ADR-1002's "no commit crossed the disk"; the gate that caught it is
   [ADR-1003](DECISIONS.md)).

Neither cause is a dependency. Left standing, the retracted half reads as evidence against the Studio
work in the permanent record, and it is the first thing the next reader would find.

### 4. Let builds finish. 🔴 No gate — and it cost the most

At least one cancelled production build might have completed. **Cancelling mid-flight destroys the
evidence you are trying to collect**, and the log you killed is usually the one that answers the
question. Let it run and read the log, unless the queue is genuinely blocking a fix that is ready.

> 🔵 **And when you read it, read it with the tool.** Save the build log and run
> `pnpm read:build-log <file>` ([ADR-1259](DECISIONS.md)). It prints the machine line, the cache
> lineage, every phase boundary, **the page-data gap**, the `postbuild` gate readings and the
> build system report, with `--baseline` carrying the recorded healthy and stalled bands to compare
> against. It is a reader, never a gate — see `LIVE-123` (closed 2026-09-08 on a 500-build bound,
> [ADR-1282](DECISIONS.md)), which spent four hypotheses on timestamps
> people subtracted by hand.

### 5. A green CI is not a green deploy. `main` is protected, so a merge *is* a deploy

CI never builds — Vercel owns that. So `lint`, `test`, `checks` and `analyze` all being green tells
you the source is sound and tells you **nothing** about whether the artifact fits. That gap is now
covered by rule 1, but the habit matters: after merging anything structural, **watch the production
deployment reach READY** before calling it done.

### 6. Fail-safe code must have a gate that detects the degraded state. 🔒 `check:og-trace`

`deliverCard` swallows a failed `sharp` import and serves the raw PNG rather than throwing, which is
correct — a heavy card previews on most clients, a 500 previews on none. But it means a missing
`sharp` is **completely invisible**: no error, no failed test, no red build, just every share card
silently twelve times heavier.

**Any fail-safe needs a second thing that notices it fired.** `check:og-trace` fails the build if
`sharp` is missing from a route that rasterises a card, or present in one that does not.

### 7. Verify claims against code before acting on them. Already canon in [`AGENTS.md`](../AGENTS.md)

Repeated here because it kept mattering during the incident:

- `lib/og/deliver.ts` carried a comment saying its lazy import kept the native binary "out of every
  route that merely imports this file's constants". **The intent was right and the mechanism did
  nothing** — nft reads the literal specifier out of the emitted chunk regardless.
- The handoff doc said branch `feat/studio-kernel` was deleted. It was not.
- The handoff doc named a nav commit as "stranded" on that branch. That SHA does not exist in the
  repository at all.

A comment is a claim. A doc is a claim. **Check the file.**

### 8. Split what you can measure separately

#2098 changed 215 files across the Studio kernel, 14 manifests, AI wiring, migrations and CI scripts,
and merged as one commit. Nothing about it was wrong — but when the deploy broke there was no way to
ask *which part*, and the answer turned out to be "none of it, it was the last straw". Where work can
land in slices that each deploy on their own, it should.

### 9. A build that dies in `[next]/internal/font/google/*` gets REDEPLOYED before it gets debugged

**Measured 2026-08-12.** PR #2109's deploy failed with `module-not-found` repeated across
`[next]/internal/font/google/nunito_*.module.css`. Fifteen seconds earlier, `fonts.gstatic.com`
returned **HTTP 404** on five Nunito `woff2` URLs that Google's own CSS had just named. `next/font`
caches only in memory (`loader.js:45-46`) and `retry.js` retries a 404 straight back into the same
404. A redeploy of the byte-identical commit went green.

This is rule 3 with a specific name attached: **the control costs three minutes and settles it.**

⚠️ **The tempting wrong theory, and how it was killed.** The failing build opened with *"Previous
build cache was too large, starting from a clean state"*, so the obvious story was "cold cache
forced a font re-fetch". The orchestrator stated that as the likely cause. **It is wrong, and the
control was already sitting in the logs**: the successful redeploy printed *"Skipping build cache,
deployment was triggered without cache"* — it was **also cold**. Two cold builds, opposite
outcomes. Reasoning from a plausible mechanism instead of looking for the control is exactly the
`node_modules` mistake in §3, made again by the same process nine hours later.

⚠️ **Superseded on 2026-08-17 — the paragraph below is kept because its measurements are still
right and its conclusion is instructive. See rule 10, at the end of this section.**
It reads "leave it alone" because it assumed the build cache *is* the Turbopack cache. It is not:
`@vercel/next`'s `prepareCache` caches `node_modules/**` **and** `.next/cache/**`, and the install is
the bigger, flatter and far more valuable half. A correct fact and a wrong assumption gave a wrong
verdict for five days ([ADR-1064](DECISIONS.md)).

**The cache is a real but separate finding, and the measured answer is to leave it alone.** It is
discarded on **6 of 38 builds (15.8%)** because Turbopack's cache grows past Vercel's 1.50 GB limit
— a sawtooth of ~1.07 GB clean, ~1.33 GB warm, then 1.64 GB and invalidated, so it survives about
one reuse. It is worth roughly **13 seconds on a four-minute build**, and the two fastest builds in
the sample were both cold. Fixing it would make font flakes *more* frequent, since Turbopack module
reuse is currently the only thing shielding five builds in six from Google. ⚠️ And note the trap:
every build report prints `Build cache: <1 MB`, which does **not** measure the build cache — the
real figure lands under *Input source code*, 2668 MB warm against 311 MB clean. Same shape as the
`Output files: 873 MB` trap in §1.

The durable fix, if the flake ever becomes routine, is `next/font/local` for **all eleven** Google
families in `app/layout.tsx` — not just Nunito, and not by reusing `lib/og/load-nunito.ts`, which
carries two weights as TTF where the layout needs six as woff2. 🔴 Whoever does it must **not** put
the files in `public/fonts/`: that glob is what [ADR-1010](DECISIONS.md) spent 612 MB removing.

### 10. The build cache is `node_modules` **plus** `.next/cache`, and only one half of it grows. 🔒 `check:cache-budget`

**Read the builder, not the guess.** `@vercel/next`'s `prepareCache` is thirty lines and it is the
whole contract — the cache is exactly `node_modules/**`, `<distDir>/cache/**`, `.yarn/cache/**`.
Everything below follows from that, and §9's wrong verdict followed from not having read it.

| Term | Measured 2026-08-17 | Behaviour | Worth |
|---|---|---|---|
| `node_modules` | **948 MB** restored / **1073 MB** fresh | Flat — identical on every warm build | warm install **1s** vs **~15s** cold for 804 packages |
| `.next/cache` | ~92 MiB clean → **618 MiB** at invalidation | **All** of the growth | ~13s of compile (§9) |

**The proof needs no unit convention.** node_modules is reported as 948 MB on *every* warm build, so
100% of the 1.14 GB → 1.53 GB movement is `.next/cache`. The observed run: 1.14 clean, then 1.19,
1.21, 1.23, 1.24, 1.25 … 1.53 → `Invalidating cache`.

- **The cheap half evicts the valuable half, and the build pays both.** Vercel discards the cache
  **whole**, so a compiler cache worth 13s periodically costs an install worth 15s — plus 804
  package downloads' worth of network flake, on a repo that has already lost a deploy to a
  third-party fetch (§9).
- **The trim runs, and the floor fails.** `scripts/check-cache-budget.mjs` drops the **compiler
  caches, by name** (`turbopack`, `rspack`, `webpack`, `swc`) when the estimate would exceed the
  ceiling, so Vercel stores a cache it accepts. Separately, `node_modules` over **1.25 GiB** fails
  the build: a trim can absorb the compiler cache growing, nothing can absorb the install growing.
  Fail-safe plus the gate that notices it fired (rule 6), in one file.
- **Before it trims, it holds (HYG-140, [ADR-1656](DECISIONS.md)).** The Turbopack cache is a
  log-structured database: every warm build adds tables and index files and the engine compacts only
  when it chooses, so on 2026-09-29 a cold 1293 MiB grew past the trim point within a few builds and
  the trim fired three times in 22 production builds, each followed by a cold compile. Its files
  cannot be pruned by age (each table is referenced by an index) and `next internal post-build`
  reclaimed nothing. So `prebuild` (`scripts/snapshot-turbopack-cache.mjs`) hard-links the cache the
  build RESTORED, and when the new one is over the trim point the gate puts the restored one back:
  the upload stays under, the next build compiles warm. After `HOLD_LIMIT` holds in a row, on a
  compiler upgrade, or when the restored cache is itself over, the trim runs as before and prints
  why. The log line is `HELD the compiler cache … Held N of 6`.
- **🔴 The trim may never touch `.next/cache/fetch-cache`, and this is why.** It used to drop
  subdirectories **biggest-first**, so that growth in a directory nobody had thought of would still
  be caught. `.next/cache` also holds the **incremental fetch cache**, and page-data collection
  prerenders hundreds of Supabase-reading routes: warm those reads are local, cold every one goes to
  the network three workers deep. The one trim that ever ran emptied the cache and **the next two
  builds both died** — ~2.4 min to compile, then hung in *Collecting page data*,
  `BUILD_EXCEEDED_MAXIMUM_TIME` at 46 minutes — while a control branch with a healthy cache finished
  in **59 seconds** ([ADR-1081](DECISIONS.md)). The trim now iterates a named list and can reach
  nothing else; an unrecognised directory is **printed and kept**, because naming growth is a thing a
  build can do and deleting it is not ([ADR-1086](DECISIONS.md)).
- **The threshold is in Vercel's units, and it says so.** Vercel weighs the **packed** archive; this
  script can only see raw bytes, and the two ran **~2:1 apart** while a comment claimed ~3%. The
  conversion is one named constant, `PACKED_PER_RAW = 0.55` (`scripts/check-cache-budget.mjs`,
  `PACKED_PER_RAW_MEASURED = '2026-09-29'`). ✅ **It is settled, not provisional** — this paragraph
  used to say `0.50` and call it provisional because the raw and packed readings came from
  different builds. ADR-1113 closed exactly that caveat on 2026-08-24 (`HYG-015`) with five
  PAIRED readings, each printing an estimate beside its own build's `Uploading build cache` line:
  the implied ratio came out 0.524–0.526 against the then-constant of 0.53, i.e. accurate to 1% and
  rounded toward firing the trim early. 🔴 **Re-derived 2026-09-29 (HYG-136, ADR-1619):** a
  production build estimated 1.38 GB at 0.53 and uploaded 1.42 GB, implying 0.5454. Rounded UP to
  0.55, the same rule as 0.5254 → 0.53. The real archive had already passed the 1.40 GB trim point
  while the estimate said it had not. 🔴 **Do not "correct" this back toward 0.264.** That is the
  node_modules-only mix; near the threshold the cache is compiler-heavy by definition. A probe
  holds it in a two-sided 0.52–0.56 band. The compiler cache's growth is `HYG-140`, not a budget
  raise.

### 11. The bytes a member's phone parses are an artifact too. 🔒 `check:shell-weight`

Rules 1 and 10 weigh what the **deploy** writes. Nothing weighed what the **browser** downloads, and
that gap had already been paid for: dc47b89 found the entire operator admin console statically
reachable from `app/(main)/layout.tsx`, so every member shipped **2.78 MB** of eager JS against
**1.30 MB** outside the shell, to render an admin rail `admin-bar.tsx` returns `null` from. FCP p75
was 4,623 ms against 3,274 ms while TTFB p75 was 155 ms — **the server was fast the whole time**.
That commit fixed it and said so plainly: *there is no guard for this*.

`check:shell-weight` ([ADR-1066](DECISIONS.md#adr-1066)) is that guard, and it is built to work the
same way its two siblings do — on the real build — because `dynamic()` and a static import are one
keyword apart in review and 1.6 MB apart in the artifact.

> ✅ **BOTH ARE NOW IN `postbuild`, BLOCKING (2026-08-19).** This block used to open "🔴 IT IS NOT IN
> `postbuild` YET" and it stayed there after the fact was no longer true, contradicting this file's own
> merge checklist eleven lines below, which already required all four gates to print ✅ (five since
> 2026-09-05, when `check:build-fanout` joined, ADR-1211). That is the
> dangerous direction for this particular doc: a standing red warning that a **blocking** gate is
> unwired is what talks someone into "fixing" a red build by deleting a gate.
>
> The history is worth keeping, because it is the rule this file exists to teach. Both shipped as
> `pnpm check:` scripts only, because neither had been run against a real COMPLETED production build —
> the attempt on 2026-08-17 died collecting page data for `/discover/cities/[citySlug]`, which needs
> Supabase credentials the agent container deliberately does not hold. A build-blocking gate that has
> never seen a real artifact is this document's own incident with the roles reversed: the 2026-08-11
> outage was gates that passed while the artifact was broken; this would be a gate that fails while
> the artifact is fine, and it kills deploys just as dead. So each went to `--warn-only` first, printed
> green on real production artifacts, and was promoted in the same change as the build that proved it
> (LIVE-029 / LIVE-035 / LIVE-048; ADR-1064, ADR-1066, ADR-1086). ⚠️ **`postbuild` today runs SEVEN**
> — `package.json`'s `postbuild` script is the authority, quote it rather than restating it:
> `check-build-budget && check-og-trace && check-cache-budget && check-shell-weight &&
> check-build-fanout && check-notfound-routes && check-editor-bundle-bytes` (after
> `check-build-memory`, which reads the build's peak memory, not the artifact). This sentence said
> "all four" until 2026-09-05, "FIVE" until 2026-09-08 and "SIX" until 2026-11-16, when
> `check:editor-bundle-bytes` was promoted from advisory (rule 13, PROG-E0C);
> `check:build-fanout` joined on 2026-09-05 (ADR-1211) and `check:notfound-routes` on 2026-09-08
> ([ADR-1267](DECISIONS.md), LIVE-208 — the only one of the six that reads the ROUTE TABLE rather
> than the output size, and the only one whose defect was a page the compiler moved). And
> `scripts/check-cache-budget-warn-only.test.ts` + `check-shell-weight-warn-only.test.ts` fail a
> re-added `--warn-only` as a silent demotion. It reads
`entryJSFiles['[project]/app/(main)/layout']` from the client-reference manifests, which **is** the
shell's eager first-load JS, and holds it to a budget (**1,030 KB measured 2026-10-26**, ceiling 1,100
KB). It then does the thing a byte count cannot: it looks for **fingerprints** — literals that exist
in exactly one lazily-mounted admin module — and names any module whose body reappears in those
chunks. That is not a new trick; it is how dc47b89 proved the bug was real, by finding
`"This nexus is archived"` inside a chunk every member downloads.

- **The budget is the loose arm, on purpose.** A paired A/B on one tree measured 1,023 KB raw /
  299 KB gzip before ADR-1066 and 957 / 280 after. **66 KB fits inside any ceiling worth setting** —
  a byte budget alone would have watched six admin bodies enter the shell and said nothing. The
  fingerprints named all six. Rule 2 still applies to the budget; the fingerprints are what make the
  gate specific.

- **The fingerprints fail both ways.** A needle missing from its source file, missing from every
  built chunk, or a positive control missing from the shell's chunks **fails the guard**. "Absent
  from the shell" proves nothing if the string was never findable — rule 6's lesson, applied to the
  gate itself.
- **It has a PR-time half.** `scripts/check-shell-weight.test.ts` asserts the source property and the
  fingerprints' integrity in `test`, because rule 5 means the artifact arm's first chance to fire is
  *after* the merge.
- **It weighs the front door too (Arm D, LIVE-499, [ADR-1540](DECISIONS.md)).** `/` renders
  outside every layout group and `app/(marketing)` has its own layout, so until 2026-09-28 a
  visitor's first load was measured by nothing: Arms A and B only ever saw the member shell. Arm D
  reads the same manifests for `[project]/app/page` and `[project]/app/(marketing)/layout` and
  holds each to its own ceiling (450 KB and 700 KB, set 2.4x and 1.7x above the readings of 188 KB
  and 405 KB; the numbers live in `FRONT_DOOR_ENTRIES`, quote them from there). Arm C walks
  `app/page.tsx` and `/pricing` as well, so a named heavy library reaching the front door fails at
  PR time, by name.
- **What it does NOT cover:** it weighs the shell **layout** entry and the two front-door entries,
  not each route's own eager JS. A single member page shipping 2 MB of its own is invisible to it,
  and so is a single marketing page beyond what its layout already carries.

---

## The build that does not run (HYG-162, ADR-1706)

`vercel.json` carries `ignoreCommand: node scripts/vercel-ignore-build.mjs`. A push whose every changed file since the branch's last successful deployment is documentation (`docs/**`, any `*.md`, `.claude/**`, `scripts/planning-docs.txt`, `LICENSE`) does not build, on previews or on `main`; the artifact would be byte-identical. Any other file, or any doubt about the diff, builds. September's Build CPU Minutes ($265) and Observability Events ($234) both tracked the build count, and the Sentry upload alone wrote about 10,000 billed log lines per build; see [ADR-1706](DECISIONS.md). If a docs-only PR seems not to deploy, that is this rule working. If a code change ever sits under a path the list calls documentation, add the path to the test in `scripts/vercel-ignore-build.test.ts` and move it out of the list, never the other way round.

The same step also skips a **preview** (never production) that has been overtaken while it queued: the branch head on GitHub is a newer commit or the branch is gone, or every open pull request on the branch is a draft (HYG-166), or the branch has no open pull request at all (HYG-167). On-demand concurrent builds are off for cost, so without this a production deploy from `main` waited behind every queued draft. Marking a draft ready, or opening the PR, does not build it; push once (bringing `main` in counts) so the PR has a real preview before it merges. GitHub unreadable means build. One exception: the long-lived `staging` branch (staging.frequencylocal.com, on the staging database) never has a pull request, so its current head always builds; a superseded push to it still skips (HYG-257).

## The checklist, before merging anything structural

1. `pnpm build` locally, then read the `postbuild` output. **Every** gate must be ✅ —
   `check:build-budget` (rule 1), `check:og-trace` (rule 6), `check:shell-weight` (rule 11),
   `check:cache-budget` (rule 10), `check:build-fanout` (ADR-1211), `check:notfound-routes`
   (ADR-1267), `check:editor-bundle-bytes` (rule 13). That is **seven**; if you count fewer, your
   copy of this list is stale — check `package.json`'s `postbuild`. A ⚠️ trim line from
   `check:cache-budget` is not a failure, but it is telling you the cache is at its ceiling; a
   ⚠️ `HELD` line is the same gate keeping the restored compiler cache instead (ADR-1656).
2. `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test` (which now carries six of the contract
   guards directly — ADR-1011) · every guard in `ci.yml`'s `guards=( )` array (the workflow prints
   `${#guards[@]}` rather than a hardcoded count, because the hardcoded one drifted twice).
3. Migrations: is every file in `supabase/migrations/` actually applied, and does the applied ledger
   contain nothing the repo lacks? A revert can leave the DB **ahead of** the code.
4. After merge: **watch the production deployment reach READY.** A merge is a deploy.
5. If it fails: revert first, diagnose after. Restoring the last known-good tree is not giving up, it is buying the time to find the cause with production up. That part of 2026-08-11 was done right. The order of operations under pressure is [`RUNBOOKS.md`](RUNBOOKS.md) section 6.

---

## 12. Production agents fan out from the one list. 🔒 `pnpm packets` (ADR-1412)

This is the operator recipe for Cursor cloud agents. Status still lives only in
[`BUILD-BACKLOG.json`](BUILD-BACKLOG.json). Do not open a plan file.

You do **not** click Merge. WORKFLOW.md rule 4: the agent arms squash auto-merge on green.
`gh pr merge --auto --squash` is the arm; required checks are the reviewer. A red PR stays
open (#2699 is the current example: `test` failed, auto-merge correctly blocked).

**In-repo half (already in this tree):**

1. `pnpm packets` prints the next agent-workable row per *derived* lane (money, events, scan, hygiene, …).
2. `pnpm packets --prompt` prints the prompt every run must follow, including the auto-merge arm.
3. `pnpm packets --json` is what an automation should parse.
4. `.github/workflows/arm-auto-merge.yml` arms auto-merge on ready `cursor/*` PRs so a run that
   forgets the `gh` call still ships.
5. After a schema PR merges: `execute_sql` for the DDL, then insert
   `supabase_migrations.schema_migrations` at the **file's** version ([DATABASE.md](DATABASE.md)).
   Then `pnpm check:migrations --require-ledger` when credentials exist.

**Cursor Dashboard (the remaining human click; MCP cannot create this):** `cursor-cloud-get-automation` is lookup-only. This click *spawns the next agent*. It does not merge.

1. Open [cursor.com](https://cursor.com) → **Dashboard** → **Automations** (or Cloud Agents → Automations).
2. **New automation**.
3. **Name:** `Frequency backlog packets`.
4. **Repository:** `hellofrequencylab/frequency-web`.
5. **Trigger:** schedule (hourly is enough) *or* when `main` receives a push. Do not fire on every PR.
6. **Environment:** the Frequency cloud environment already used by agents (same `environment.json`).
7. **Prompt:** paste the output of `pnpm packets --prompt`. Optionally prefix `You are assigned lane money.` (or `events`, `scan`, `hygiene`) so two automations do not grab the same packet.
8. **Tools:** GitHub (read + ManagePullRequest), Supabase MCP (execute_sql only; never apply_migration), Cursor subscriptions for PR/CI.
9. **Save** and **Enable**. Copy the automation UUID from the URL if you later want `get-automation`.

**Honest limits.** Required GitHub checks still gate merge. Auto-merge on green is WORKFLOW.md default; a red PR must not merge. Vercel `postbuild` is the artifact gate and is invisible to GitHub `test`. Stay off `cursor/cloud-agent-workspace-8978`. This environment has no Resend key. LIVE-234 is an owner walk with a real card.

**Fan-out that is safe today** (re-run `pnpm packets`; these ids move): **money** LIVE-410 closed (memberships on the free floor, ADR-1415) · **events** LIVE-376 closed (sole-Space default, ADR-1413) · **scan** SCAN-636 (ISR event canonical; then SCAN-637…641 and LIVE-412, `meta.slate.metaScanCleanup`) · **hygiene** HYG-101 closed (parseInput ratchet, ADR-1420). Do not start a fifth agent on Journey sales or on `app-shell.tsx` while the scan lane still owns LIVE-412.

---

## 13. The editor's multiplayer runtime stays on the editor's routes. 🔒 `check:editor-bundle-bytes`

The collaboration runtime (`yjs`, `y-prosemirror`) is for the page editor. A visitor, and a member on any page that is not an editor, must never download it. `scripts/check-editor-crdt-importers.mjs` holds the source half at PR time (who may import it). It cannot see what the compiler did with those imports, so `scripts/check-editor-bundle-bytes.mjs` reads the artifact in `postbuild`: every client chunk under `.next/static` that carries the runtime, and every route whose client-reference manifest names one of those chunks. A route outside `EDITOR_ROUTES` that names one fails the build, by route and chunk.

It took the same road as rules 10 and 11. It shipped advisory (PROG-E0B, `|| true`, exit 0 on every arm) because it had never read a real artifact. The production build of `main` then printed it green (633 routes read, `/(main)/pages/canvas/page` at 116.6 KB, nothing else named), and it was promoted in PROG-E0C on 2026-11-16. The pin at the bottom of `scripts/check-editor-bundle-bytes.test.ts` inverted in that change: a re-added `|| true` or `--warn-only` now fails a test as a silent demotion.

| Exit | Meaning | What it is |
|---|---|---|
| 0 | Clean | No route outside the editor names a chunk that carries the runtime. |
| 1 | Leak | A finding about the artifact. Fix the import fan-out (rule 2). |
| 79 | Could not look | The gate could not read the artifact. Not a finding, and not a pass. |

- **Could-not-look fails the build, like its siblings.** `check:build-budget`, `check:og-trace`, `check:build-fanout` and `check:notfound-routes` all exit non-zero on a missing `.next`, and `check:shell-weight` fails on an empty measured set. This gate does the same for: no `.next`, no route manifests, the runtime in no chunk at all, no manifest matching `EDITOR_ROUTES`, chunk names that resolve to no file under `.next/static` (the manifest shape changed), more manifests unreadable than read, and its own crash. Rule 6 applied to the gate: a reader that goes blind must not print green.
- **Two conditions warn and do not fail,** because a healthy build can produce them: one manifest that will not load (counted and printed; the siblings skip one unreadable trace the same way), and an editor route that names no carrier (the canvas moved behind a client-side `import()`, which is allowed). Each prints a `⚠️` line under a green gate line. Read them.
- **The PR-time half** is `scripts/check-editor-bundle-bytes.test.ts`: every exit above on a fixture tree, each fingerprint proven to be a literal in the installed package (so an upgrade that drops one fails a test instead of blinding the gate), and the editor route proven to be a real file (so a rename fails a test before it fails a build). A Vercel preview also runs `postbuild`, so a leak shows red on the PR before it can reach `main`.
- **When it fires with exit 1,** move the import behind the editor or behind a dynamic import. Never widen `EDITOR_ROUTES` to hide a route, never re-add `|| true`. Steps: [`RUNBOOKS.md`](RUNBOOKS.md), "Editor bytes in the bundle".
- **What it does not cover:** a lazy chunk reached by `import()` from a public client module is named by no manifest, so it is counted as lazy and not as a leak. The source guard covers that entry point.
