// Render matrix for `pnpm audit:themes` (LIVE-1850, rebuilt LIVE-3098). Not a *.test.tsx on purpose: the normal suite must
// not render every block on every theme. scripts/theme-audit.mjs runs it through scripts/theme-audit/vitest.config.ts.
//
// For EVERY site theme the registry knows (lib/theme-audit/themes.ts: SITE_THEME_DEFS, never a hand list) it renders every
// block in the page-editor config with the real-content fixture, inside the same root the live site gives it
// (components/sites/site-chrome.tsx: data-house-site, data-house-theme, data-th, data-season, data-scheme, and the
// websiteThemeVars), with the same sheets site-page.tsx sends:
//   · the skin sheet siteSkinCss(skin), which the live root and the editor canvas both read (HOUSE_CSS included);
//   · WEBSITE_TOKEN_CSS on a skinned site, FREQUENCY_PAGE_CSS on the house look;
//   · per block, NETWORK_BLOCK_CSS when a non-Network site carries a Network block, and contractSkinCss for a foreign family;
//   · whatever the block renders inline (the role sheet, a section's custom rules), which stays in its markup.
// It writes one HTML file per theme and palette category (scripts/theme-audit.mjs opens these in Chromium and measures the
// rendered failures), plus coverage.json. The class-share coverage is ADVISORY now: it counts class AND data-attribute hooks
// over every sheet above, and the old nine-theme baseline (docs/theme-cohesion-baseline.json) is reported against, never
// rewritten from here. The one gate in this file: no block may throw on any theme.
import fs from 'node:fs'
import { it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { config } from '@/lib/page-editor/config'
import { WebsiteDocument } from '@/components/sites/website-document'
import { websiteThemeVars, WEBSITE_TOKEN_CSS } from '@/lib/sites/editor/theme'
import { FREQUENCY_PAGE_CSS } from '@/components/sites/frequency-page-css'
import { NETWORK_BLOCK_CSS, docHasNetworkBlocks } from '@/components/sites/network-css'
import { siteSkinCss, SITE_SKIN_NAMES, type SiteSkinName } from '@/components/sites/site-skin-css'
import { contractSkinCss } from '@/components/sites/contract-skin-css'
import { SKIN_FAMILIES, isForeignFamily, skinFamiliesIn } from '@/lib/sites/skin-family'
import { auditLive, realContentProps } from '@/lib/theme-audit/fixture'
import { AUDIT_THEMES } from '@/lib/theme-audit/themes'
import { HOLE_BELOW, compareToBaseline, coverageOf, holeId, hooksOf, inlineCss, selectorHooks } from '@/lib/theme-audit/coverage'

const live = auditLive(new Date('2026-07-01'))
const links = { origin: 'https://frequency.example', slug: 'demo', siteBase: '', pages: ['home'], contactHref: null, bookHref: null, email: null }
const review = (id: string, rating: number, body: string, name: string) => ({ id, rating, body, createdAt: '2026-06-01T10:00:00Z', author: { displayName: name, avatarUrl: null }, response: null })
const reviews = [review('r1', 5, 'I came alone and left with three friends.', 'Maya'), review('r2', 4, 'Unhurried, warm, and the tea is good.', 'Jo')]
const meta = {
  space: {
    name: 'Demo Space',
    faqs: [{ id: 'q', question: 'Can I come alone?', answer: 'Yes. Most people do.' }],
    reviews: { average: 4.5, count: 2, latest: reviews, all: reviews, distribution: { 5: 1, 4: 1, 3: 0, 2: 0, 1: 0 } },
  },
}

const OUT = process.env.THEME_AUDIT_OUT ?? '.theme-audit'
const BASELINE = 'docs/theme-cohesion-baseline.json'

function read(p: string): string {
  try {
    return fs.readFileSync(p, 'utf8')
  } catch {
    return ''
  }
}

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

it('renders every block on every registered theme with the live sheets, and no block throws', () => {
  const cats = config.categories as Record<string, { components: string[] }>
  const catOf: Record<string, string> = {}
  for (const [k, c] of Object.entries(cats)) for (const t of c.components) catOf[t] = k
  const global = read(`${OUT}/global.css`)
  const base = ['core.css', '../frequency.css', 'kit-site.css', 'site-blocks.css'].map((f) => read(`app/themes/frequency/${f}`)).join('\n')
  const fontVars = read(`${OUT}/font-vars.css`)

  for (const t of AUDIT_THEMES) if (t.skin) expect(SITE_SKIN_NAMES, `${t.id} has no skin sheet`).toContain(t.skin)

  // The page-level sheets each theme wears, as site-page.tsx sends them.
  const pageCss = (skin: string | null) => `${siteSkinCss((skin ?? undefined) as SiteSkinName | undefined)}\n${skin ? WEBSITE_TOKEN_CSS : FREQUENCY_PAGE_CSS}`
  // The hooks some theme styles, over every page sheet, every contract family and the Network island.
  const familySheets = contractSkinCss(SKIN_FAMILIES)
  const themed = new Set([...AUDIT_THEMES.flatMap((t) => [...selectorHooks(pageCss(t.skin))]), ...selectorHooks(familySheets), ...selectorHooks(NETWORK_BLOCK_CSS)])

  const blocks: Record<string, { cat: string; coverage: Record<string, number | null>; errors: Record<string, string> }> = {}
  for (const t of AUDIT_THEMES) {
    const sheet = pageCss(t.skin)
    const ownPage = selectorHooks(sheet)
    const sections: Record<string, string[]> = {}
    for (const [type, comp] of Object.entries(config.components)) {
      const doc = { root: {}, content: [{ type, props: realContentProps(comp as never, `b-${type}`) }] }
      let html = ''
      let err = ''
      try {
        html = renderToStaticMarkup(<WebsiteDocument doc={doc as never} theme={t.ed as never} config={config as never} live={live as never} links={links as never} origin={links.origin} title="Home" metadata={meta as never} />)
      } catch (e) {
        err = String((e as Error)?.message ?? e).slice(0, 160)
      }
      // Per block, the sheets site-page.tsx adds for what the page carries.
      const foreign = [...skinFamiliesIn(doc)].filter((f) => isForeignFamily(f, t.id))
      const rowCss = `${t.id !== 'network' && docHasNetworkBlocks(doc) ? NETWORK_BLOCK_CSS : ''}\n${foreign.length ? contractSkinCss(foreign) : ''}`
      const cat = catOf[type] ?? 'none'
      ;(sections[cat] ??= []).push(`<div class="audit-row" data-block="${type}"><div class="audit-tag">${type}${err ? ` - ERROR ${esc(err)}` : ''}</div>${rowCss.trim() ? `<style>${rowCss}</style>` : ''}${html}</div>`)
      const row = (blocks[type] ??= { cat, coverage: {}, errors: {} })
      const own = new Set([...ownPage, ...selectorHooks(rowCss), ...selectorHooks(inlineCss(html))])
      row.coverage[t.id] = html ? coverageOf(hooksOf(html), themed, own) : null
      if (err) row.errors[t.id] = err
    }
    const vars = Object.entries(websiteThemeVars(t.ed as never, null, new Date('2026-07-01'))).map(([k, v]) => `${k}:${v}`).join(';')
    const rootAttrs = [
      'data-site-root=""',
      'data-house-site=""',
      'data-house-fonts="theme"',
      t.skin ? `data-house-theme="${t.skin}"` : '',
      t.register ? `data-th="${t.register}"` : '',
      t.id === 'network' || t.id === 'network-kit' ? 'data-scheme="marigold"' : 'data-season="summer"',
      t.id === 'wildheart' ? 'data-sign="leo"' : '',
    ].filter(Boolean).join(' ')
    const outer = t.skin ? `data-website-theme="${t.ed}" style="${esc(vars)}"` : ''
    const css = `${fontVars}\n${global}\n${base}\n${sheet}\n.audit-tag{font:600 12px/1 monospace;background:#222;color:#fff;padding:6px 10px;position:sticky;top:0;z-index:5}.audit-row{border-bottom:3px solid #f0f;min-height:40px}`
    fs.mkdirSync(`${OUT}/${t.id}`, { recursive: true })
    for (const [cat, rows] of Object.entries(sections)) {
      fs.writeFileSync(`${OUT}/${t.id}/${cat}.html`, `<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><style>${css}</style></head><body style="margin:0"><div ${outer}><div ${rootAttrs} class="hs-root audit-root">${rows.join('\n')}</div></div></body></html>`)
    }
  }

  const ids = AUDIT_THEMES.map((t) => t.id)
  const holes = Object.entries(blocks)
    .flatMap(([b, r]) => ids.filter((id) => r.coverage[id] != null && r.coverage[id]! < HOLE_BELOW).map((id) => holeId(b, id)))
    .sort()
  const errors = Object.entries(blocks).flatMap(([b, r]) => Object.keys(r.errors).map((id) => holeId(b, id)))
  const stored = JSON.parse(read(BASELINE) || '{"holes":[]}') as { holes: string[] }
  const legacy = new Set(stored.holes.map((h) => h.split('@')[1]))
  const diff = compareToBaseline(stored.holes, holes.filter((h) => legacy.has(h.split('@')[1])))
  fs.writeFileSync(
    `${OUT}/coverage.json`,
    JSON.stringify({ themes: AUDIT_THEMES, holeBelow: HOLE_BELOW, advisory: true, blocks, holes, errors, legacyBaseline: { ...diff, themes: [...legacy] } }, null, 1),
  )
  expect(errors, 'blocks that throw on a theme').toEqual([])
}, 600_000)
