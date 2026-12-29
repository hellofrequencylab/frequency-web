import { z } from 'zod'
import PLATFORM_FREQUENCY from './platform/frequency.json'
import DEFAULT_PACK from './themes/frequency.json'
import BOLD_PACK from './themes/bold.json'
import WILDHEART_PACK from './themes/wildheart.json'
import { INFOGRAPHIC_KINDS, infographicType, type InfographicKind } from '@/lib/infographics/envelope'

// THE ELEMENT PACKS (ADR-1739 rules 3 and 4, L1 of the Theme Element Library). Every site theme ships an element pack
// shaped like the design package's theme-pack.json: its token additions (the infographic series palette and fill), its
// fonts, the infographic layouts it offers, its theme-only pieces (`pack[]`, each naming the plain block it falls back to,
// or null), and its presets. The Frequency design system registers as a PLATFORM pack, offered on every theme
// (platform/frequency.json, the package's own file, verbatim). The generated theme manifest
// (lib/themes/manifests/<id>.manifest.json) points at a theme's pack, never copies it.
//
// Raw colour lives only here, in the pack data, as it does in every theme token sheet. Elements read the roles the
// packs fill (`--ig-s1..5`, `--ig-fill`), never the values (rule 2). PURE: no React, no Next.

const packItem = z.object({
  id: z.string().min(1),
  kind: z.string().min(1),
  /** The placed block this item is, when it is one (a Wildheart section). Class and asset items are styles. */
  block: z.string().optional(),
  class: z.string().optional(),
  asset: z.string().optional(),
  sprite: z.string().optional(),
  ids: z.array(z.string()).optional(),
  ig: z.string().optional(),
  /** MANDATORY (rule 4): what stands in on a theme without this item. A block type, a style word, or null for nothing. */
  fallback: z.string().nullable(),
})

const preset = z.object({ id: z.string().min(1), label: z.string().min(1), blocks: z.array(z.string().regex(/^Infographic:[a-zA-Z]+$/)).min(1) })
const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/)
/** A series colour: a hex from the theme's palette, or one of the core contract roles (`var(--c-accent)`). A role keeps
 *  the colour in the theme contract, where the violet-family probe allows a theme's own violet (LIVE-962), and follows
 *  a Space's accent override. */
const seriesColour = z.union([hex, z.string().regex(/^var\(--c-[a-z-]+\)$/)])

export const themeElementPackSchema = z.object({
  theme: z.string().min(1),
  label: z.string().min(1),
  level: z.literal('theme'),
  description: z.string(),
  tokens: z.object({ source: z.string(), series: z.array(seriesColour).length(5), fill: z.string().startsWith('linear-gradient(') }),
  fonts: z.object({ display: z.string(), body: z.string(), accent: z.string() }),
  variants: z.record(z.string(), z.array(z.string()).min(1)),
  pack: z.array(packItem),
  presets: z.array(preset),
})

export const platformPackSchema = z.object({
  theme: z.string().min(1),
  label: z.string().min(1),
  level: z.literal('platform'),
  description: z.string(),
  tokens: z.record(z.string(), z.unknown()),
  variants: z.record(z.string(), z.record(z.string(), z.string())),
  pack: z.array(packItem),
  presets: z.array(preset),
})

export type ThemeElementPack = z.infer<typeof themeElementPackSchema>

/** The site themes that ship an element pack, by site theme id (lib/theme/site-style.ts). */
export const THEME_ELEMENT_PACKS: Readonly<Record<string, ThemeElementPack>> = {
  frequency: themeElementPackSchema.parse(DEFAULT_PACK),
  bold: themeElementPackSchema.parse(BOLD_PACK),
  wildheart: themeElementPackSchema.parse(WILDHEART_PACK),
}

/** Platform packs: offered on every site theme. */
export const PLATFORM_PACKS = [platformPackSchema.parse(PLATFORM_FREQUENCY)] as const

/** A site theme's element pack, or null when it ships none yet (its infographics read the role defaults). */
export function elementPackFor(siteTheme: string | null | undefined): ThemeElementPack | null {
  return (siteTheme && THEME_ELEMENT_PACKS[siteTheme]) || null
}

/** The CSS a theme's pack adds to the infographic sheet: its series palette and fill, as the `--ig-*` roles. Empty when the
 *  theme ships no pack, so its figures keep the role defaults mixed from its accent. */
