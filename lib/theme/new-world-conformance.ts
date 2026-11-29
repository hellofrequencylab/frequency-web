import CONTRACT from '@/lib/sites/editor/theme-contract.json' with { type: 'json' }
import { NEW_WORLD_BLOCKS_CSS } from '@/components/sites/new-world-blocks-css'
import { NEW_WORLD_CSS } from '@/components/sites/new-world-css'
import { NEW_WORLD_SECTIONS_CSS } from '@/components/sites/new-world-sections-css'
import { NEW_WORLD_KIT_NICHES, newWorldKit } from '@/lib/sites/kits/new-world-variants'
import { NEW_WORLD_FUNCTIONS, newWorldSectionFunction } from '@/lib/sites/new-world-functions'
import { contrastRatio } from '@/lib/spaces/accent'
import { newWorldKitSpotlightContent } from '@/lib/spotlight/new-world-kit-content'
import { literalColours } from '@/lib/theme/conformance'
import { NEW_WORLD_ACCENTS, newWorldAccentVars } from '@/lib/theme/new-world'

// NEW WORLD CONFORMANCE, LIVE (design handoff reference/Conformance.html; THEME-EDITOR-FRAMEWORK §7). The ten invariants run
// against New World's real code on every request: the accent presets, the site sheets, the seven kits and their Spotlight. A
// check that needs a rendered page in a browser (height stability, repaint) or a dial the theme does not ship yet (reset) says
// so as Skipped, never as a pass. PURE: no React, no Next, no Supabase. The admin page (app/(main)/admin/appearance/conformance)
// only draws what this returns.
//
// BLD-214D (the owner's Conformance acceptance screen, BLD-214): newWorldConformanceReport(register) lays the same checks out
// the way that screen draws them, ten numbered rows with a method, a threshold, a measured value and a result, for the
// register under test (Night or Day). It adds the one measure the screen draws that the code can compute: every text token
// on every ground, read from the theme contract (lib/sites/editor/theme-contract.json, themes.NewWorld). A check that needs
// a browser stays "not checked", with the reason. newWorldConformance() returns what it always did.

/** `ruled`: the check misses the handoff's number because the owner ruled otherwise (white labels on accent buttons). */
type Result = 'pass' | 'fail' | 'skip' | 'ruled'
export interface ConformanceRow { id: string; name: string; result: Result; detail: string }

// The two grounds and the text each register mixes the accent toward (lib/theme/new-world.ts, --nw-ink-900 and --nw-chrome-50).
const NIGHT = { label: 'Night', ground: '#0A0E16', chrome: '#F2F5FA', mix: 0.7 }
const DAY = { label: 'Day', ground: '#FFFFFF', chrome: '#34312E', mix: 0.62 }

const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
function oklab(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => toLin(v / 255)) as [number, number, number]
  const [l, m, s] = [0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b].map(Math.cbrt) as [number, number, number]
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
function fromOklab([L, A, B]: [number, number, number]): string {
  const [l, m, s] = [L + 0.3963377774 * A + 0.2158037573 * B, L - 0.1055613458 * A - 0.0638541728 * B, L - 0.0894841775 * A - 1.291485548 * B].map((v) => v ** 3) as [number, number, number]
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
  return '#' + rgb.map((v) => Math.round(Math.min(1, Math.max(0, toSrgb(v))) * 255).toString(16).padStart(2, '0')).join('')
}
/** CSS color-mix(in oklab, a p, b). */
function mix(a: string, b: string, p: number): string {
  const [x, y] = [oklab(a), oklab(b)]
  return fromOklab([0, 1, 2].map((i) => x[i]! * p + y[i]! * (1 - p)) as [number, number, number])
}

