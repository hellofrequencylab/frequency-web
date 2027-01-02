#!/usr/bin/env node
// SEO / sitemap coherence guard — keeps app/sitemap.ts and the real route tree in sync.
//
// The sitemap is our advertised map of the public site. Two silent failure modes rot it:
//
//   1. SEO GAP — a forward-facing marketing page ships but never gets a sitemap entry, so
//      it stays out of the index and out of AI-crawl (CONTENT-VOICE §8). Invisible pages.
//   2. DEAD ENTRY — a hand-written sitemap route points at a path that no longer has a
//      backing page, so the sitemap advertises a 404 (Search Console: "Submitted URL not
//      found"). This is the class of bug that just cost /events its canonical.
//
// This is a COARSE, filesystem-only static check (no build, no DB). It reasons ONLY about
// the STATIC, hand-written surface — the part a human maintains by hand and therefore
// forgets. It deliberately ignores the dynamic/registry-driven sections of the sitemap
// (COMPARISONS / personaSlugs / the pillar array / help content / discover DB reads):
// those are generated from a source of truth, so they cannot silently drift.
//
// It runs THREE scans:
//   A. COVERAGE — every STATIC (non-[param]) app/(marketing)/<slug>/page.tsx (+ the
//      homepage app/page.tsx) must be advertised: its route appears in sitemap.ts as a
//      literal `${SITE_URL}/…` entry, OR it is in INTENTIONALLY_EXCLUDED below with a
//      one-line reason (redirect stubs, noindex checkout/confirm, operator-only funnels).
//   B. RESOLUTION — every literal `${SITE_URL}/<path>` static entry in sitemap.ts must
//      resolve to a real page.tsx / route.ts under app/ (resolving through route groups
//      like (marketing)/(main)/(help)). No backing file → the entry is dead.
//   C. DECLARATION — every static page OUTSIDE (marketing) that a crawler can actually
//      reach must SAY what it wants: advertised in the sitemap, or carrying its own
//      `robots: { index: false }`. Silence is the bug (see below).
//
// ---------------------------------------------------------------------------------------
// SCAN C — added 2026-08-05 (Phase 9, docs/DAWN-CONVERSION.md §4).
// ---------------------------------------------------------------------------------------
// A and B both look only at app/(marketing), which quietly assumes every indexable page
// lives there. It does not. /market, /housing and /classifieds are real, crawlable routes
// under app/(main) — deliberately left OUT of the robots.ts DISALLOW list so crawlers walk
// through them to the indexable /<vertical>/<id> detail pages — and this gate had never
// looked at one of them. Whether they were indexed, noindexed, or silent was not something
// it could report either way.
//
// The rule Scan C applies is INTENT, not indexing: a crawlable page must declare itself.
// Being advertised is a declaration; `robots: { index: false }` is a declaration; saying
// nothing leaves the decision to the crawler, and that is the failure mode.
//
// "Correctly private" pages are skipped rather than nagged, and the skip is derived from
// the code that actually makes them private rather than from a hand-kept list here:
//   * app/robots.ts `DISALLOW` — the crawler is told not to fetch them at all.
//   * proxy.ts `PROTECTED_PATHS` — an anonymous request is redirected to /sign-in.
//   * an in-page auth guard (requireAdmin / requireLeadFloor / …) or a redirect stub —
//     the surfaces whose wall is the page's own first statement. Reading the VIEWER is not
//     a wall: see the PAGE_GUARD note on why getMyProfileId is deliberately not a signal.
// Both lists are PARSED, so when a path is added to either, this gate follows on its own.
// A page's own layout chain is read too: app/(main)/pages/layout.tsx noindexes its whole
// subtree, and a per-page-only reader would have called those pages undeclared.
//
// LOW-FALSE-POSITIVE by construction. It hard-fails ONLY on (a) a static marketing page
// neither advertised nor allowlisted, (b) a literal static sitemap route with no backing
// file, or (c) a crawler-reachable page that declares nothing (or contradicts itself by
// being noindex AND advertised). Anything it cannot resolve with confidence is a WARNING,
// never a failure, so it will not break CI on a legitimate page. The allowlist is curated
// by actually reading each excluded page (redirect / noindex), never to silence the check.
//
// Usage: `node scripts/check-seo.mjs` (or `pnpm check:seo`). Exits non-zero on a real gap.

import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, relative, sep, dirname } from 'node:path'
import { invokedDirectly } from './lib/invoked-directly.mjs'

const APP_DIR = 'app'
const MARKETING_DIR = join(APP_DIR, '(marketing)')
const SITEMAP_FILE = join(APP_DIR, 'sitemap.ts')
const ROBOTS_FILE = join(APP_DIR, 'robots.ts')
const PROXY_FILE = 'proxy.ts'
const SITE_FILE = join('lib', 'site.ts')

const readFile = (p) => { try { return readFileSync(p, 'utf8') } catch { return null } }

/** The brand string the root `title.template` appends, read from its one source rather than
 *  hardcoded — rename the site and this gate follows instead of going quietly blind. */
