import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildBirthRecord } from '@/lib/astrology/birth-input'
import { parseBirthSky } from '@/lib/astrology/sky-data'
import { oneskyReading } from '@/lib/onesky/reading'
import { ReportEditor } from './report-editor'

// PRINT IN ONE REAL BROWSER ENGINE. Opt-in: it runs only when ONESKY_PRINT_CHROMIUM names a Chromium that is
// already installed, for example Playwright's chrome-headless-shell. It never downloads a browser.
//
// What is real: the report markup, components/onesky/report.css, the theme tokens from app/globals.css, and
// Chromium's own print layout and PDF writer. What is a stand-in: the page around the report, and four utility
// classes that the app's Tailwind build would normally supply. This is not a substitute for printing from two
// browsers by hand.
const chromiumPath = process.env.ONESKY_PRINT_CHROMIUM

const root = process.cwd()
const globals = readFileSync(join(root, 'app', 'globals.css'), 'utf8')
const reportCss = readFileSync(join(root, 'components', 'onesky', 'report.css'), 'utf8')
const block = (start: string) => {
  const from = globals.indexOf('\n' + start + ' {')
  return globals.slice(from, globals.indexOf('\n}', from) + 2)
}
const tokens = block(':root') + block('.dark')
const utilities = '.bg-surface{background-color:var(--color-surface)}.text-muted{color:var(--color-text-muted)}.text-text{color:var(--color-text)}.border-border{border:1px solid var(--color-border)}body{background:var(--color-canvas);color:var(--color-text)}'
const tokenRule = /\n\s*\/\*[^\n]*\n\s*\.os-paper\{--[^}]+\}/

function reading(timed: boolean) {
  const built = buildBirthRecord({ date: '1972-11-03', ...(timed && { time: '23:10', place: { label: 'Lisbon', lat: 38.7223, lng: -9.1393 } }) })
  if ('error' in built) throw new Error(built.error)
  return oneskyReading('1972-11-03', parseBirthSky(built.record.birth_sky))!
}
const page = (theme: string, css: string, timed = true) => `<!doctype html><html lang="en" class="${theme}"><head><meta charset="utf-8">
<title>OneSky · Client reports</title><style>${tokens}${utilities}${css}</style></head>
<body><div id="shell"><nav id="chrome">Space apps</nav><main><section class="os-client"><div class="os-bar"><strong>Report preview</strong><button type="button">Clear session</button></div>
${renderToStaticMarkup(<ReportEditor reading={reading(timed)} />)}</section></main></div></body></html>`

// Runs inside the page. Colors are read back through a canvas so every CSS color format resolves to sRGB.
function inspect() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const rgba = (color: string) => {
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = '#000'
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 1, 1)
    return [...ctx.getImageData(0, 0, 1, 1).data]
  }
  const luminance = (color: string) => {
    const [r, g, b] = rgba(color).map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contrast = (a: string, b: string) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
  const style = (selector: string) => getComputedStyle(document.querySelector(selector)!)
  const paper = document.querySelector('.os-paper')!
  const captions = [...paper.querySelectorAll('figcaption')].map(caption =>
    contrast(getComputedStyle(caption.querySelector('p')!).color, getComputedStyle(caption).backgroundColor))
  const chartText = [...paper.querySelectorAll('svg text')].filter(t => getComputedStyle(t).display !== 'none')
    .map(t => contrast(getComputedStyle(t).fill, '#fff'))
  const darkPanels = [...paper.querySelectorAll<SVGGraphicsElement>('svg circle, svg path, svg rect, svg polygon')].filter(shape => {
    const fill = getComputedStyle(shape).fill
    if (fill === 'none' || rgba(fill)[3] === 0) return false
    const box = shape.getBBox()
    return box.width * box.height > 900 && luminance(fill) < 0.4
  }).length
  const degrees = [...paper.querySelectorAll('svg text')].filter(t => t.textContent!.includes('°'))
  return {
    chrome: style('#chrome').display, controls: style('.os-controls').display, bar: style('.os-bar').display, article: style('.os-paper').display,
    background: [rgba(style('body').backgroundColor), rgba(style('.os-paper').backgroundColor)],
    ink: [...new Set([...paper.querySelectorAll('p,h2,h3,h4')].map(el => rgba(getComputedStyle(el).color).join()))],
    captions, minChartText: Math.min(...chartText), chartTexts: chartText.length, darkPanels,
    degreesShown: degrees.filter(t => getComputedStyle(t).display !== 'none').length, degrees: degrees.length,
    overflow: paper.scrollWidth - paper.clientWidth,
    buttonsInFigures: [...paper.querySelectorAll('figure button')].filter(b => getComputedStyle(b).display !== 'none').length,
  }
}