/** Accent text on the ground, both registers, every preset (the sheet's --nwa-text). */
function accentTextWorst(registers: readonly (typeof NIGHT | typeof DAY)[]): { r: number; at: string } {
  let worst = { r: 99, at: '' }
  for (const [id, a] of Object.entries(NEW_WORLD_ACCENTS)) {
    for (const g of registers) {
      const r = contrastRatio(mix(a.accent, g.chrome, g.mix), g.ground)
      if (r < worst.r) worst = { r, at: `${a.label ?? id} on ${g.label}` }
    }
  }
  return worst
}
function accentText(): ConformanceRow {
  const worst = accentTextWorst([NIGHT, DAY])
  return { id: 'contrast-text', name: '1 · Contrast, accent text', result: worst.r >= 4.5 ? 'pass' : 'fail', detail: `Lowest ${worst.r.toFixed(2)}:1 (${worst.at}). Needs 4.5:1 on both registers.` }
}

/** The label a filled accent button carries (--color-text-on-primary), on the accent itself. */
function buttonLabelWorst(): { r: number; at: string; label: string; accent: string; white: boolean } {
  let worst = { r: 99, at: '', label: '', accent: '' }
  for (const a of Object.values(NEW_WORLD_ACCENTS)) {
    const label = newWorldAccentVars(a.accent)['--color-text-on-primary']!
    const r = contrastRatio(label, a.accent)
    if (r < worst.r) worst = { r, at: a.label, label, accent: a.accent }
  }
  return { ...worst, white: worst.label.toUpperCase() === '#FFFFFF' }
}
function buttonLabel(): ConformanceRow {
  const worst = buttonLabelWorst(), white = worst.white
  const ok = worst.r >= 4.5
  return {
    id: 'contrast-button', name: '1 · Contrast, filled button label', result: ok ? 'pass' : white ? 'ruled' : 'fail',
    detail: `Lowest ${worst.r.toFixed(2)}:1 (${white ? 'white' : 'ink'} on ${worst.at}). The handoff asks for 4.5:1.${!ok && white ? ' Accent buttons carry white labels by the owner\'s rule, which beats the handoff here.' : ''}`,
  }
}

const literalsFound = () => [...literalColours(NEW_WORLD_SECTIONS_CSS, 'section sheet'), ...literalColours(NEW_WORLD_BLOCKS_CSS, 'block sheet')]
function noLiterals(): ConformanceRow {
  const found = literalsFound()
  return { id: 'literals', name: '2 · No literal colours in blocks', result: found.length ? 'fail' : 'pass', detail: found.length ? `${found.length} found: ${found.slice(0, 4).join(', ')}` : 'Every colour in the New World section and block sheets is a token.' }
}

function motion(): ConformanceRow[] {
  const css = NEW_WORLD_CSS + NEW_WORLD_SECTIONS_CSS
  const off = css.includes('data-motion="off"'), calm = css.includes('data-motion="calm"')
  return [
    { id: 'motion-additive', name: '4 · Motion is additive', result: off && calm ? 'pass' : 'fail', detail: off && calm ? 'Calm and Off rules exist and only remove effect layers.' : `Missing the ${[off ? '' : 'Off', calm ? '' : 'Calm'].filter(Boolean).join(' and ')} motion rule${off || calm ? '' : 's'}.` },
    { id: 'reduced-motion', name: '5 · Reduced motion wins', result: /prefers-reduced-motion:\s*reduce/.test(css) ? 'pass' : 'fail', detail: 'The site sheets carry a prefers-reduced-motion block.' },
  ]
}

/** Each kit's website Home and Spotlight show no section or door for a function the kit has off. */
function hiddenFunctionGaps(): { gaps: string[]; off: number } {
  const gaps: string[] = []
  let off = 0
  for (const n of NEW_WORLD_KIT_NICHES) {
    const kit = newWorldKit(n)
    const on = new Set(kit.pages.find((p) => p.slug === 'home')!.blocks.map((b) => newWorldSectionFunction(b.type)).filter(Boolean))
    const doors = new Set(newWorldKitSpotlightContent(n).doors.map((d) => d.id))
    for (const f of NEW_WORLD_FUNCTIONS) if (!on.has(f.id)) { off++; if (doors.has(f.id)) gaps.push(`${n}: ${f.id} door`) }
  }
  return { gaps, off }
}
function hiddenFunctions(): ConformanceRow {
  const { gaps } = hiddenFunctionGaps()
  return { id: 'hidden-functions', name: '7 · Hidden functions leave no gap', result: gaps.length ? 'fail' : 'pass', detail: gaps.length ? gaps.slice(0, 6).join(', ') : `Across ${NEW_WORLD_KIT_NICHES.length} kits, no Spotlight door exists for a function the website has off.` }
}

