import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import seed from '@/lib/sites/editor/theme-contract.json'
import { MENSWORK_TOKENS_CSS } from '@/lib/theme/menswork'
import { WILDHEART_TOKENS_CSS } from '@/lib/theme/wildheart'
import { NETWORK_TOKENS_CSS } from '@/lib/theme/network'
import { NETWORK_KIT_TOKENS_CSS } from '@/lib/theme/network-kit'
import { TEMPLE_TOKENS_CSS } from '@/lib/theme/temple'
import { TEMPLE_KIT_TOKENS_CSS } from '@/lib/theme/temple-kit'
import { MIDNIGHT_TOKENS_CSS } from '@/lib/theme/midnight'
import { DESIGNER_TOKENS_CSS } from '@/lib/theme/designer'
import { FREE_HUMAN_TOKENS_CSS } from '@/lib/theme/free-human'
import { SERVICES_TOKENS_CSS } from '@/lib/theme/services'
import { NEW_WORLD_TOKENS_CSS } from '@/lib/theme/new-world'
import { CYBERWITCH_TOKENS_CSS } from '@/lib/theme/cyberwitch'
import { MINDLESS_TOKENS_CSS } from '@/lib/theme/mindless'
import { AIDEN_TYACK_TOKENS_CSS } from '@/lib/theme/aiden-tyack'
import { CRAFTSMAN_TOKENS_CSS } from '@/lib/theme/craftsman'
import { DANIEL_TYACK_CSS } from '@/components/sites/daniel-tyack-css'
import { DANIEL_TYACK_TOKEN_NAMES } from '@/lib/theme/daniel-tyack'
import { COPPER_ARMORY_CSS } from '@/components/sites/copper-armory-css'
import { ALLOY_CSS } from '@/components/sites/alloy-css'
import { MELD_CSS } from '@/components/sites/meld-css'
import { COWORK_CSS } from '@/components/sites/cowork-css'
import { MELD_TOKEN_NAMES } from '@/lib/theme/meld'
import { HOF_CSS } from '@/components/sites/hearts-on-fire-css'
import { HOF_TOKEN_NAMES } from '@/lib/theme/hearts-on-fire'
import { CT_CSS } from '@/components/sites/celestial-table-css'
import { CT_TOKEN_NAMES } from '@/lib/theme/celestial-table'
import { SHEAR_CSS } from '@/components/sites/shear-css'
import { BOUTIQUE_CSS } from '@/components/sites/boutique-css'
import { SHEAR_TOKEN_NAMES } from '@/lib/theme/shear'
import { BOUTIQUE_TOKEN_NAMES } from '@/lib/theme/boutique'
import { CELESTIAL_CSS } from '@/components/sites/celestial-css'
import { COPPER_ARMORY_TOKEN_NAMES } from '@/lib/theme/copper-armory'
import { JUV_TOKENS_CSS } from '@/lib/theme/jack-up-the-vibe'
import { TRAVEL_CSS } from '@/components/sites/travel-css'
import { TRAVEL_TOKEN_NAMES } from '@/lib/theme/travel'
import { CONTRACT_THEME_IDS, CORE_TOKEN_NAMES, coreTokenMap, coreTokensCss, TH_TO_CONTRACT, type ContractThemeId, type CoreTokenName } from '@/lib/theme/block-contract-tokens'

// THE PIN (LIVE-1856). The contract adds names; it must move no value. This resolves every contract name against the
// sheets a live site wears today and compares it with the committed golden (block-contract-map.json). A sheet edit that
// changes a token a contract name reads, or a mapping that points somewhere else, fails here by name.
//
// Resolution follows the cascade: a custom property resolves its var() at the element that declares it. Root tokens
// (globals.css :root and the Frequency design sheet) resolve in the root scope; a theme's own block resolves in the
// theme scope. The Space accent (`--color-primary*`, supplied by AccentScope) stays symbolic: a site's accent is not a
// theme value, and the mapping passes it straight through.

