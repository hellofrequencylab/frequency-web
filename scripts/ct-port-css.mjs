#!/usr/bin/env node
// THE CELESTIAL TABLE CSS PORT. Reads the Claude Design export's tokens.css and components/bundle.css and writes them,
// scoped to the private theme root `[data-house-theme="celestial-table"]`, into two repo modules:
//   lib/theme/celestial-table-tokens-css.ts   CT_TOKENS_CSS + CT_TOKEN_NAMES (the token sheet: Parchment, Night)
//   components/sites/celestial-table-kit-css.ts CT_KIT_CSS (the export's component sheet: the 22 roles, chrome, the
//                                               seasonal accent, Spotlight, the Space page and the mail panels)
// The export writes for a page of its own (`:root`, `html`, `body`, `[data-theme]`, `[data-season]`). Scoping rules:
//   selectors already on the theme root -> kept
//   :root / html / body                 -> the theme root
//   [data-theme=x] / [data-season=x]... -> the root wearing it, and any element inside it wearing it
//   .ct-root...                         -> the root itself (it carries .ct-root) and any .ct-root inside it
//   anything else                       -> a descendant of the root
// Every export token gains the `--cel-` prefix (Frequency's own `--radius-*`, `--space-*`, `--shadow-*` never collide); the
// Theme Kit contract names keep theirs. The bundle's own private names (`--ct-*`, `--sea*`) are not export tokens and stay.
// Fonts: @font-face is dropped. The export's own files are served from public/sites/celestial-table/fonts under names of their
// own ("CT Fraunces", "CT Outfit", "CT Marcellus"), so no platform face of the same family can win the match; each list next
// reads the next/font variable for the website editor (components/sites/celestial-table-fonts.ts).
// Usage: node scripts/ct-port-css.mjs --ds <unzipped Celestial Table design-system dir (the folder holding tokens.css)>
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const postcss = require(require.resolve('postcss', { paths: [dirname(require.resolve('next/package.json'))] }))

const P = '[data-house-theme="celestial-table"]'
const ROOT = process.cwd()
const dsArg = process.argv.indexOf('--ds')
if (dsArg < 0 || !process.argv[dsArg + 1]) { console.error('usage: node scripts/ct-port-css.mjs --ds <dir>'); process.exit(1) }
const DS = process.argv[dsArg + 1]

const SWITCH_RE = /^\[data-(?:theme|season)(?:=(?:"[^"]*"|[^\]]*))?\]/

function scopeOne(raw) {
  const s = raw.trim()
  if (!s) return []
  if (s.includes(P)) return [s]
  if (s === ':root' || s === 'html' || s === 'body') return [P]
  if (/^(html|body)\b/.test(s)) return [s.replace(/^(html|body)/, P)]
  if (s === '*') return [`${P}`, `${P} *`]
  if (s.startsWith('.ct-root')) return [`${P}${s}`, `${P} ${s}`]
  const m = s.match(SWITCH_RE)
  if (m) {
    const rest = s.slice(m[0].length)
    const out = [`${P}${m[0]}${rest}`, `${P} ${m[0]}${rest}`]
    // `[data-theme=x] .ct-root` / `[data-theme=x].ct-root`: the root wearing x is itself the .ct-root.
    const restNoRoot = rest.replace(/^\s*\.ct-root/, '')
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
  root.walkDecls('--cel-font-display', (d) => { d.value = `"CT Fraunces",var(--font-ct-display,"CT Fraunces"),${d.value}` })
  root.walkDecls('--cel-font-sans', (d) => { d.value = `"CT Outfit",var(--font-ct-sans,"CT Outfit"),${d.value}` })
  root.walkDecls('--cel-font-accent', (d) => { d.value = `"CT Marcellus",var(--font-ct-accent,"CT Marcellus"),${d.value}` })
  return root.toResult().css.replace(/\n\s*\n/g, '\n').trim()
}

const tokensRaw = readFileSync(join(DS, 'tokens.css'), 'utf8')
const bundleRaw = readFileSync(join(DS, 'components/bundle.css'), 'utf8')
const CONTRACT = new Set(readFileSync(join(ROOT, 'lib/theme/block-contract-tokens.ts'), 'utf8').match(/CORE_TOKEN_NAMES = \[([\s\S]*?)\] as const/)[1].match(/'--[a-z0-9-]+'/g).map((n) => n.slice(1, -1)))
const exportNames = new Set([...tokensRaw.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]).filter((n) => !CONTRACT.has(n)))
const prefix = (css) => css.replace(/(?<![\w-])--[a-z0-9-]+(?![a-z0-9-])/gi, (n) => (exportNames.has(n) ? `--cel-${n.slice(2)}` : n))
const tokens = scope(prefix(tokensRaw))
const bundle = scope(prefix(bundleRaw))
const names = [...new Set([...tokens.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]))].sort()
// Parchment and the shared scales alone: what the design-system check compares against tokens.json's default register.
const day = postcss.parse(tokens)
day.walkRules((rule) => { if (/data-theme="night"/.test(rule.selector) && !/parchment/.test(rule.selector)) rule.remove() })
const dayCss = day.toResult().css

const banner = (what) => `// GENERATED by scripts/ct-port-css.mjs from The Celestial Table design export (${what}). Do not edit by hand: re-run the port.\n// Scoped to ${P} so nothing reaches Frequency chrome. PURE: no React, no Supabase.\n`
writeFileSync(join(ROOT, 'lib/theme/celestial-table-tokens-css.ts'), `${banner('tokens.css')}\nexport const CT_TOKEN_NAMES = ${JSON.stringify(names, null, 1)} as const\n\nexport const CT_TOKENS_CSS = ${JSON.stringify(tokens)}\n\n/** Parchment and the shared scales only, for the design-system token check. */\nexport const CT_PARCHMENT_TOKENS_CSS = ${JSON.stringify(dayCss)}\n`)
// One rule per line in a template literal, so check:tokens reads it line by line; a line carrying one of the export's own
// literal colours gets a token-ok note above it. Backticks, `${` and backslashes are escaped.
const LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(/
const kitLines = bundle.split('\n').map((l) => l.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${'))
const kitBody = kitLines.map((l) => (LITERAL.test(l) ? `/* token-ok: The Celestial Table export's own colour, ported unedited */\n${l}` : l)).join('\n')
writeFileSync(join(ROOT, 'components/sites/celestial-table-kit-css.ts'), `${banner('components/bundle.css')}\nexport const CT_KIT_CSS = \`\n${kitBody}\n\`\n`)
console.log(`tokens ${tokens.length} chars, ${names.length} names; kit ${bundle.length} chars`)