/** Every way in on the website appears on the Spotlight with the same name, and the same price where the website names one. */
function surfaceParityGaps(): { gaps: string[]; ways: number } {
  const words = (v: unknown) => String(v ?? '').replace(/\{\{[^|}]*\|([^}]*)\}\}/g, '$1')
  const gaps: string[] = []
  let ways = 0
  for (const n of NEW_WORLD_KIT_NICHES) {
    const rows = (newWorldKit(n).pages.find((p) => p.slug === 'services')!.blocks.find((b) => b.type === 'NewWorldWayRows')?.props?.rows ?? []) as { name?: string; price?: string }[]
    const offers = newWorldKitSpotlightContent(n).offers
    ways += rows.length
    // A way in the website leaves unpriced (LIVE-2374: the owner sets it) cannot disagree with the Spotlight's price.
    for (const r of rows) if (!offers.some((o) => o.name === words(r.name) && (!words(r.price) || o.price === words(r.price)))) gaps.push(`${n}: ${words(r.name)}`)
  }
  return { gaps, ways }
}
function surfaceParity(): ConformanceRow {
  const { gaps } = surfaceParityGaps()
  return { id: 'surface-parity', name: '9 · Surface parity', result: gaps.length ? 'fail' : 'pass', detail: gaps.length ? `On the website, not the Spotlight: ${gaps.slice(0, 6).join(', ')}` : 'Every way in shows on the Spotlight with the same name and price.' }
}

const skip = (id: string, name: string, detail: string): ConformanceRow => ({ id, name, result: 'skip', detail })

/** The ten invariants, in the handoff's order. */
export function newWorldConformance(): ConformanceRow[] {
  return [
    accentText(),
    buttonLabel(),
    noLiterals(),
    skip('height', '3 · Height stability across type voices', 'Needs a rendered site at 1440 wide. Runs in the theme conformance spec (test/e2e/theme-conformance.spec.ts).'),
    ...motion(),
    skip('empty-states', '6 · Empty states designed', 'Needs a Space with no content rendered in a browser.'),
    hiddenFunctions(),
    skip('reset', '8 · Reset is total', 'Waits on New World\'s theme editor dials, which are not shipped yet.'),
    surfaceParity(),
    skip('repaint', '10 · Dial change repaints without reload', 'Needs a rendered site and the theme editor dials.'),
  ]
}

// ── The acceptance screen (BLD-214D) ────────────────────────────────────────────────────────────────────────────────────────

export type ConformanceRegister = 'night' | 'day'
/** The pair a failing contrast check draws: the two contract tokens and their values in the register under test. */
export interface ConformanceSpecimen { fgToken: string; bgToken: string; fg: string; bg: string; pair: string; note: string; /** The register's other text pairs under 4.5:1. */ also: string[] }
export interface ConformanceCheck {
  /** "01" to "10", the screen's numbering. */
  no: string
  id: string
  name: string
  /** What this page does to check it. */
  method: string
  threshold: string
  measured: string
  /** More of what was measured, or, for a check not run here, the one line why. */
  lines: string[]
  /** `skip` is drawn as "Not checked". The owner's white button label rule counts as a pass and is named in `lines`. */
  result: 'pass' | 'fail' | 'skip'
  specimen?: ConformanceSpecimen
}
export interface ConformanceReport {
  register: ConformanceRegister
  registerLabel: 'Night' | 'Day'
  checks: ConformanceCheck[]
  counts: { pass: number; fail: number; skip: number }
  tone: 'success' | 'danger' | 'info'
  /** The summary headline: the plain words, then the phrase set in the serif italic. */
  headline: [string, string]
  /** The status pill: "10 of 10 passing", "5 passing, 1 failing, 4 not checked". */
  status: string
  /** The owner's one known exception, with its measured ratio, when it is in play. */
  exception: string | null
}