const MAP_PATH = 'lib/theme/block-contract-map.json'
const EXTERNAL = /^--color-(primary|text-on-primary)/
/** The Space's font set (data-space-theme) supplies the faces to a theme whose sheet declares none. */
const FONT_SET = /^--font-[a-z0-9-]+$/
const isExternal = (name: string, theme: Decls) => EXTERNAL.test(name) || (FONT_SET.test(name) && !theme.has(name) && !ROOT.has(name))

const SHEETS: Record<Exclude<ContractThemeId, 'frequency'>, { css: string; selector: string }> = {
  bold: { css: MENSWORK_TOKENS_CSS, selector: '[data-house-theme="menswork"]' },
  wildheart: { css: WILDHEART_TOKENS_CSS, selector: '[data-house-theme="wildheart"]' },
  network: { css: NETWORK_TOKENS_CSS, selector: '[data-house-theme="network"]' },
  'network-kit': { css: NETWORK_KIT_TOKENS_CSS, selector: '[data-house-theme="network-kit"]' },
  temple: { css: TEMPLE_TOKENS_CSS, selector: '[data-house-theme="temple"]' },
  'temple-kit': { css: TEMPLE_KIT_TOKENS_CSS, selector: '[data-house-theme="temple-kit"]' },
  midnight: { css: MIDNIGHT_TOKENS_CSS, selector: '[data-house-theme="midnight"]' },
  designer: { css: DESIGNER_TOKENS_CSS, selector: '[data-house-theme="designer"]' },
  'free-human': { css: FREE_HUMAN_TOKENS_CSS, selector: '[data-house-theme="free-human"]' },
  services: { css: SERVICES_TOKENS_CSS, selector: '[data-house-theme="services"]' },
  'new-world': { css: NEW_WORLD_TOKENS_CSS, selector: '[data-house-theme="new-world"]' },
  cyberwitch: { css: CYBERWITCH_TOKENS_CSS, selector: '[data-house-theme="cyberwitch"]' },
  mindless: { css: MINDLESS_TOKENS_CSS, selector: '[data-house-theme="mindless"]' },
  'aiden-tyack': { css: AIDEN_TYACK_TOKENS_CSS, selector: '[data-house-theme="aiden-tyack"]' },
  craftsman: { css: CRAFTSMAN_TOKENS_CSS, selector: '[data-house-theme="craftsman"]' },
  'daniel-tyack': { css: DANIEL_TYACK_CSS, selector: '[data-house-theme="daniel-tyack"]' },
  'copper-armory': { css: COPPER_ARMORY_CSS, selector: '[data-house-theme="copper-armory"]' },
  'jack-up-the-vibe': { css: JUV_TOKENS_CSS, selector: '[data-house-theme="jack-up-the-vibe"]' },
  travel: { css: TRAVEL_CSS, selector: '[data-house-theme="travel"]' },
  meld: { css: MELD_CSS, selector: '[data-house-theme="meld"]' },
  cowork: { css: COWORK_CSS, selector: '[data-house-theme="cowork"]' },
  'hearts-on-fire': { css: HOF_CSS, selector: '[data-house-theme="hearts-on-fire"]' },
  'celestial-table': { css: CT_CSS, selector: '[data-house-theme="celestial-table"]' },
  shear: { css: SHEAR_CSS, selector: '[data-house-theme="shear"]' },
  boutique: { css: BOUTIQUE_CSS, selector: '[data-house-theme="boutique"]' },
  celestial: { css: CELESTIAL_CSS, selector: '[data-house-theme="celestial"]' },
  alloy: { css: ALLOY_CSS, selector: '[data-house-theme="alloy"]' },
}