export function packTokenCss(siteTheme: string | null | undefined): string {
  const pack = elementPackFor(siteTheme)
  if (!pack) return ''
  const series = pack.tokens.series.map((c, n) => `--ig-s${n + 1}:${c}`).join(';')
  return `.ig-fig{${series};--ig-fill:${pack.tokens.fill}}`
}

/** A preset's blocks as block types (`Infographic:stats` is `InfographicStats`); unknown kinds are dropped. */
export function presetBlockTypes(blocks: readonly string[]): string[] {
  return blocks.map((b) => b.split(':')[1]).filter((k): k is InfographicKind => (INFOGRAPHIC_KINDS as readonly string[]).includes(k)).map(infographicType)
}

/** The presets a theme offers: its own, then the platform packs', each once by id. */
export function presetsFor(siteTheme: string | null | undefined): { id: string; label: string; types: string[] }[] {
  const seen = new Set<string>()
  return [...(elementPackFor(siteTheme)?.presets ?? []), ...PLATFORM_PACKS.flatMap((p) => p.presets)]
    .filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)))
    .map((p) => ({ id: p.id, label: p.label, types: presetBlockTypes(p.blocks) }))
}

// ── Switching theme (rule 4) ─────────────────────────────────────────────────────────────────────

type Block = { type: string; props: Record<string, unknown> }
const isBlock = (v: unknown): v is Block => !!v && typeof v === 'object' && typeof (v as Block).type === 'string' && !!(v as Block).props && typeof (v as Block).props === 'object'

/** Block-type pack items every OTHER theme owns, by block type, with the owner's label. */
function blockItems(): Map<string, { owner: string; fallback: string | null }> {
  const items = new Map<string, { owner: string; fallback: string | null }>()
  for (const pack of Object.values(THEME_ELEMENT_PACKS)) for (const item of pack.pack) if (item.block) items.set(item.block, { owner: pack.label, fallback: item.fallback })
  return items
}

export interface PackChange {
  /** The block type that was placed. */
  type: string
  /** The theme that owns it. */
  owner: string
  /** The block it became, or null when it stays as it is (no plain match). */
  fallback: string | null
}

/**
 * Swap a document's theme-only pieces to their fallbacks for a switch to `toTheme`. A piece the new theme owns is kept;
 * a piece with a block fallback becomes that block (its id and every prop the fallback also has carry over, the rest come
 * from the fallback's defaults); a piece with no fallback stays as it is. Returns the new document and what changed, so
 * the editor can list it. `defaults` reads a block type's default props (the editor passes its config).
 */
export function swapPackItems<D extends { content: unknown[] }>(doc: D, toTheme: string, defaults: (type: string) => { props: Record<string, unknown>; keys: readonly string[] } | null): { doc: D; changes: PackChange[] } {
  const items = blockItems()
  const own = new Set(elementPackFor(toTheme)?.pack.map((i) => i.block).filter(Boolean))
  const changes: PackChange[] = []
  const visit = (blocks: unknown[]): unknown[] =>
    blocks.map((block) => {
      if (!isBlock(block)) return block
      const props = Object.fromEntries(Object.entries(block.props).map(([k, v]) => [k, Array.isArray(v) && v.some(isBlock) ? visit(v) : v]))
      const item = items.get(block.type)
      if (!item || own.has(block.type)) return { ...block, props }
      const target = item.fallback ? defaults(item.fallback) : null
      changes.push({ type: block.type, owner: item.owner, fallback: target ? item.fallback : null })
      if (!target || !item.fallback) return { ...block, props }
      const kept = Object.fromEntries(Object.entries(props).filter(([k]) => k === 'id' || target.keys.includes(k)))
      return { type: item.fallback, props: { ...target.props, ...kept } }
    })
  return { doc: { ...doc, content: visit(doc.content) }, changes }
}

/** The changes as one line for the editor ("2 Wildheart pieces changed: Ornament became Divider; Sky map stays as it is"). */
export function packChangeLine(changes: readonly PackChange[], label: (type: string) => string): string {
  if (!changes.length) return ''
  const owner = changes[0].owner
  const parts = changes.map((c) => (c.fallback ? `${label(c.type)} became ${label(c.fallback)}` : `${label(c.type)} stays as it is`))
  return `${changes.length} ${owner} ${changes.length === 1 ? 'piece' : 'pieces'} changed: ${parts.join('; ')}`
}
