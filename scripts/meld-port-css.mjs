#!/usr/bin/env node
// MELD CSS PORT (LIVE-3381). Reads the Claude Design export's tokens.css and components/bundle.css and writes them,
// scoped to the private theme root `[data-house-theme="meld"]`, into two repo modules:
//   lib/theme/meld-tokens-css.ts    MELD_TOKENS_CSS + MELD_TOKEN_NAMES (the token sheet, fonts bound to next/font)
//   components/sites/meld-kit-css.ts MELD_KIT_CSS (the export's component sheet: role structure, chrome, Spotlight, Space page)
// The export writes for a page of its own (`:root`, `html`, `body`, `[data-theme]` on the root). Scoping rules:
//   :root / html / body          -> the theme root
//   [data-theme="x"]...          -> the root wearing the register, and any element inside it wearing it
//   .m-root... / :where(.m-root) -> the root itself and any .m-root inside it
//   anything else                -> a descendant of the root
// @font-face is dropped (next/font self-hosts the faces, components/sites/meld-fonts.ts).
// Usage: node scripts/meld-port-css.mjs --ds <unzipped 03-design-system dir>
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const postcss = require(require.resolve('postcss', { paths: [dirname(require.resolve('next/package.json'))] }))

const P = '[data-house-theme="meld"]'
const ROOT = process.cwd()
const dsArg = process.argv.indexOf('--ds')
if (dsArg < 0 || !process.argv[dsArg + 1]) {
  console.error('usage: node scripts/meld-port-css.mjs --ds <dir>')
  process.exit(1)
}
const DS = process.argv[dsArg + 1]

const THEME_RE = /^\[data-theme=(?:"[^"]*"|[^\]]*)\]/

function scopeOne(raw) {
  const s = raw.trim()
  if (!s) return []
  if (s.includes(P)) {
    // Already written against the theme root. `[data-theme=x] ROOT…` also means the root wearing x itself.
    const m = s.match(THEME_RE)
    if (m && s.slice(m[0].length).trimStart().startsWith(P)) {
      const rest = s.slice(m[0].length).trimStart().slice(P.length)
      return [s, `${P}${m[0]}${rest}`]
    }
    return [s]
  }
  if (s === ':root' || s === 'html' || s === 'body') return [P]
  if (/^(html|body)\b/.test(s)) return [s.replace(/^(html|body)/, P)]
  if (s.startsWith(':where(.m-root)')) return [s.replace(':where(.m-root)', `:where(${P},${P} .m-root)`)]
  if (s.startsWith('.m-root')) return [`${P}${s}`, `${P} ${s}`]
  const m = s.match(THEME_RE)
  if (m) {
    const rest = s.slice(m[0].length)
    // `[data-theme=x] .m-root` / `[data-theme=x].m-root`: the root wearing x is itself the .m-root.
    const restNoRoot = rest.replace(/^\s*\.m-root/, '')
    const out = [`${P}${m[0]}${rest}`, `${P} ${m[0]}${rest}`]
    if (restNoRoot !== rest) out.push(`${P}${m[0]}${restNoRoot}`)
    return out
  }
  return [`${P} ${s}`]
}

function scope(css) {
  const root = postcss.parse(css)
  root.walkAtRules('font-face', (at) => at.remove())
  root.walkAtRules('import', (at) => at.remove())
  root.walkRules((rule) => {
    const parent = rule.parent
    if (parent && parent.type === 'atrule' && /keyframes$/.test(parent.name)) return
    const out = []
    for (const sel of rule.selectors) for (const s of scopeOne(sel)) if (!out.includes(s)) out.push(s)
    rule.selectors = out
  })
  root.walkComments((c) => c.remove())
  // Font families point at the next/font variables first, then the export's own names as fallbacks.
  root.walkDecls('--ml-font-display', (d) => { d.value = `var(--font-meld-display,"Bricolage Grotesque"),${d.value}` })
  root.walkDecls('--ml-font-sans', (d) => { d.value = `var(--font-meld-sans,"Hanken Grotesk"),${d.value}` })
  return root.toResult().css.replace(/\n\s*\n/g, '\n').trim()
}

// The export's tokens.css closes its type classes with a stray `}}`: repair before parsing.
const tokensRaw = readFileSync(join(DS, 'tokens.css'), 'utf8').replace(/\}\}/g, '}')
// The export's bundle.css carries one orphan declaration list (the unused "rug" band lost its selector): browsers drop it, so does the port.
const bundleRaw = readFileSync(join(DS, 'components/bundle.css'), 'utf8').replace(/\n repeating-linear-gradient\(90deg[^\n]*\n[^\n]*\}\n/, '\n')
// Every export token gains the `--ml-` prefix, in both sheets, so nothing collides with Frequency's own `--radius-xl`,
// `--space-*` or `--shadow-*` on a shared control inside the page. The Theme Kit contract names (`--c-*`, `--measure`, …)
// keep their names: those are the ones Frequency's role blocks read.
const CONTRACT = new Set(readFileSync(join(ROOT, 'lib/theme/block-contract-tokens.ts'), 'utf8').match(/CORE_TOKEN_NAMES = \[([\s\S]*?)\] as const/)[1].match(/'--[a-z0-9-]+'/g).map((n) => n.slice(1, -1)))
const exportNames = [...new Set([...tokensRaw.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]))].filter((n) => !CONTRACT.has(n))
const prefix = (css) => css.replace(/--[a-z0-9-]+(?![a-z0-9-])/gi, (n) => (exportNames.includes(n) ? `--ml-${n.slice(2)}` : n))
const tokens = scope(prefix(tokensRaw))
const bundle = scope(prefix(bundleRaw))
const names = [...new Set([...tokens.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]))].sort()
// The Day register and the shared scales alone: what the design-system check compares against tokens.json's `:root`.
const day = postcss.parse(tokens)
day.walkRules((rule) => { if (/data-theme="(dusk|print)"/.test(rule.selector)) rule.remove() })
const dayCss = day.toResult().css

const banner = (what) => `// GENERATED by scripts/meld-port-css.mjs from the Meld design export (${what}). Do not edit by hand: re-run the port.\n// Scoped to ${P} so nothing reaches Frequency chrome. PURE: no React, no Supabase.\n`
writeFileSync(join(ROOT, 'lib/theme/meld-tokens-css.ts'), `${banner('tokens.css')}\nexport const MELD_TOKEN_NAMES = ${JSON.stringify(names, null, 1)} as const\n\nexport const MELD_TOKENS_CSS = ${JSON.stringify(tokens)}\n\n/** Day and the shared scales only, for the design-system token check (scripts/design-system.test.ts). */\nexport const MELD_DAY_TOKENS_CSS = ${JSON.stringify(dayCss)}\n`)
// One rule per line in a template literal, so check:tokens reads it line by line; a line carrying one of the export's own
// literal colours gets a token-ok note above it (the Travel kit sheet's pattern). Backticks, `${` and backslashes are escaped.
const LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(/
const kitLines = bundle.split('\n').map((l) => l.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${'))
const kitBody = kitLines.map((l) => (LITERAL.test(l) ? `/* token-ok: the Meld export's own colour, ported unedited */\n${l}` : l)).join('\n')
writeFileSync(join(ROOT, 'components/sites/meld-kit-css.ts'), `${banner('components/bundle.css')}\nexport const MELD_KIT_CSS = \`\n${kitBody}\n\`\n`)
console.log(`tokens ${tokens.length} chars, ${names.length} names; kit ${bundle.length} chars`)