export function siteName(src) {
  return /export const SITE_NAME\s*=\s*["'`]([^"'`]+)["'`]/.exec(src ?? '')?.[1] ?? null
}

// Static forward-facing pages that are DELIBERATELY not advertised in the sitemap. Each
// entry carries the real, verified reason (grep the page: redirect / noindex). Do NOT add
// a page here just to silence the check — a genuinely public page belongs in sitemap.ts.
// Audited 2026-07-02 against the pages themselves; re-audited 2026-09-04 (HYG-043, ADR-1199).
//
// The 15 retired SEO guides that used to sit here are GONE from this map, because the route files
// they excused are gone too. They are now `permanent: true` rules in next.config.ts — the same 308,
// issued at the edge before the filesystem router instead of by a page that existed only to leave.
// This guard warns on an entry with no backing page ("stale exclusion, remove it"), so keeping them
// would have traded one stale record for another: an allowlist excusing files that no longer exist.
//
// A route that redirects from next.config never reaches this scanner at all, which is the point —
// there is no page to hold metadata, so there is nothing to exclude.
const INTENTIONALLY_EXCLUDED = new Map([
  ['/tools/library', 'LIVE-5141: signed-in QR library, noindex and nofollow. Guests redirect to sign-in. The public generator stays at /tools/qr.'],
  ['/start/host', 'robots noindex (LIVE-2233): the host invite landing FlowWeb links to one to one, like /start/<flow>'],
  ['/subscribe/confirm', 'robots noindex — double-opt-in confirmation landing (transactional)'],
  // LINK-ONLY partner pages (owner 2026-11-17, like /how): shared by link, never in search (lib/seo/link-only.ts).
  ['/build/facilities', 'robots noindex: link-only third-spaces vision for partners, listed on the /build index (lib/seo/link-only.ts)'],
  ['/build/lab', 'robots noindex: link-only Lab plan for partners, listed on the /build index (lib/seo/link-only.ts)'],
  ['/build/system-map', 'Role-gated library page with LINK_ONLY_ROBOTS and buildGate, listed only in /build for approved viewers'],
  ['/build/apps', 'Private app library under buildGate with LINK_ONLY_ROBOTS. Only approved Build viewers can open it.'],
  ['/build/app-catalog', 'Private pricing preview under buildGate with LINK_ONLY_ROBOTS. Only approved Build viewers can open it.'],
  ['/build/apps/spaces-audit', 'Internal audit table inside the private app library. Its page.tsx sets LINK_ONLY_ROBOTS (noindex, nofollow) and returns buildGate before rendering, the same wall as /build/apps.'],
  ['/subscribe', 'robots noindex (SCAN-1017): the newsletter form is reached from the footer, not from search; the index keeps the 24 pages that earn a visit'],
  ['/fifth-seat', 'robots noindex, nofollow (LIVE-4600): the Fifth Seat reservation page is opened from a personal link, never from search, a menu or the sitemap; closed, it answers not found'],
  // PARKED, not live: next.config.ts answers /stories with a temporary 302 to /the-community before the
  // filesystem router runs (owner ruling 2026-10-14, ADR-1747), so no visitor or crawler reaches this
  // page until three real stories exist. The file is kept so it can come back by deleting that rule.
  ['/stories', 'hidden behind a temporary 302 until three real stories exist (ADR-1747); page kept to return'],
  // MERGED (SCAN-1017): each page.tsx is a permanentRedirect stub kept only because two launch probes
  // (LIVE-912, LIVE-913) read the file by path, and a next.config rule would shadow a live route.
  ['/what-is-frequency', 'permanentRedirect stub to /about (SCAN-1017); file kept for the LIVE-912 probe'],
  ['/tools-for-community-builders', 'permanentRedirect stub to /how-to-build-community (SCAN-1017); file kept for the LIVE-912 probe'],
])

// ── Route helpers ─────────────────────────────────────────────────────────────

/**
 * An INTERCEPTING route folder: `(.)seg`, `(..)seg`, `(..)(..)seg`, `(...)seg`
 * (node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/intercepting-routes.md).
 *
 * These are skipped entirely, and that is a CORRECTION rather than an exemption. An intercepting
 * route is only ever rendered during a client-side navigation — the doc's whole premise is that
 * "when navigating … by clicking a shareable URL or by refreshing the page, the entire page should
 * render instead … No route interception should occur". So no crawler, and no fresh request of any
 * kind, can ever receive one. The URL it decorates is still fully governed here, by the real page
 * that serves it: `app/(main)/@wizard/(.)circles/new/page.tsx` is skipped, `/circles/new` is not.
 *
 * Before this, the walk mapped that file to the literal string `/@wizard/(.)circles/new` and
 * reported it as an undeclared public route. That path is not a URL, cannot be requested, and
 * could not be fixed by adding it to the sitemap — the finding was an artefact of the mapper, not
 * a gap in the site.
 */
const INTERCEPTING_DIR = /^(?:\(\.{1,3}\))+/

/** Recursively collect files named `page.tsx`/`route.ts` (and .js/.jsx/.ts variants) under a dir. */
function collectRouteFiles(dir, kinds) {
  const out = []
  if (!existsSync(dir)) return out
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue
    if (entry.isDirectory() && INTERCEPTING_DIR.test(entry.name)) continue
    const p = join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...collectRouteFiles(p, kinds))
    } else {
      const base = entry.name.replace(/\.(tsx?|jsx?)$/, '')
      const ext = entry.name.match(/\.(tsx?|jsx?)$/)
      if (ext && kinds.includes(base)) out.push(p)
    }
  }
  return out
}

/**
 * Map an app-router file to its URL route, dropping route-group segments like `(marketing)`
 * and `(main)` AND parallel-route slots like `@wizard`. Next is explicit that "slots are NOT route
 * segments and do not affect the URL structure … for `/@analytics/views`, the URL will be `/views`"
 * (node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/parallel-routes.md,
 * §Slots), so a slot segment left in would invent a path nothing can request.
 *
 * Dynamic segments (`[slug]`, `[...all]`, `[[...opt]]`) are left intact so the caller can tell
 * static from dynamic. Returns e.g. '/', '/pricing', '/events/[slug]'.
 */
function routeForFile(file) {
  const rel = relative(APP_DIR, file)
  const parts = rel.split(sep)
  parts.pop() // drop the page.tsx / route.ts filename
  const segs = parts.filter((s) => !(s.startsWith('(') && s.endsWith(')')) && !s.startsWith('@'))
  if (segs.length === 0) return '/'
  return '/' + segs.join('/')
}

const isDynamic = (route) => route.includes('[')

/** Normalize a URL path: strip a trailing slash, but keep the root as '/'. */
function normalize(route) {
  if (route === '/') return '/'
  return route.replace(/\/+$/, '')
}

/** Does a concrete static path `r` match a dynamic route pattern (for the WARNING path only)? */
function matchesDynamicPattern(r, patterns) {
  const rSegs = r === '/' ? [] : r.slice(1).split('/')
  for (const pat of patterns) {
    const pSegs = pat === '/' ? [] : pat.slice(1).split('/')
    let ok = true
    let i = 0
    for (; i < pSegs.length; i++) {
      const ps = pSegs[i]
      if (ps.startsWith('[...') || ps.startsWith('[[...')) {
        ok = true // catch-all soaks up the rest
        i = rSegs.length
        break
      }
      if (i >= rSegs.length) { ok = false; break }
      if (ps.startsWith('[')) continue // single dynamic segment matches anything
      if (ps !== rSegs[i]) { ok = false; break }
    }
    if (ok && i === rSegs.length) return pat
  }
  return null
}

// ── Extract the literal static routes advertised in sitemap.ts ──────────────────
// Only pure `${SITE_URL}/<literal>` template strings — the hand-written entries. Any entry
// with further interpolation (`${SITE_URL}${personaPath(...)}`, `${SITE_URL}/help/${a.slug}`,
// `${SITE_URL}/spaces/${s.slug}`, …) is registry/DB-driven and is EXCLUDED by construction:
// the `[^`$]*` class stops at the first `$`, so an interpolated path never reaches the
// closing backtick and never matches.
function sitemapLiteralRoutes(source = readFileSync(SITEMAP_FILE, 'utf8')) {
  // Sitemap comments often document intentionally removed routes. Parse only executable
  // source so a commented-out URL cannot become a phantom advertised route.
  const src = stripComments(source)
  const re = /`\$\{SITE_URL\}(\/[^`$]*)`/g
  const routes = new Set()
  let m
  while ((m = re.exec(src)) !== null) {
    routes.add(normalize(m[1]))
  }
  return routes
}

// ── Scan C helpers: who is private, who declared themselves ────────────────────

/** Blank comment bodies so PROSE about noindex (or a path) is never read as a declaration.
 *  The same defect check:adoption's stripComments fixed: app/robots.ts's own comment quotes
 *  `"/spaces"` while arguing AGAINST a blanket /spaces rule, and a naive parser adopted it. */
export function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|\n)([ \t]*\/\/[^\n]*)/g, (_m, lead, body) => lead + body.replace(/[^\n]/g, ' '))
}

/** Read a `const <NAME> = [ '…', '…' ]` string array out of a source file. Throws rather than
 *  returning empty: a silent [] would turn every private surface into a reported gap (noise) or,
 *  worse, be read as "nothing is private". A gate that cannot find its input must say so. */
export function parsePathList(file, name) {
  const src = stripComments(readFileSync(file, 'utf8'))
  const m = src.match(new RegExp(`const\\s+${name}\\s*=\\s*\\[([\\s\\S]*?)\\n\\s*\\]`))
  if (!m) throw new Error(`check-seo: could not find \`const ${name} = [...]\` in ${file}. It is the source of truth for which routes are private; fix this parser rather than dropping the scan.`)
  return [...m[1].matchAll(/['"]([^'"]+)['"]/g)].map((x) => x[1])
}