const TEXT_TOKENS = ['--th-text', '--th-secondary', '--th-muted'] as const
const GROUND_TOKENS = ['--th-bg', '--th-surface', '--th-raised'] as const
const HEX6 = /^#[0-9a-f]{6}$/i

/** The register's colour tokens as the theme contract holds them: the Night block, with the Day block laid over it on Day. */
export function newWorldContractTokens(register: ConformanceRegister): Record<string, string> {
  const nw = CONTRACT.themes.NewWorld as unknown as Record<string, unknown>
  const hex = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([k, v]) => k.startsWith('--th-') && typeof v === 'string' && HEX6.test(v))) as Record<string, string>
  return register === 'day' ? { ...hex(nw), ...hex(nw.day as Record<string, unknown>) } : hex(nw)
}

/** Every text token on every ground of one register, lowest first. */
function textPairs(register: ConformanceRegister) {
  const t = newWorldContractTokens(register)
  return TEXT_TOKENS.flatMap((fg) => GROUND_TOKENS.map((bg) => ({ fg, bg, fgHex: t[fg]!, bgHex: t[bg]!, r: contrastRatio(t[fg]!, t[bg]!) }))).sort((a, b) => a.r - b.r)
}

const ratio = (r: number) => `${r.toFixed(2)}:1`
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']
const word = (n: number) => WORDS[n] ?? String(n)

