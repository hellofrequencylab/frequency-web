#!/usr/bin/env node
// pnpm audit:themes (LIVE-1850, rebuilt LIVE-3098, docs/THEME-COHESION.md): render every block on every registered theme with
// real content and the live sheets, then open each render in Chromium and measure what was actually drawn.
//
//   pnpm audit:themes                    render matrix + rendered checks at 1280 and 390 (Chromium)
//   pnpm audit:themes --no-browser       render matrix and advisory coverage only
//   pnpm audit:themes --strict           also fail on any rendered finding on a theme owners can pick
//   pnpm audit:themes --sheets           also shoot each block and write one contact sheet per palette category
//   --width=390                          shot width for --sheets (default 1280)
//   --theme=bold,wildheart               measure only these themes
//
// Output goes to .theme-audit/ (coverage.json, rendered.json, REPORT.md, <theme>/<category>.html, shots-<width>/,
// sheet-<category>.png). The themes come from the registry (lib/theme-audit/themes.ts); the old nine-theme selector baseline
// (docs/theme-cohesion-baseline.json) is reported against and never rewritten: a class count is not a rendered failure.
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const OUT = path.join(root, '.theme-audit')
const args = process.argv.slice(2)
const flag = (n) => args.includes(`--${n}`)
const width = Number((args.find((a) => a.startsWith('--width=')) ?? '--width=1280').split('=')[1])
const only = (args.find((a) => a.startsWith('--theme=')) ?? '').slice('--theme='.length).split(',').filter(Boolean)
const require = createRequire(path.join(root, 'package.json'))

fs.mkdirSync(OUT, { recursive: true })

// 0. The next/font face variables. next/font needs Next's compiler, so the render has none of the `--font-*` variables a site
//    root's font class sets; without them a theme's faces fall back and the default-font check would blame the theme. Each
//    one is declared here with its family name (the font is not downloaded: the check reads the computed family, not glyphs).
{
  const files = spawnSync('git', ['grep', '-l', "from 'next/font/google'", '--', 'app', 'components', 'lib'], { cwd: root, encoding: 'utf8' }).stdout.split('\n').filter(Boolean)
  const decl = new Map()
  for (const f of files) {
    const src = fs.readFileSync(path.join(root, f), 'utf8')
    for (const m of src.matchAll(/\b([A-Z][A-Za-z0-9_]+)\(\{[^}]*?variable:\s*'(--[\w-]+)'/g)) decl.set(m[2], `'${m[1].replace(/_/g, ' ')}'`)
  }
  fs.writeFileSync(path.join(OUT, 'font-vars.css'), `:root{${[...decl].map(([k, v]) => `${k}:${v}`).join(';')}}`)
}

// 1. The global Tailwind output, so shots look like the site. Skipped quietly if the toolchain is not resolvable.
try {
  const twDir = path.dirname(require.resolve('@tailwindcss/postcss'))
  const postcss = createRequire(path.join(twDir, 'x.js'))('postcss')
  const tw0 = await import(pathToFileURL(require.resolve('@tailwindcss/postcss')).href)
  const tw = tw0.default ?? tw0
  const src = fs.readFileSync(path.join(root, 'app/globals.css'), 'utf8')
  const r = await postcss([tw({ base: root })]).process(src, { from: path.join(root, 'app/globals.css') })
  fs.writeFileSync(path.join(OUT, 'global.css'), r.css)
} catch (e) {
  console.warn(`audit:themes: no global Tailwind CSS (${e.message}); shots will lack utility classes`)
}

// 2. Render matrix and advisory coverage. The one gate: no block throws on any theme.
const run = spawnSync('npx', ['vitest', 'run', '--config', 'scripts/theme-audit/vitest.config.ts'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, THEME_AUDIT_OUT: OUT },
})
const cov = fs.existsSync(path.join(OUT, 'coverage.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'coverage.json'), 'utf8')) : null
if (cov) {
  const lb = cov.legacyBaseline
  console.log(`audit:themes: ${Object.keys(cov.blocks).length} blocks x ${cov.themes.length} themes (${cov.themes.map((t) => t.id).join(', ')})`)
  console.log(`audit:themes: advisory class+attribute coverage: ${cov.holes.length} below ${cov.holeBelow}; against the old nine-theme baseline ${lb.fixed.length} gone, ${lb.added.length} new`)
}
if (run.status !== 0) process.exit(run.status ?? 1)

// 2b. What the browser drew. Every theme, every category, at a desktop and a phone width.
let rendered = null
if (!flag('no-browser')) {
  const { chromium } = require('playwright')
  const { measureRows, findingIds, summarize, fixtureEmpty } = await import(pathToFileURL(path.join(root, 'scripts/theme-audit/measure.mjs')).href)
  const themes = cov.themes.filter((t) => !only.length || only.includes(t.id))
  const browser = await chromium.launch()
  rendered = {}
  for (const w of [1280, 390]) {
    rendered[w] = {}
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } })
    const page = await ctx.newPage()
    for (const t of themes) {
      const dir = path.join(OUT, t.id)
      const res = (rendered[w][t.id] = {})
      for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html'))) {
        await page.goto(`file://${path.join(dir, f)}`, { waitUntil: 'load' })
        await page.addStyleTag({ content: '.audit-tag{position:static!important} *{animation:none!important;transition:none!important} .site-doc-section{opacity:1!important;transform:none!important}' })
        Object.assign(res, await page.evaluate(measureRows))
      }
    }
    await ctx.close()
  }
  await browser.close()
  const noData = themes.length > 1 ? fixtureEmpty(rendered) : []
  const ids = findingIds(rendered)
  const summary = summarize(rendered)
  fs.writeFileSync(path.join(OUT, 'rendered.json'), JSON.stringify({ themes: themes.map((t) => ({ id: t.id, offered: t.offered })), summary, fixtureEmpty: noData, findings: ids, rendered }, null, 1))
  const kinds = ['throws', 'empty', 'unstyled', 'overflow', 'default-font', 'low-contrast', 'default-control']
  const lines = [
    '# Block x theme rendered audit',
    '',
    `${Object.keys(cov.blocks).length} blocks on ${themes.length} themes at 1280 and 390. Each cell counts findings (a block can have several). Generated by \`pnpm audit:themes\` (LIVE-3098).`,
    '',
    `| Theme | Offered | Blocks with a finding | ${kinds.join(' | ')} |`,
    `|---|---|---|${kinds.map(() => '---').join('|')}|`,
    ...themes.map((t) => {
      const s0 = summary[t.id] ?? { blocks: 0 }
      return `| ${t.id} | ${t.offered ? 'yes' : 'private'} | ${s0.blocks} | ${kinds.map((k) => s0[k] ?? 0).join(' | ')} |`
    }),
    '',
    `Blocks that drew nothing on every theme (fixture or live-data limits, not a theme finding): ${noData.map((b) => `\`${b}\``).join(', ') || 'none'}.`,
    '',
    '## Findings',
    '',
    ...Object.entries(rendered).flatMap(([w, byTheme]) => Object.entries(byTheme).flatMap(([th, blocks]) => Object.entries(blocks).flatMap(([b, r]) => r.issues.map((i) => `- \`${b}\` on ${th} at ${w}: ${i.kind}, ${i.detail}`)))),
  ]
  fs.writeFileSync(path.join(OUT, 'REPORT.md'), lines.join('\n') + '\n')
  console.log(`audit:themes: rendered findings: ${ids.length} (see ${path.relative(root, OUT)}/REPORT.md)`)
  for (const t of themes) {
    const s0 = summary[t.id]
    console.log(`  ${t.id.padEnd(12)} ${t.offered ? '       ' : 'private'} ${s0 ? `${String(s0.blocks).padStart(3)} blocks: ${kinds.filter((k) => s0[k]).map((k) => `${k} ${s0[k]}`).join(', ')}` : 'clean'}`)
  }
  if (flag('strict')) {
    const offered = new Set(themes.filter((t) => t.offered).map((t) => t.id))
    const bad = ids.filter((id) => offered.has(id.split(' ')[0].split('@')[1]))
    if (bad.length) {
      console.error(`audit:themes --strict: ${bad.length} rendered findings on offered themes`)
      process.exit(1)
    }
  }
}