/** The seed's key for each theme (lib/sites/editor/theme-contract.json). */
const SEED_KEY: Record<ContractThemeId, string> = {
  frequency: 'DAWN', bold: 'Menswork', wildheart: 'Wildheart', network: 'Network', 'network-kit': 'NetworkKit',
  temple: 'Temple', 'temple-kit': 'TempleKit', midnight: 'Midnight', designer: 'Designer', 'free-human': 'FreeHuman', services: 'Services', 'new-world': 'NewWorld', cyberwitch: 'CyberWitch', mindless: 'Mindless', 'aiden-tyack': 'AidenTyack', craftsman: 'Craftsman', 'daniel-tyack': 'DanielTyack', 'copper-armory': 'CopperArmory', 'jack-up-the-vibe': 'JackUpTheVibe', travel: 'Travel', meld: 'Meld', cowork: 'CoWork', 'hearts-on-fire': 'HeartsOnFire', 'celestial-table': 'CelestialTable', shear: 'Shear', boutique: 'Boutique', celestial: 'Celestial', alloy: 'Alloy',
}

type Decls = Map<string, string>

/** Top-level rules of a sheet as [selectors, declarations]; at-rules are skipped. */
function rules(css: string): Array<[string[], Decls]> {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const out: Array<[string[], Decls]> = []
  let i = 0
  while (i < src.length) {
    const open = src.indexOf('{', i)
    if (open < 0) break
    const prelude = src.slice(i, open).trim()
    let depth = 1, j = open + 1, quote = ''
    for (; j < src.length && depth > 0; j++) {
      const c = src[j]
      if (quote) { if (c === quote) quote = '' } else if (c === '"' || c === "'") quote = c
      else if (c === '{') depth++
      else if (c === '}') depth--
    }
    if (prelude && !prelude.startsWith('@')) out.push([prelude.split(',').map((s) => s.trim()), declarations(src.slice(open + 1, j - 1))])
    i = j
  }
  return out
}

function declarations(body: string): Decls {
  const map: Decls = new Map()
  let start = 0, paren = 0, quote = ''
  const flush = (end: number) => {
    const d = body.slice(start, end), at = d.indexOf(':')
    if (at > 0 && d.slice(0, at).trim().startsWith('--')) map.set(d.slice(0, at).trim(), d.slice(at + 1).trim())
    start = end + 1
  }
  for (let k = 0; k < body.length; k++) {
    const c = body[k]
    if (quote) { if (c === quote) quote = '' } else if (c === '"' || c === "'") quote = c
    else if (c === '(') paren++
    else if (c === ')') paren--
    else if (c === ';' && paren === 0) flush(k)
  }
  flush(body.length)
  return map
}

function scopeOf(css: string, selectors: string[]): Decls {
  const merged: Decls = new Map()
  for (const [sel, decls] of rules(css)) if (sel.some((s) => selectors.includes(s))) for (const [k, v] of decls) merged.set(k, v)
  return merged
}

const FQ_ROOT = [':root[data-design="frequency"]', ':root[data-design="frequency"]:not(.dark)']
const ROOT: Decls = new Map([
  ...scopeOf(readFileSync('app/globals.css', 'utf8'), [':root']),
  ...scopeOf(readFileSync('app/themes/frequency/core.css', 'utf8'), FQ_ROOT),
  ...scopeOf(readFileSync('app/themes/frequency.css', 'utf8'), FQ_ROOT),
])

function themeScope(id: ContractThemeId): Decls {
  if (id === 'frequency') return new Map()
  const s = SHEETS[id]
  return scopeOf(s.css, [s.selector])
}