// TIME LIMITS. On a busy machine this file once failed as a whole suite, with every test skipped. The cause
// was the clock, not the report: starting Chromium took longer than the 120 seconds the start-up step was
// given (reproduced by starting the same browser 125 seconds late). A slow start is not a print failure, so
// the limits below are long. They bound waiting only. No assertion depends on them.
const START_MS = 600_000 // loading Playwright and starting the one browser this file shares
const PAGE_MS = 240_000 // one page step: load the report, switch to print, write the PDF
const TEST_MS = 600_000 // one test, which prints once or twice

describe.skipIf(!chromiumPath)('printing the report in Chromium', () => {
  type Browser = import('@playwright/test').Browser
  let browser: Browser
  let starting: Promise<Browser> | undefined
  beforeAll(async () => {
    const { chromium } = await import('@playwright/test')
    // Playwright's own start limit is off: the limit on this step is the only clock. The browser talks
    // to Playwright over a pipe, so no port is opened and a second run cannot collide with this one.
    starting = chromium.launch({ executablePath: chromiumPath, timeout: 0 })
    browser = await starting
  }, START_MS)
  // If the start-up step gave up while Chromium was still starting, wait a little for it and close it,
  // so a failed run leaves no browser behind.
  afterAll(async () => {
    const started = await Promise.race([
      starting?.catch(() => undefined),
      new Promise<undefined>(done => setTimeout(() => done(undefined), 20_000)),
    ])
    await started?.close()
  }, 60_000)

  async function printed(theme: string, css = reportCss, timed = true) {
    const tab = await browser.newPage()
    try {
      tab.setDefaultTimeout(PAGE_MS)
      tab.setDefaultNavigationTimeout(PAGE_MS)
      await tab.setContent(page(theme, css, timed))
      const screen = await tab.evaluate(inspect)
      await tab.emulateMedia({ media: 'print' })
      const print = await tab.evaluate(inspect)
      const pdf = await tab.pdf({ format: 'Letter', printBackground: true, tagged: true })
      return { screen, print, pdf }
    } finally {
      // A page left open by a failed step would slow every later test in the shared browser.
      await tab.close().catch(() => {})
    }
  }

  it.each(['', 'dark'])('prints only the report, as dark ink on white, in the "%s" theme', async theme => {
    const { screen, print, pdf } = await printed(theme)
    // On screen the controls and the page around the report are there.
    expect([screen.chrome, screen.controls, screen.bar]).not.toContain('none')
    expect([print.chrome, print.controls, print.bar]).toEqual(['none', 'none', 'none'])
    expect(print.article).toBe('block')
    expect(print.background).toEqual([[255, 255, 255, 255], [255, 255, 255, 255]])
    expect(print.ink).toEqual(['0,0,0,255'])
    // Chart captions, chart labels and chart panels stay readable on paper.
    expect(print.captions).toHaveLength(2)
    for (const ratio of print.captions) expect(ratio).toBeGreaterThanOrEqual(7)
    expect(print.chartTexts).toBeGreaterThan(20)
    expect(print.minChartText).toBeGreaterThanOrEqual(4.5)
    expect(print.darkPanels).toBe(0)
    expect(print.overflow).toBeLessThanOrEqual(0)
    expect(print.buttonsInFigures).toBe(0)
    // Chromium writes a tagged PDF, so the headings and text reach a screen reader.
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    expect(pdf.includes('StructTreeRoot')).toBe(true)
    expect(pdf.length).toBeGreaterThan(20_000)
  }, TEST_MS)

  it('without the print colors, a dark theme prints black captions on dark panels', async () => {
    expect(tokenRule.test(reportCss)).toBe(true)
    const { print } = await printed('dark', reportCss.replace(tokenRule, ''))
    expect(Math.max(...print.captions)).toBeLessThan(1.5)
    expect(print.darkPanels).toBeGreaterThan(0)
  }, TEST_MS)

  it('a date-only wheel shows no degree labels on screen or on paper, and a timed wheel keeps them', async () => {
    const dateOnly = await printed('', reportCss, false)
    for (const view of [dateOnly.screen, dateOnly.print]) {
      expect(view.degrees).toBeGreaterThan(5)
      expect(view.degreesShown).toBe(0)
    }
    const timed = await printed('')
    expect(timed.print.degreesShown).toBe(timed.print.degrees)
    expect(timed.print.degrees).toBeGreaterThan(5)
  }, TEST_MS)
})