/** Does route `r` fall under one of the private prefixes? A trailing `/` prefix (e.g. `/join/`)
 *  walls the SUBTREE ONLY — `/join` itself is not covered, exactly as robots.txt reads it — while a
 *  bare prefix walls the route and its subtree. Matching is per SEGMENT, so `/admin` never swallows
 *  `/administration`; that is narrower than proxy.ts's literal `startsWith`, and narrower is the
 *  safe direction here (it checks a page rather than excusing one). */
export function isPrivateRoute(r, prefixes) {
  return prefixes.some((p) => (p.endsWith('/') ? r.startsWith(p) : r === p || r.startsWith(`${p}/`)))
}

// The page's own wall: `require*` (lib/admin/guard — these throw or redirect by contract), and the
// `redirect(` / `permanentRedirect(` / `notFound()` that a redirect stub or a `if (!profileId)
// redirect('/sign-in')` gate ends an anonymous request with. A page carrying one of these does not
// render for a crawler, so it is correctly private and not a gap.
//
// `getMyProfileId()` is deliberately NOT on this list, and that omission is the whole point. It is
// how a page reads the VIEWER, not how it walls itself: /market calls it to personalise a page it
// serves to everyone. Treating it as a guard made this scan green over /market — the exact route it
// was written to watch — on the first fail-proof run. The signal has to be the stop, not the lookup.
const PAGE_GUARD =
  /\brequire(?:Admin|LeadFloor|Host|Auth|User|Member|Staff|Janitor)\s*\(|\bnotFound\s*\(\)|\bredirect\s*\(|\bpermanentRedirect\s*\(/

/** The `robots: { index: …, follow: … }` a page (or one of its layouts) declares, or null. */
export function robotsDirective(src) {
  const code = stripComments(src)
  // The shared link-only block (lib/seo/link-only.ts) is index: false, follow: false by construction,
  // and only counts when it is imported from that module.
  if (/robots\s*:\s*LINK_ONLY_ROBOTS\b/.test(code) && /from\s*['"]@\/lib\/seo\/link-only['"]/.test(code)) return { index: false, follow: false }
  const m = code.match(/robots\s*:\s*\{([^}]*)\}/)
  if (!m) return null
  const read = (k) => {
    const v = m[1].match(new RegExp(`${k}\\s*:\\s*(true|false)`))
    return v ? v[1] === 'true' : null
  }
  return { index: read('index'), follow: read('follow') }
}

/** Every layout.tsx from app/ down to the page's own directory, nearest last. A layout's metadata
 *  is inherited, so a subtree noindexed at the top (app/(main)/pages/layout.tsx) is declared.
 *  @param {string} file
 *  @param {(f: string) => boolean} [exists] repo-relative probe */
export function layoutChain(file, exists = existsSync) {
  const out = []
  let dir = dirname(file)
  while (dir && dir !== '.' && dir.startsWith(APP_DIR)) {
    for (const name of ['layout.tsx', 'layout.ts']) {
      const p = join(dir, name)
      if (exists(p)) out.push(p)
    }
    const next = dirname(dir)
    if (next === dir) break
    dir = next
  }
  return out.reverse()
}

// ── Scans ───────────────────────────────────────────────────────────────────

/**
 * Walk `src` and yield every `<key>: '<string literal>'` that is a property of a METADATA object
 * literal — skipping two things that look identical to a regex and are not the same at all:
 *
 *   1. `openGraph:` / `twitter:` subobjects. Those fields get no title template and are not
 *      truncated the way a SERP description is, so several pages here deliberately differ there.
 *   2. Any object that is a CALL ARGUMENT — `articleSchema({ title, description })`,
 *      `faqSchema([...])`, and friends. That is JSON-LD, not page metadata: nothing truncates a
 *      structured-data description at 160 characters, and flagging one is a false positive on
 *      correct code. `/the-quest` has exactly this shape, and the first version of Scan E failed
 *      it — caught before it shipped, but only because the fixture existed.
 *
 * Yields `{ key, value, line }`.
 *
 * `allowInterpolated` is why this takes an option instead of hardcoding one behaviour, and the
 * distinction is not cosmetic. A template literal containing `${` is:
 *   · UNMEASURABLE for LENGTH — the interpolated value is unknown at read time, so Scan E skips it
 *     rather than guess. (Default.)
 *   · fully MEASURABLE for a hardcoded BRAND SUFFIX — `` `${name} · Frequency` `` is the Spotlight
 *     bug verbatim: the name is computed, the suffix is not. Scan D must see it.
 * Folding both scans onto one walker without this flag silently disarmed Scan D, which is exactly
 * what its own unit test caught.
 */
export function metadataStrings(src, keys, { allowInterpolated = false } = {}) {
  const code = stripComments(src)
  const out = []
  /** One entry per open brace: was it a call argument, and is it a social subobject? */
  const stack = []
  const wanted = new Set(keys)
  for (let i = 0; i < code.length; i++) {
    const ch = code[i]
    if (ch === '{') {
      const before = code.slice(Math.max(0, i - 40), i)
      stack.push({
        social: /\b(?:openGraph|twitter)\s*:\s*$/.test(before),
        call: /\(\s*$/.test(before),
      })
      continue
    }
    if (ch === '}') { stack.pop(); continue }
    if (stack.some((f) => f.social || f.call)) continue
    const rest = code.slice(i)
    const key = [...wanted].find((k) => rest.startsWith(`${k}:`))
    if (!key) continue
    const m = new RegExp(`^${key}:\\s*(['"\`])((?:\\\\.|(?!\\1)[^\\\\])*)\\1`).exec(rest)
    if (!m) { i += key.length; continue }
    if (!allowInterpolated && m[1] === '`' && m[2].includes('${')) { i += m[0].length - 1; continue }
    out.push({ key, value: m[2], line: code.slice(0, i).split('\n').length })
    i += m[0].length - 1
  }
  return out
}

/**
 * SCAN D — DOUBLE-BRANDED TITLE.
 *
 * `app/layout.tsx` sets `title.template: '%s · Frequency'`, so Next.js appends the site name to
 * every page's own `title`. A page that ALSO writes it produces "Name · Frequency · Frequency" in
 * the tab, in the SERP, and in every share card that falls back to <title>. `/spotlight/[handle]`
 * shipped exactly that on every published Spotlight.
 *
 * The distinction that makes this checkable: the template applies ONLY to the top-level `title`.
 * `openGraph.title` and `twitter.title` get no template, so they SHOULD carry the brand, and most
 * of this repo's marketing pages correctly do. A flat grep cannot tell the two apart — it would
 * fail 14 files that are right. So walk brace depth and skip anything inside an `openGraph:` or
 * `twitter:` object.
 *
 * Returns the offending `title:` lines. Exported for the unit tests.
 */
export function doubleBrandedTitles(src, siteName) {
  return metadataStrings(src, ['title'], { allowInterpolated: true })
    .filter((t) => t.value.includes(`\u00b7 ${siteName}`) || t.value.includes(`- ${siteName}`))
    .map((t) => ({ line: t.line, title: t.value }))
}

/**
 * SCAN E — OVER-LENGTH META DESCRIPTION.
 *
 * Google renders roughly 155-160 characters of a description and truncates the rest mid-word, so
 * the part of the sentence that does the persuading is the part that disappears. Five marketing
 * pages were over on 2026-08-10, `/the-lab` by 45 characters — its whole third sentence
 * ("Nothing is bookable yet") never reached a searcher.
 *
 * Same brace-depth walk as Scan D, and for the same reason: `openGraph.description` and
 * `twitter.description` are NOT truncated the same way and are deliberately longer on several
 * pages here. Only the top-level `description` is measured.
 *
 * The cap is 160, not 155: 155 is where truncation STARTS to bite and 160 is where it is certain,
 * so a gate at 155 would fail copy that renders fine. Failing correct copy is how a gate earns an
 * allowlist (ADR-966).
 */
export const DESCRIPTION_MAX = 160

export function overLongDescriptions(src, max = DESCRIPTION_MAX) {
  return metadataStrings(src, ['description'])
    .filter((d) => d.value.length > max)
    .map((d) => ({ line: d.line, length: d.value.length, text: d.value }))
}

/** ── A ROUTE THAT CAN RESOLVE TO NOTHING IS NOT A BACKER (LIVE-208, ADR-1267) ─────────────────
 *
 * 🔴 Scan B's whole job is to fail a sitemap entry with no backing page. It finds the backer by
 * matching the entry against the DYNAMIC route patterns in the tree — so the moment the tree gains
 * a top-level catch-all, EVERY unbacked entry matches it and the dead-entry failure quietly
 * becomes a warning. `app/(main)/[...catchAll]/page.tsx` is exactly such a page.
 *
 * It is also, by construction, a page nothing can resolve to: it declares `dynamicParams = false`
 * beside a `generateStaticParams` that returns an EMPTY array, so Next answers 404 at routing time
 * and no URL ever renders it. That pair is the test — not "does it look like a not-found page",
 * which would be a heuristic, and not `dynamicParams = false` alone, which
 * `app/(marketing)/vs/[slug]` sets while backing five real URLs.
 */
export function resolvesToNothing(src) {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1')
  if (!/export\s+const\s+dynamicParams\s*=\s*false/.test(code)) return false
  if (!/export\s+(?:async\s+)?function\s+generateStaticParams\b/.test(code)) return false
  // Read the declaration's BODY by hand rather than with one regex: a return-type annotation
  // (`(): { catchAll: string[] }[]`) carries braces of its own, and a `[^{]*` lead-in silently
  // stops at the first of them and reports every such page as "resolves to something".
  const start = code.indexOf('generateStaticParams')
  const after = code.slice(start)
  const end = after.indexOf('\n}')
  if (end < 0) return false
  return /\{\s*return\s*\[\s*\]\s*;?\s*$/.test(after.slice(0, end))
}

const NOT_FOUND_METADATA_FILE = join('lib', 'seo', 'not-found-metadata.ts')

/**
 * Scan F's reader (LIVE-214, ADR-1276): what a `not-found.tsx` says about robots.
 *
 * A not-found page renders inside the root layout and inherits its `robots: { index: true,
 * follow: true }`, while Next injects its own `noindex` for every 404 — so an UNDECLARED not-found
 * file puts two contradicting directives in one head (measured on production, 2026-09-08). The
 * fix is one explicit declaration per file, and this reads which of three states a file is in:
 *
 *   'shared'    it exports the one shared `NOT_FOUND_METADATA` object (the supported way)
 *   'inline'    it declares `robots:` by hand — returned with the parsed directive, so the caller
 *               can still fail an inline `index: true`
 *   'missing'   it declares nothing, so the root default leaks in and the head says two things
 *
 * Comments are stripped first: a note ABOUT the directive is not the directive.
 */
export function notFoundRobots(src) {
  const code = stripComments(src)
  const shared =
    /import\s*\{\s*NOT_FOUND_METADATA\s*\}\s*from\s*['"]@\/lib\/seo\/not-found-metadata['"]/.test(code) &&
    /export\s+const\s+metadata\s*=\s*NOT_FOUND_METADATA\b/.test(code)
  if (shared) return { state: 'shared', directive: null }
  if (/robots\s*:\s*null\b/.test(code)) return { state: 'inline', directive: { index: false, follow: false, silent: true } }
  const directive = robotsDirective(src)
  if (directive) return { state: 'inline', directive }
  return { state: 'missing', directive: null }
}

/** The shared object itself must say `robots:` explicitly and never `index: true` — the same rule,
 *  read once, so a future edit to the one module cannot quietly re-open every boundary. */
export function sharedNotFoundMetadataIsExplicit(src) {
  const code = stripComments(src)
  if (!/export\s+const\s+NOT_FOUND_METADATA\b/.test(code)) return false
  if (/robots\s*:\s*null\b/.test(code)) return true
  const directive = robotsDirective(src)
  return directive != null && directive.index === false
}

function run() {
  const failures = []
  const warnings = []

  // Build the real route tree (static + dynamic) from page.tsx AND route.ts backers.
  const allFiles = collectRouteFiles(APP_DIR, ['page', 'route'])
  const staticRoutes = new Set()
  const dynamicPatterns = []
  const resolveNothing = []
  for (const f of allFiles) {
    const route = normalize(routeForFile(f))
    if (isDynamic(route)) {
      // A page nothing can resolve to cannot back a sitemap entry — and letting a top-level
      // catch-all into this set would downgrade every DEAD ENTRY failure to a warning.
      if (readFile(f) !== null && resolvesToNothing(readFile(f))) {
        resolveNothing.push(route)
        continue
      }
      dynamicPatterns.push(route)
    } else staticRoutes.add(route)
  }
  for (const r of resolveNothing) {
    warnings.push(
      `route ${r} is NOT counted as a dynamic backer: it declares dynamicParams = false beside an ` +
        `empty generateStaticParams, so no URL resolves to it (LIVE-208, ADR-1267).`,
    )
  }

  const advertised = sitemapLiteralRoutes()

  // Sanity-check the allowlist itself so it can't rot silently (warnings only).
  const marketingFiles = collectRouteFiles(MARKETING_DIR, ['page'])
  const marketingStaticRoutes = new Set(
    marketingFiles.map((f) => normalize(routeForFile(f))).filter((r) => !isDynamic(r)),
  )
  for (const [route, reason] of INTENTIONALLY_EXCLUDED) {
    if (advertised.has(route)) {
      warnings.push(`allowlist: ${route} is BOTH excluded and advertised in sitemap.ts — drop one. (${reason})`)
    }
    if (!marketingStaticRoutes.has(route) && !staticRoutes.has(route)) {
      warnings.push(`allowlist: ${route} has no backing page — stale exclusion, remove it. (${reason})`)
    }
  }

  // ── Scan A: COVERAGE — every static forward-facing page is advertised or excluded. ──
  // Forward-facing = every static page under app/(marketing) + the homepage app/page.tsx.
  const forwardFacing = [...marketingFiles]
  const homepage = join(APP_DIR, 'page.tsx')
  if (existsSync(homepage)) forwardFacing.push(homepage)

  const coverageChecked = []
  for (const file of forwardFacing) {
    const route = normalize(routeForFile(file))
    if (isDynamic(route)) continue // dynamic pages are registry/DB-driven, not this check
    coverageChecked.push(route)
    if (advertised.has(route)) continue
    if (INTENTIONALLY_EXCLUDED.has(route)) continue
    failures.push({
      kind: 'SEO GAP',
      detail: `forward-facing page ${relative('.', file)} → route ${route} is NOT in the sitemap and NOT allowlisted`,
    })
  }

  // ── Scan B: RESOLUTION — every literal sitemap route resolves to a real backer. ──
  const resolutionChecked = []
  for (const route of advertised) {
    resolutionChecked.push(route)
    if (staticRoutes.has(route)) continue
    const dyn = matchesDynamicPattern(route, dynamicPatterns)
    if (dyn) {
      warnings.push(`sitemap route ${route} has no static page but matches dynamic route ${dyn} — verify it renders (not failing).`)
      continue
    }
    failures.push({
      kind: 'DEAD ENTRY',
      detail: `sitemap.ts advertises ${route} but no page.tsx / route.ts resolves to it (advertised 404)`,
    })
  }

  // ── Scan C: DECLARATION — every crawler-reachable page outside (marketing) says what it wants. ──
  const privatePrefixes = [...new Set([...parsePathList(ROBOTS_FILE, 'DISALLOW'), ...parsePathList(PROXY_FILE, 'PROTECTED_PATHS')])]
  const declarationChecked = []
  const noindexed = []
  let skippedPrivate = 0
  for (const file of allFiles) {
    if (!/[/\\]page\.(tsx?|jsx?)$/.test(file)) continue
    if (file.startsWith(MARKETING_DIR + sep) || file.startsWith(MARKETING_DIR + '/')) continue // Scan A owns these
    const route = normalize(routeForFile(file))
    if (isDynamic(route) || route === '/') continue // dynamic pages are registry/DB-driven; '/' is Scan A

    const src = readFileSync(file, 'utf8')
    // A page's declaration can live on the page OR on any layout above it (metadata is inherited).
    const directive =
      robotsDirective(src) ?? layoutChain(file).map((l) => robotsDirective(readFileSync(l, 'utf8'))).filter(Boolean).pop() ?? null
    const noindex = directive?.index === false
    const isAdvertised = advertised.has(route)

    if (noindex && isAdvertised) {
      failures.push({
        kind: 'CONTRADICTION',
        detail: `${relative('.', file)} → ${route} declares robots.index=false but sitemap.ts advertises it — we are submitting a URL we tell crawlers not to index`,
      })
      continue
    }
    if (isAdvertised) { declarationChecked.push(route); continue }
    if (noindex) {
      declarationChecked.push(route)
      noindexed.push(`${route} (noindex, ${directive.follow === false ? 'nofollow' : 'follow'})`)
      continue
    }
    if (isPrivateRoute(route, privatePrefixes) || PAGE_GUARD.test(stripComments(src))) { skippedPrivate += 1; continue }

    failures.push({
      kind: 'UNDECLARED ROUTE',
      detail: `${relative('.', file)} → ${route} is crawler-reachable (not robots-disallowed, not proxy-protected, no auth guard) but is neither advertised in sitemap.ts nor noindexed — the crawler decides`,
    })
  }

  // ── Scan D: a page title that re-appends the site name the root template already adds. ──
  let titlesChecked = 0
  const brand = siteName(readFile(SITE_FILE))
  if (!brand) {
    failures.push({
      kind: 'SITE NAME UNREADABLE',
      detail: `could not read SITE_NAME from ${SITE_FILE} — Scan D (double-branded titles) cannot run, and a scan that silently checks nothing is worse than one that fails`,
    })
  }
  for (const file of brand ? allFiles.filter((f) => f.endsWith('page.tsx')) : []) {
    titlesChecked += 1
    for (const hit of doubleBrandedTitles(readFile(file) ?? '', brand)) {
      failures.push({
        kind: 'DOUBLE-BRANDED TITLE',
        detail: `${relative('.', file)}:${hit.line} → title "${hit.title}" already ends in the site name, and app/layout.tsx's title.template appends it again ("… · ${brand} · ${brand}"). Drop the suffix. (openGraph.title / twitter.title correctly keep it — they get no template.)`,
      })
    }
  }

  // ── Scan E: a description long enough that Google truncates the end of it. ──
  //
  // Scoped to pages a crawler can actually REACH and that are not noindexed, reusing the same
  // reachability inputs Scan C computes above. The reason is the gate's own argument: a long
  // description is a defect because a SERP truncates it -- and a page no SERP will ever show has
  // no such defect. `/channels` is in proxy.ts's protected prefixes and carries a 269-char
  // description that doubles as its on-page header copy; flagging that would be demanding a copy
  // rewrite to fix a symptom that cannot occur.
  for (const file of allFiles.filter((f) => f.endsWith('page.tsx'))) {
    const src = readFile(file) ?? ''
    const route = normalize(routeForFile(file))
    if (isDynamic(route)) continue
    if (isPrivateRoute(route, privatePrefixes) || PAGE_GUARD.test(stripComments(src))) continue
    const directive =
      robotsDirective(src) ?? layoutChain(file).map((l) => robotsDirective(readFileSync(l, 'utf8'))).filter(Boolean).pop() ?? null
    if (directive?.index === false) continue
    for (const hit of overLongDescriptions(src)) {
      failures.push({
        kind: 'LONG META DESCRIPTION',
        detail: `${relative('.', file)}:${hit.line} → description is ${hit.length} chars; Google truncates around ${DESCRIPTION_MAX}, so everything past that never reaches a searcher. Trim to a clean sentence boundary. ("${hit.text.slice(0, 70)}…")`,
      })
    }
  }

  // ── Scan F: every not-found boundary declares robots explicitly, so the head carries ONE directive. ──
  //
  // LIVE-214 (ADR-1276). Next resolves the `not-found` module's metadata LAST on the error path, so
  // the nearest not-found file is the one that can override the root's `index, follow`; a file that
  // declares nothing inherits it, beside the framework's own injected `noindex`. Every one must
  // declare, and the shared object they declare through must itself be explicit.
  const notFoundFiles = collectRouteFiles(APP_DIR, ['not-found'])
  const notFoundChecked = []
  const sharedSrc = readFile(NOT_FOUND_METADATA_FILE)
  if (sharedSrc === null || !sharedNotFoundMetadataIsExplicit(sharedSrc)) {
    failures.push({
      kind: 'NOT-FOUND ROBOTS',
      detail: `${NOT_FOUND_METADATA_FILE} must export NOT_FOUND_METADATA with an explicit robots (null, or index: false) — it is the one object every not-found boundary declares through`,
    })
  }
  for (const file of notFoundFiles) {
    notFoundChecked.push(relative('.', file))
    const { state, directive } = notFoundRobots(readFileSync(file, 'utf8'))
    if (state === 'shared') continue
    if (state === 'inline' && directive?.index === false) continue
    failures.push({
      kind: 'NOT-FOUND ROBOTS',
      detail:
        state === 'missing'
          ? `${relative('.', file)} declares no robots, so it inherits the root layout's index, follow beside Next's injected noindex — two directives in one head. Export NOT_FOUND_METADATA from lib/seo/not-found-metadata.ts as its metadata.`
          : `${relative('.', file)} declares robots.index=true on a not-found boundary — a 404 that asks to be indexed. Export NOT_FOUND_METADATA from lib/seo/not-found-metadata.ts instead.`,
    })
  }

  return { failures, warnings, coverageChecked, resolutionChecked, declarationChecked, noindexed, skippedPrivate, titlesChecked, notFoundChecked }
}

/** Scan D already fails when SITE_NAME is unreadable, and says why in its own words: "a scan that
 *  silently checks nothing is worse than one that fails." Scans A, B, C and E had no equivalent —
 *  they enumerate `page.tsx` files with no floor, so the summary line below would happily print
 *  "checked 0 page(s)" and exit 0. Measured 35 forward-facing + 60 declaration-checked pages on
 *  2026-08-10; the floors sit under those and far above zero. */
const MIN_COVERAGE_PAGES = 15
const MIN_DECLARATION_PAGES = 25
/** Scan F's floor: 20 not-found files on 2026-09-08. A walk that finds fewer than a handful is broken, not clean. */
const MIN_NOT_FOUND_FILES = 5

function main() {
  const { failures, warnings, coverageChecked, resolutionChecked, declarationChecked, noindexed, skippedPrivate, titlesChecked, notFoundChecked } = run()

  if (coverageChecked.length < MIN_COVERAGE_PAGES || declarationChecked.length < MIN_DECLARATION_PAGES || notFoundChecked.length < MIN_NOT_FOUND_FILES) {
    console.error(
      `✗ check:seo enumerated only ${coverageChecked.length} forward-facing and ` +
        `${declarationChecked.length} declaration-checked page(s) and ${notFoundChecked.length} not-found file(s), expected at least ` +
        `${MIN_COVERAGE_PAGES}, ${MIN_DECLARATION_PAGES} and ${MIN_NOT_FOUND_FILES}.\n  The route walk is broken, so its ` +
        'silence about coverage means nothing.',
    )
    process.exit(1)
  }

  console.log(
    `SEO/sitemap coherence — checked ${coverageChecked.length} forward-facing page(s) for coverage, ` +
      `${resolutionChecked.length} literal sitemap route(s) for resolution, and ${declarationChecked.length} ` +
      `crawler-reachable page(s) outside (marketing) for a declaration (${skippedPrivate} correctly-private page(s) skipped), ` +
      `${titlesChecked} page title(s) for double-branding, every meta description for length, and ${notFoundChecked.length} not-found file(s) for an explicit robots.`,
  )
  if (noindexed.length > 0) {
    console.log(`  ${noindexed.length} reachable page(s) consciously kept OUT of the index:`)
    for (const n of noindexed.sort()) console.log(`      ${n}`)
  }

  for (const w of warnings) console.warn(`  ⚠ ${w}`)

  if (failures.length > 0) {
    console.error('\n✗ SEO/sitemap coherence check failed:\n')
    for (const f of failures) console.error(`  • [${f.kind}] ${f.detail}`)
    console.error(
      '\nFix a SEO GAP by adding the route to app/sitemap.ts staticRoutes (or, if the page is a\n' +
        'redirect stub / noindex / auth-walled, add it to INTENTIONALLY_EXCLUDED in this script WITH\n' +
        'a verified reason). Fix a DEAD ENTRY by removing the stale route from app/sitemap.ts or\n' +
        'restoring its backing page. See docs/PAGE-FRAMEWORK.md + app/sitemap.ts / app/robots.ts.\n',
    )
    process.exit(1)
  }

  console.log(
    '✓ SEO/sitemap coherence — every static marketing page is advertised or consciously excluded,\n' +
      '  every literal sitemap route resolves to a real page, and every crawler-reachable page\n' +
      '  outside (marketing) declares its intent (advertised, or noindex), and no page title\n' +
      '  re-appends the site name the root title.template already adds, and no description runs\n' +
      `  past the ~${DESCRIPTION_MAX} characters a search result shows, and every not-found boundary\n` +
      '  declares its robots explicitly so a 404 head carries one directive.',
  )
}

// Only run the CLI when invoked directly (not when imported by a test).
if (invokedDirectly(import.meta.url)) {
  main()
}

export { run, routeForFile, sitemapLiteralRoutes, INTENTIONALLY_EXCLUDED }
