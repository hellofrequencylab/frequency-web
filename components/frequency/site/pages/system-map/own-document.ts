import 'server-only'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import icons from './icons.json'

// The system map's renderer, for a map a Space made in Mindmap Studio. The page holds no map: the Studio sends
// one in with postMessage, and sends it again after each change. It is framed in a sandbox with an opaque origin,
// so nothing written in a map can reach the member's session.
//
// Frequency's own map stays behind its gate. Its graph is never read here, and `forOwnMaps` drops the passages of
// map.js that describe Frequency (the text between the "own" marks) before the file is sent.

// In the document and not in a header: next.config.ts sends the site's own policy on every route and wins over a
// header set by one. A browser applies both, so this narrows the site's policy to a page that can load nothing.
export const OWN_MAP_POLICY =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; base-uri 'none'; form-action 'none'"

export function forOwnMaps(engine: string): string {
  const cut = engine.replace(/\/\*own:(.*?)\*\/[\s\S]*?\/\*:own\*\//g, '$1')
  if (cut.includes('/*own:') || cut.includes('/*:own*/')) throw new Error('Unbalanced own marks in map.js')
  return cut
}

const boot = `
let stop, last
addEventListener('message', (event) => {
  if (event.source !== parent || !event.data || !event.data.ownMap) return
  const kept = last && last.keep ? last.keep() : null
  if (stop) stop.abort()
  stop = new AbortController()
  const next = { ...event.data.ownMap }
  if (kept) { next.view = kept.view; next.prefs = { ...kept.prefs, theme: next.theme } } else next.prefs = { theme: next.theme }
  last = next
  document.title = next.name
  document.querySelector('.identity span').textContent = next.name
  draw(next, stop.signal)
})
parent.postMessage({ ownMapReady: true }, '*')
`

async function assemble() {
  const here = join(process.cwd(), 'components/frequency/site/pages/system-map')
  const [engine, style, colors, themes, motion, display, body, italic] = await Promise.all([
    readFile(join(here, 'map.js'), 'utf8'),
    readFile(join(here, 'map.css'), 'utf8'),
    readFile(join(process.cwd(), 'design_handoff/frequency/tokens/colors.css'), 'utf8'),
    readFile(join(process.cwd(), 'design_handoff/frequency/tokens/themes.css'), 'utf8'),
    readFile(join(process.cwd(), 'design_handoff/frequency/tokens/space-motion.css'), 'utf8'),
    readFile(join(process.cwd(), 'app/fonts/unbounded/unbounded.woff2'), 'base64'),
    readFile(join(process.cwd(), 'app/fonts/hanken-grotesk/hanken-grotesk.woff2'), 'base64'),
    readFile(join(process.cwd(), 'app/fonts/instrument-serif/instrument-serif-italic.woff2'), 'base64'),
  ])
  const font = (name: string, bytes: string, weight: string, slope = 'normal') =>
    `@font-face{font-family:${name};src:url(data:font/woff2;base64,${bytes}) format("woff2");font-weight:${weight};font-style:${slope};font-display:swap}`
  const faces = [font('Unbounded', display, '200 900'), font('Hanken', body, '100 900'), font('Instrument', italic, '400', 'italic')].join('\n')
  // Each redraw starts the renderer again, so the listeners of the one before it are let go through the signal.
  const listen = `const on=(target)=>new Proxy(target,{get:(t,k)=>k==='addEventListener'?(n,f)=>t.addEventListener(n,f,{signal}):typeof t[k]==='function'?t[k].bind(t):t[k],set:(t,k,v)=>{t[k]=v;return true}});`
  return `<!DOCTYPE html>
<html lang="en" data-design="frequency">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${OWN_MAP_POLICY}">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Map</title>
<meta name="robots" content="noindex,nofollow">
<style id="faces">${faces}</style>
<style>${[colors, themes, motion, style].join('\n')}</style>
</head>
<body class="night own-map" data-energy="flow" data-theme="stage">
<header class="top">
<div class="brandline"><button class="identity" data-do="home" title="Return to the full map"><img id="logo" alt=""><span></span></button></div>
<nav id="modes" aria-label="Choose a map style"></nav>
<div class="tools" id="tools"></div>
</header>
<main id="main"></main>
<div id="shade" hidden></div>
<aside id="panel" role="dialog" aria-modal="true" hidden></aside>
<div id="status" role="status" hidden></div>
<script id="seed" type="application/json">{}</script>
<script>
"use strict";
function draw(OWN_MAP, signal) {
const DATA = OWN_MAP.graph, ICONS = ${JSON.stringify(icons).replaceAll('<', '\\u003c')}, APP_INDEX = null;
${listen}
((document, window) => {
${forOwnMaps(engine)}
})(on(globalThis.document), on(globalThis.window))
}
${boot}
</script>
</body></html>`
}

let cached: Promise<string> | undefined
export function ownMapDocument(): Promise<string> {
  if (process.env.NODE_ENV !== 'production') return assemble()
  return (cached ??= assemble())
}