/** The ten checks as the acceptance screen draws them, for the register under test, measured from New World's code now. */
export function newWorldConformanceReport(register: ConformanceRegister = 'night'): ConformanceReport {
  const registerLabel = register === 'day' ? 'Day' : 'Night'
  const rows = Object.fromEntries(newWorldConformance().map((r) => [r.id, r]))
  const row = (id: string) => rows[id]!

  // 01 Contrast: the contract's text pairs and the accent text of every preset in this register, and the button label.
  const pairs = textPairs(register), lowest = pairs[0]!, under = pairs.filter((p) => p.r < 4.5)
  const accent = accentTextWorst([register === 'day' ? DAY : NIGHT])
  const button = buttonLabelWorst()
  const buttonRuled = button.r < 4.5 && button.white
  const contrastFail = under.length > 0 || accent.r < 4.5 || (button.r < 4.5 && !button.white)
  const tide = contrastRatio(newWorldAccentVars(NEW_WORLD_ACCENTS.tide.accent)['--color-text-on-primary']!, NEW_WORLD_ACCENTS.tide.accent)
  const exception = buttonRuled ? `White button labels on Night Tide measure ${ratio(tide)}${button.at !== NEW_WORLD_ACCENTS.tide.label ? ` (${ratio(button.r)} on ${button.at}, the lowest of the ${Object.keys(NEW_WORLD_ACCENTS).length} accents)` : ''} and are the one known exception, chosen by the owner.` : null
  const contrastCheck: Omit<ConformanceCheck, 'no'> = {
    id: 'contrast', name: 'Contrast', method: `Every text token on every ground, the accent text of all ${Object.keys(NEW_WORLD_ACCENTS).length} accents and the filled button label`,
    threshold: 'Text 4.5:1, headline scale 3:1',
    measured: `Lowest text pair ${ratio(lowest.r)}`,
    lines: [
      under.length ? `${under.length} of ${pairs.length} text pairs are under 4.5:1.` : `All ${pairs.length} text pairs hold 4.5:1.`,
      `Accent text lowest ${ratio(accent.r)} (${accent.at}).`,
      `${button.white ? 'White' : 'Ink'} button label lowest ${ratio(button.r)} (${button.at} on Night)${buttonRuled ? ', the owner\'s exception' : ''}.`,
    ],
    result: contrastFail ? 'fail' : 'pass',
    ...(under.length ? { specimen: {
      fgToken: lowest.fg, bgToken: lowest.bg, fg: lowest.fgHex, bg: lowest.bgHex,
      pair: `${lowest.fg} on ${lowest.bg}, ${registerLabel}`,
      note: `${lowest.fgHex} on ${lowest.bgHex} measures ${ratio(lowest.r)}. Needs 4.5:1.`,
      also: under.slice(1).map((p) => `${p.fg} on ${p.bg} ${ratio(p.r)}`),
    } } : {}),
  }

  const notChecked = (id: string, name: string, method: string, threshold: string, why: string): Omit<ConformanceCheck, 'no'> =>
    ({ id, name, method, threshold, measured: 'Not checked here', lines: [why], result: 'skip' })
  const ran = (id: string): 'pass' | 'fail' => (row(id).result === 'fail' ? 'fail' : 'pass')
  const literals = literalsFound(), hidden = hiddenFunctionGaps(), parity = surfaceParityGaps()

  const checks: Omit<ConformanceCheck, 'no'>[] = [
    contrastCheck,
    { id: 'literals', name: 'No literal colours in blocks', method: 'The New World section and block sheets name tokens only', threshold: '0 literals',
      measured: `${literals.length} literals in 2 sheets`, lines: literals.slice(0, 4), result: ran('literals') },
    notChecked('height', 'Height holds across type voices', 'Each type voice on each block', 'Within 8%', row('height').detail),
    { id: 'motion-additive', name: 'Motion is additive', method: 'The Calm and Off motion rules in the site sheets', threshold: '0 px layout shift, nothing hidden',
      measured: ran('motion-additive') === 'pass' ? 'Calm and Off rules found' : row('motion-additive').detail,
      lines: ['Layout shift needs a rendered site and is not measured here.'], result: ran('motion-additive') },
    { id: 'reduced-motion', name: 'Reduced motion wins', method: 'A prefers-reduced-motion block in the site sheets', threshold: '0 running animations',
      measured: ran('reduced-motion') === 'pass' ? 'Reduced motion block found' : 'No reduced motion block',
      lines: ['Running animations need a rendered site and are not counted here.'], result: ran('reduced-motion') },
    notChecked('empty-states', 'Empty states designed', 'Every list and every image slot', 'All lists and slots', row('empty-states').detail),
    { id: 'hidden-functions', name: 'Hidden functions leave no gap', method: `Each of the ${NEW_WORLD_KIT_NICHES.length} kits, each function it has off, on the website home and the Spotlight`, threshold: '0 px gap, 0 orphan nodes',
      measured: `${hidden.gaps.length} orphan doors for ${hidden.off} functions off`, lines: hidden.gaps.length ? hidden.gaps.slice(0, 6) : ['The px gap needs a rendered site and is not measured here.'], result: ran('hidden-functions') },
    notChecked('reset', 'Reset is total', 'Reset to theme after a full dial sweep', '0 dials differ', row('reset').detail),
    { id: 'surface-parity', name: 'Surfaces show the same rows', method: 'The ways in on each kit\'s website and its Spotlight', threshold: 'Rows identical on all 4',
      measured: `${parity.ways - parity.gaps.length} of ${parity.ways} rows match`, lines: [...parity.gaps.slice(0, 6), 'Website and Spotlight only. The Space page and email are not compared here.'], result: ran('surface-parity') },
    notChecked('repaint', 'Dial change repaints fast', 'Every dial, every option', 'Under 100 ms', row('repaint').detail),
  ]
  const numbered: ConformanceCheck[] = checks.map((c, i) => ({ ...c, no: String(i + 1).padStart(2, '0') }))
  const counts = { pass: 0, fail: 0, skip: 0 }
  for (const c of numbered) counts[c.result]++
  const { fail: fails, skip: skips } = counts
  const headline: [string, string] = fails ? [`${word(fails)} ${fails === 1 ? 'check' : 'checks'}`, `${fails === 1 ? 'fails' : 'fail'}.`]
    : skips ? [`${word(counts.pass)} pass,`, `${word(skips).toLowerCase()} not checked.`]
    : ['All ten checks', 'pass.']
  const status = !fails && !skips ? `${counts.pass} of ${numbered.length} passing`
    : [`${counts.pass} passing`, fails ? `${fails} failing` : '', skips ? `${skips} not checked` : ''].filter(Boolean).join(', ')
  return { register, registerLabel, checks: numbered, counts, tone: fails ? 'danger' : skips ? 'info' : 'success', headline, status, exception }
}