/** Replace every var() in a value, recursively, in the cascade scope the declaring element gives it. */
function expand(value: string, theme: Decls, inTheme: boolean, depth = 0, root: Decls = ROOT): string {
  if (depth > 24) throw new Error(`var() chain too deep: ${value}`)
  let out = '', i = 0
  while (i < value.length) {
    const at = value.indexOf('var(', i)
    if (at < 0) { out += value.slice(i); break }
    out += value.slice(i, at)
    let d = 1, j = at + 4, comma = -1
    for (; j < value.length && d > 0; j++) {
      if (value[j] === '(') d++
      else if (value[j] === ')') d--
      else if (value[j] === ',' && d === 1 && comma < 0) comma = j
    }
    const inner = value.slice(at + 4, j - 1)
    const name = (comma < 0 ? inner : value.slice(at + 4, comma)).trim()
    const fb = comma < 0 ? null : value.slice(comma + 1, j - 1).trim()
    if (isExternal(name, theme)) out += `var(${name})`
    else if (inTheme && theme.has(name)) out += expand(theme.get(name)!, theme, true, depth + 1, root)
    else if (root.has(name)) out += expand(root.get(name)!, theme, false, depth + 1, root)
    else if (fb !== null) out += expand(fb, theme, inTheme, depth + 1, root)
    else out += `var(${name})`
    i = j
  }
  return out.replace(/\s+/g, ' ').trim()
}

const declared = (theme: Decls, name: string) => isExternal(name, theme) || theme.has(name) || ROOT.has(name)

const SEED = seed.themes as Record<string, Record<string, unknown>>

/** The source tokens each name reads, first declared wins; `constant` is used when none is declared. The private ones
 *  (`--nw-voice`, `--nk-*`, `--tp-*`, `--fq-*`, `--dz-*`) are named here and only here: this is where a theme's own
 *  vocabulary is mapped onto the contract. */
const SOURCES: Record<CoreTokenName, { from: string[]; constant?: string }> = {
  '--c-canvas': { from: ['--color-canvas'] },
  '--c-surface': { from: ['--color-surface'] },
  '--c-raised': { from: ['--color-surface-elevated'] },
  '--c-sunken': { from: [], constant: 'color-mix(in srgb,var(--color-canvas) 92%,var(--color-text))' },
  '--c-text': { from: ['--color-text'] },
  '--c-text-muted': { from: ['--color-text-muted'] },
  '--c-text-subtle': { from: ['--color-text-subtle'] },
  '--c-on-accent': { from: ['--color-text-on-primary'] },
  '--c-accent': { from: ['--color-primary'] },
  '--c-accent-hover': { from: ['--color-primary-hover'] },
  '--c-accent-soft': { from: [], constant: 'color-mix(in srgb,var(--color-primary) 18%,var(--color-canvas))' },
  '--c-accent-bg': { from: ['--color-primary-bg'] },
  '--c-accent-deep': { from: ['--color-primary-strong'] },
  '--c-accent-text': { from: ['--color-primary-strong'] },
  '--c-line': { from: ['--color-border'] },
  '--c-line-strong': { from: ['--color-border-strong'] },
  '--c-success': { from: ['--color-success'] },
  '--c-warning': { from: ['--color-warning'] },
  '--c-danger': { from: ['--color-danger'] },
  '--c-info': { from: ['--color-info'] },
  '--c-focus': { from: ['--color-focus-ring'] },
  '--c-band': { from: ['--color-ink'] },
  '--c-on-band': { from: ['--color-on-ink'] },
  '--r-control': { from: ['--radius-control'] },
  '--r-card': { from: ['--radius-card'] },
  '--r-panel': { from: ['--radius-cover'] },
  '--r-media': { from: ['--radius-media', '--radius-cover'] },
  '--frame': { from: [] }, // the seed's medium clip, per theme (below)
  '--shadow-card': { from: ['--dz-shadow-1', '--design-shadow-sm'], constant: '0 1px 2px color-mix(in srgb,var(--color-text) 8%,transparent)' },
  '--shadow-lift': { from: ['--dz-shadow-2', '--shadow-float', '--shadow-menu', '--design-shadow-md'], constant: '0 12px 28px -12px color-mix(in srgb,var(--color-text) 28%,transparent)' },
  '--f-display': { from: ['--font-display'] },
  '--f-body': { from: ['--font-body'] },
  '--f-label': { from: ['--font-label', '--font-body'] },
  '--f-voice': { from: ['--nw-voice', '--nk-accent-face', '--tp-quote', '--fq-font-serif'], constant: 'var(--font-display)' },
  '--w-display': { from: [] }, // the seed's display weight, per theme (below)
  '--track-display': { from: ['--nk-display-tracking', '--design-display-tracking'], constant: 'normal' },
  '--case-heading': { from: [], constant: 'none' },
  '--lead-display': { from: ['--design-display-leading'], constant: '1.1' },
  '--sp-section': { from: ['--space-section'], constant: 'clamp(64px,8vw,112px)' },
  '--sp-gap': { from: [], constant: '16px' },
  '--sp-gutter': { from: ['--space-gutter'], constant: 'clamp(16px,4vw,32px)' },
  '--measure': { from: [], constant: '68ch' },
  '--dur-fast': { from: ['--motion-fast'], constant: '160ms' },
  '--dur': { from: ['--motion-base'], constant: '280ms' },
  '--ease': { from: ['--ease-out'], constant: 'cubic-bezier(.22,.61,.36,1)' },
}