// 3. Contact sheets.
if (flag('sheets')) {
  const { chromium } = require('playwright')
  const THEMES = cov.themes.map((t) => t.id)
  const cats = [...new Set(Object.values(cov.blocks).map((b) => b.cat))]
  const browser = await chromium.launch()
  const shots = path.join(OUT, `shots-${width}`)
  const heights = {}
  await Promise.all(THEMES.map(async (t) => {
    const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage()
    for (const c of cats) {
      const f = path.join(OUT, t, `${c}.html`)
      if (!fs.existsSync(f)) continue
      await page.goto(`file://${f}`, { waitUntil: 'load' })
      await page.addStyleTag({ content: '.audit-tag{position:static!important} *{animation:none!important;transition:none!important} .site-doc-section{opacity:1!important;transform:none!important}' })
      for (const row of await page.locator('[data-block]').all()) {
        const b = await row.getAttribute('data-block')
        const box = await row.boundingBox()
        if (!box) continue
        fs.mkdirSync(path.join(shots, t), { recursive: true })
        try {
          await page.screenshot({ path: path.join(shots, t, `${b}.png`), clip: { x: 0, y: box.y, width, height: Math.min(Math.ceil(box.height), 1600) }, fullPage: true })
          ;(heights[b] ??= {})[t] = true
        } catch { /* a block that cannot be shot shows as "no render" on the sheet */ }
      }
    }
  }))
  const colw = width <= 480 ? 200 : 300
  for (const c of cats) {
    const names = Object.entries(cov.blocks).filter(([, b]) => b.cat === c).map(([n]) => n)
    const head = THEMES.map((t) => `<div>${t}</div>`).join('')
    const rows = names.map((b) => `<div class=r><div class=n>${b}</div>${THEMES.map((t) => {
      const p = path.join(shots, t, `${b}.png`)
      const v = cov.blocks[b].coverage[t]
      return `<div class=c><span class=l>${v == null ? 'n/a' : v}</span>${fs.existsSync(p) ? `<img src="file://${p}">` : '<i>no render</i>'}</div>`
    }).join('')}</div>`).join('')
    const html = `<style>body{margin:0;font:600 12px system-ui}.r{display:flex;border-bottom:2px solid #000}.c{width:${colw}px;border-right:1px solid #999;position:relative;overflow:hidden}.c img{width:${colw}px;display:block}.l{position:absolute;top:0;left:0;background:#000;color:#fff;padding:1px 4px;font-size:10px}.h{display:flex}.h div{width:${colw}px;padding:4px}.n{width:90px;padding:4px;word-break:break-all;background:#eef}i{padding:20px;display:block}</style><div class=h><div style="width:90px"></div>${head}</div>${rows}`
    const out = path.join(OUT, `sheet-${c}.html`)
    fs.writeFileSync(out, html)
    const page = await browser.newPage({ viewport: { width: 90 + colw * THEMES.length, height: 800 } })
    await page.goto(`file://${out}`)
    await page.screenshot({ path: path.join(OUT, `sheet-${c}.png`), fullPage: true })
    await page.close()
  }
  await browser.close()
  console.log(`audit:themes: ${cats.length} contact sheets in ${path.relative(root, OUT)}/sheet-*.png`)
}
