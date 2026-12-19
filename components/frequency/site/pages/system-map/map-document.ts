import 'server-only'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import graph from './graph.json'
import icons from './icons.json'

// Only the gated server page calls this. The file paths are literal so Next can
// trace the assets in the route bundle. No public map HTML or separate client fetch for the graph.
async function assemble() {
  const here = join(process.cwd(), 'components/frequency/site/pages/system-map')
  const [template, engine, style, colors, themes, motion, display, body, italic] = await Promise.all([
    readFile(join(here, 'document.html'), 'utf8'),
    readFile(join(here, 'map.js'), 'utf8'),
    readFile(join(here, 'map.css'), 'utf8'),
    readFile(join(process.cwd(), 'design_handoff/frequency/tokens/colors.css'), 'utf8'),
    readFile(join(process.cwd(), 'design_handoff/frequency/tokens/themes.css'), 'utf8'),
    readFile(join(process.cwd(), 'design_handoff/frequency/tokens/space-motion.css'), 'utf8'),
    readFile(join(process.cwd(), 'app/fonts/unbounded/unbounded.woff2'), 'base64'),
    readFile(join(process.cwd(), 'app/fonts/hanken-grotesk/hanken-grotesk.woff2'), 'base64'),
    readFile(join(process.cwd(), 'app/fonts/instrument-serif/instrument-serif-italic.woff2'), 'base64'),
  ])

  const font = (name: string, bytes: string, weight: string, style = 'normal') =>
    `@font-face{font-family:${name};src:url(data:font/woff2;base64,${bytes}) format("woff2");font-weight:${weight};font-style:${style};font-display:swap}`
  const json = (x: unknown) => JSON.stringify(x).replaceAll('<', '\\u003c')
  const parts: Record<string, string> = {
    // Use the same public image as the site header. The absolute URL also works in exported HTML.
    logo: 'https://frequencylocal.com/brand/frequency/frequency-wordmark.png',
    FONT: [font('Unbounded', display, '200 900'), font('Hanken', body, '100 900'), font('Instrument', italic, '400', 'italic')].join('\n'),
    STYLE: [colors, themes, motion, style].join('\n'),
    DATA: `const DATA=${json(graph)},ICONS=${json(icons)};`,
    JS: engine,
  }
  return template.replace(/%%(\w+)%%/g, (_, key: string) => {
    if (!(key in parts)) throw new Error('Unknown map template slot ' + key)
    return parts[key]
  })
}

let documentCache: string | undefined

export async function mapDocument() {
  if (process.env.NODE_ENV !== 'production') return assemble()
  return (documentCache ??= await assemble())
}