/** Themes whose own design says a name is not a value at all (Nocturne draws no shadows). */
const THEME_CONSTANT: Partial<Record<ContractThemeId, Partial<Record<CoreTokenName, string>>>> = {
  midnight: { '--shadow-card': 'none', '--shadow-lift': 'none' },
}

function generate(id: ContractThemeId): Record<CoreTokenName, string> {
  const theme = themeScope(id)
  const seeded = SEED[SEED_KEY[id]]
  const out = {} as Record<CoreTokenName, string>
  for (const name of CORE_TOKEN_NAMES) {
    const override = THEME_CONSTANT[id]?.[name]
    const src = SOURCES[name]
    const hit = src.from.find((f) => declared(theme, f) && (id === 'frequency' || !/^--(fq|design)-/.test(f)))
    if (override !== undefined) out[name] = override
    else if (hit) out[name] = `var(${hit})`
    else if (name === '--frame') out[name] = String(seeded['--th-clip-md'])
    else if (name === '--w-display') out[name] = String(seeded['--th-dw'])
    else if (src.constant !== undefined) out[name] = src.constant
    else throw new Error(`${id}: ${name} has no source and no constant`)
  }
  return out
}

function pin(id: ContractThemeId, names: Record<string, string>): Record<string, string> {
  const theme = themeScope(id)
  return Object.fromEntries(CORE_TOKEN_NAMES.map((n) => [n, expand(names[n], theme, true)]))
}

// The golden holds a hash of each resolved value, not the value: a stock theme's palette may carry colours the
// platform's colour-family probes scan for, and a pin only needs to notice a change, not display it.
const hashed = (values: Record<string, string>) => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, createHash('sha256').update(v).digest('hex').slice(0, 16)]))

const wanted = Object.fromEntries(CONTRACT_THEME_IDS.map((id) => {
  const names = generate(id)
  return [id, { names, pinned: hashed(pin(id, names)) }]
}))

if (process.env.UPDATE_CONTRACT_MAP === '1') {
  writeFileSync(MAP_PATH, JSON.stringify({ themes: wanted }, null, 2) + '\n')
}

describe('core token contract (LIVE-1856)', () => {
  it('declares every Travel design token under the theme namespace, scoped off :root (LIVE-3230)', () => {
    const declaredNames = new Set([...TRAVEL_CSS.matchAll(/(--tv-[a-z0-9-]+)\s*:/g)].map((m) => m[1]))
    expect([...TRAVEL_TOKEN_NAMES].filter((name) => !declaredNames.has(name))).toEqual([])
    expect(TRAVEL_TOKEN_NAMES).toHaveLength(107)
    expect(TRAVEL_CSS).not.toMatch(/(?:^|[,{]\s*):root\s*\{/m)
  })
  it('declares every Hearts on Fire design token under the private theme namespace, scoped off :root (owner 2026-12-10)', () => {
    const declaredNames = new Set([...HOF_CSS.matchAll(/(--hf-[a-z0-9-]+)\s*:/g)].map((m) => m[1]))
    expect(HOF_TOKEN_NAMES.filter((name) => name.startsWith('--hf-') && !declaredNames.has(name))).toEqual([])
    expect(HOF_TOKEN_NAMES.length).toBeGreaterThanOrEqual(88)
    expect(HOF_CSS).not.toMatch(/(?:^|[,{]\s*):root\s*\{/m)
  })
  it('declares every Celestial Table design token under the private theme namespace, scoped off :root (owner 2026-12-10)', () => {
    const declaredNames = new Set([...CT_CSS.matchAll(/(--cel-[a-z0-9-]+)\s*:/g)].map((m) => m[1]))
    expect(CT_TOKEN_NAMES.filter((name) => name.startsWith('--cel-') && !declaredNames.has(name))).toEqual([])
    expect(CT_TOKEN_NAMES.length).toBeGreaterThanOrEqual(80)
    expect(CT_CSS).not.toMatch(/(?:^|[,{]\s*):root\s*\{/m)
  })
  it('declares every Shear design token under the private theme namespace, scoped off :root (owner 2026-12-14)', () => {
    const declaredNames = new Set([...SHEAR_CSS.matchAll(/(--shk-[a-z0-9-]+)\s*:/g)].map((m) => m[1]))
    expect(SHEAR_TOKEN_NAMES.filter((name) => !declaredNames.has(name))).toEqual([])
    expect(SHEAR_TOKEN_NAMES.length).toBeGreaterThanOrEqual(90)
    expect(SHEAR_CSS).not.toMatch(/(?:^|[,{]\s*):root\s*\{/m)
  })
  it('declares every Boutique design token under its own theme namespace, scoped off :root (owner 2026-12-16)', () => {
    const declaredNames = new Set([...BOUTIQUE_CSS.matchAll(/(--btq-[a-z0-9-]+)\s*:/g)].map((m) => m[1]))
    expect(BOUTIQUE_TOKEN_NAMES.filter((name) => !declaredNames.has(name))).toEqual([])
    expect(BOUTIQUE_TOKEN_NAMES.length).toBeGreaterThanOrEqual(90)
    expect(BOUTIQUE_CSS).not.toMatch(/(?:^|[,{]\s*):root\s*\{/m)
  })
  it('declares every Meld design token under the private theme namespace, scoped off :root (LIVE-3381)', () => {
    const declaredNames = new Set([...MELD_CSS.matchAll(/(--ml-[a-z0-9-]+)\s*:/g)].map((m) => m[1]))
    expect(MELD_TOKEN_NAMES.filter((name) => name.startsWith('--ml-') && !declaredNames.has(name))).toEqual([])
    expect(MELD_TOKEN_NAMES.length).toBeGreaterThanOrEqual(47)
    expect(MELD_CSS).not.toMatch(/(?:^|[,{]\s*):root\s*\{/m)
  })
  it('declares every Conscious Copper Armory design token under the private theme namespace (LIVE-3170)', () => {
    const declaredNames = new Set([...COPPER_ARMORY_CSS.matchAll(/(--ca-[a-z0-9-]+)\s*:/g)].map((m) => m[1]))
    expect([...COPPER_ARMORY_TOKEN_NAMES].filter((name) => !declaredNames.has(name))).toEqual([])
    expect(COPPER_ARMORY_TOKEN_NAMES).toHaveLength(122)
    expect(COPPER_ARMORY_CSS).not.toMatch(/(?:^|[,{]\s*):root\s*\{/m)
  })
  it('declares every unique token from the supplied archive under the private theme namespace', () => {
    const declaredNames = new Set([...DANIEL_TYACK_CSS.matchAll(/(--dt-[a-z0-9-]+)\s*:/g)].map((m) => m[1]))
    expect([...DANIEL_TYACK_TOKEN_NAMES].filter((name) => !declaredNames.has(name))).toEqual([])
    expect(DANIEL_TYACK_TOKEN_NAMES).toHaveLength(107)
    expect(DANIEL_TYACK_CSS).not.toMatch(/(?:^|[,{]\s*):root\s*\{/m)
  })
  it('names forty-five unique, unprefixed-by-theme tokens', () => {
    expect(CORE_TOKEN_NAMES).toHaveLength(45)
    expect(new Set(CORE_TOKEN_NAMES).size).toBe(45)
    for (const n of CORE_TOKEN_NAMES) expect(n).not.toMatch(/^--(mn|nk|nw|dz|tp|wh|mw|th|fq|sk)-/)
  })

  it('the committed mapping is what the generator produces today (no hand edits, no stale file)', () => {
    const committed = JSON.parse(readFileSync(MAP_PATH, 'utf8')).themes
    expect(committed).toEqual(JSON.parse(JSON.stringify(wanted)))
  })

  for (const id of CONTRACT_THEME_IDS) {
    describe(id, () => {
      const names = coreTokenMap(id)
      const theme = themeScope(id)

      it('maps every contract name, and only those', () => {
        expect(Object.keys(names).sort()).toEqual([...CORE_TOKEN_NAMES].sort())
        expect(coreTokensCss(id).match(/--[a-z-]+:/g)).toHaveLength(45)
      })

      it('pins every resolved value to today\'s sheets', () => {
        const committed = JSON.parse(readFileSync(MAP_PATH, 'utf8')).themes[id].pinned
        expect(hashed(pin(id, names))).toEqual(committed)
      })

      it('moves nothing: a name that points at an existing token resolves to exactly that token\'s value', () => {
        for (const n of CORE_TOKEN_NAMES) {
          const m = /^var\((--[a-z0-9-]+)\)$/.exec(names[n])
          if (!m) continue
          expect(declared(theme, m[1]), `${id} ${n} points at undeclared ${m[1]}`).toBe(true)
          const own = theme.get(m[1]), root = ROOT.get(m[1])
          const direct = isExternal(m[1], theme) ? `var(${m[1]})` : own !== undefined ? expand(own, theme, true) : expand(root!, theme, false)
          expect(expand(names[n], theme, true), `${id} ${n}`).toBe(direct)
        }
      })

      it('leaves no name empty or unresolved, apart from the Space accent and font set', () => {
        for (const [n, v] of Object.entries(pin(id, names))) {
          expect(v, `${id} ${n}`).not.toBe('')
          const stray = [...v.matchAll(/var\((--[a-z0-9-]+)/g)].map((x) => x[1]).filter((x) => !isExternal(x, theme))
          expect(stray, `${id} ${n} = ${v}`).toEqual([])
        }
      })
    })
  }
})

// BLD-001. Frequency is three rooms, not one: Commons (the root by day), Commons night (the root under `.dark`) and
// Stage (a `data-surface="stage"` section, the marketing site). Each redefines the `--fq-*` tokens, and
// app/themes/frequency.css re-declares the aliases on each of those elements so they resolve there. The contract must
// ride the same elements: a name declared on the root alone inherits the root's computed Commons value into a Stage
// section. Here every contract name is resolved in each room the way the browser would, and must equal the token it
// points at, resolved in that same room.
describe('Frequency contract in every room (BLD-001)', () => {
  const GLOBAL_ROOT = scopeOf(readFileSync('app/globals.css', 'utf8'), [':root'])
  const FQ = [readFileSync('app/themes/frequency/core.css', 'utf8'), readFileSync('app/themes/frequency.css', 'utf8')]
  const fq = (selectors: string[]): Decls => new Map(FQ.flatMap((css) => [...scopeOf(css, selectors)]))
  const COMMONS = [':root[data-design="frequency"]', ':root[data-design="frequency"]:not(.dark)']
  const NIGHT = [':root[data-design="frequency"]', '.dark[data-design="frequency"]', ':root.dark[data-design="frequency"]']
  const STAGE = ['[data-design="frequency"] [data-surface="stage"]', ':root[data-design="frequency"] [data-surface="stage"]']
  const prelude = coreTokensCss('frequency').slice(0, coreTokensCss('frequency').indexOf('{')).split(',').map((x) => x.trim())
  const contract = new Map(Object.entries(coreTokenMap('frequency')))

  const ROOMS: Record<string, { root: Decls; element: string[] | null }> = {
    commons: { root: new Map([...GLOBAL_ROOT, ...fq(COMMONS)]), element: null },
    'commons night': { root: new Map([...GLOBAL_ROOT, ...fq(NIGHT)]), element: null },
    stage: { root: new Map([...GLOBAL_ROOT, ...fq(COMMONS)]), element: STAGE },
  }

  /** The computed value of a contract name in a room: declared on the room's element, or inherited from the root. */
  function computed(room: { root: Decls; element: string[] | null }, name: CoreTokenName): string {
    const root = new Map([...room.root, ...(prelude.includes(COMMONS[0]) ? contract : [])])
    if (!room.element) return expand(root.get(name)!, new Map(), false, 0, root)
    const element = new Map([...fq(room.element), ...(room.element.some((s) => prelude.includes(s)) ? contract : [])])
    return element.has(name) ? expand(element.get(name)!, element, true, 0, root) : expand(root.get(name)!, new Map(), false, 0, root)
  }

  /** What the name points at, resolved where the room's own tokens live. */
  function today(room: { root: Decls; element: string[] | null }, name: CoreTokenName): string {
    const element = room.element ? fq(room.element) : new Map<string, string>()
    return expand(contract.get(name)!, element, room.element !== null, 0, room.root)
  }

  for (const [label, room] of Object.entries(ROOMS)) {
    it(`every contract name resolves on ${label} to the value its token has there`, () => {
      for (const n of CORE_TOKEN_NAMES) {
        const v = computed(room, n)
        expect(v, `${label} ${n}`).not.toBe('')
        expect(v, `${label} ${n}`).toBe(today(room, n))
      }
    })
  }

  it('the three rooms are told apart (Stage and night do not read Commons ground)', () => {
    const canvas = Object.fromEntries(Object.entries(ROOMS).map(([k, r]) => [k, computed(r, '--c-canvas')]))
    expect(new Set(Object.values(canvas)).size).toBe(3)
  })
})

describe('the handoff\'s --th-* roles point at contract names (BLD-001)', () => {
  const sources = [
    'design_handoff/frequency/guidelines/element-library.md',
    'design_handoff/frequency/assets/infographics/theme-pack.json',
    'lib/sites/editor/theme-contract.json',
  ]
  const used = new Set(sources.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/--th-[a-z0-9]+(?:-[a-z0-9]+)*/g)].map((m) => m[0])))

  it('every --th-* name the handoff or the editor seed uses is mapped or marked theme-private', () => {
    expect([...used].filter((n) => !(n in TH_TO_CONTRACT)).sort()).toEqual([])
  })

  it('every mapping lands on one of the forty-five', () => {
    for (const [th, c] of Object.entries(TH_TO_CONTRACT)) if (c !== null) expect(CORE_TOKEN_NAMES, th).toContain(c)
  })

  it('the six roles the element library names all carry a contract name', () => {
    for (const th of ['--th-bg', '--th-text', '--th-muted', '--th-accent', '--th-on-accent', '--th-r']) expect(TH_TO_CONTRACT[th], th).not.toBeNull()
  })
})
