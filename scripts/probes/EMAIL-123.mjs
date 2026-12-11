// EMAIL-123: an html-only email reply (Apple Mail, 2026-12-10) was recorded and forwarded as its raw markup,
// so the agent's inbox and the Conversations bubble showed html source plus our quoted template's <style>.
// Consequence probed: the parser and the body heal read html through inboundBodyText (readable text, quoted
// trail cut) and never fall back to raw html; the Conversations read model converts a stored markup body;
// the unit test that pins the Apple Mail shape exists.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const inbound = read('lib/comms/inbound.ts')
if (/data\.text \?\? root\.text \?\? data\.html/.test(inbound)) bad.push('parser still falls back to raw html as text')
if (/const body = text \?\? html/.test(inbound)) bad.push('body heal still stores raw html as body')
if ((inbound.match(/inboundBodyText\(/g) ?? []).length < 3) bad.push('parser + heal do not both read inboundBodyText')
const helper = read('lib/comms/inbound-html.ts')
if (!helper.includes('export function inboundHtmlToText') || !/blockquote/.test(helper)) bad.push('inboundHtmlToText missing or does not cut the quoted trail')
const ws = read('lib/comms/workspace.ts')
if ((ws.match(/looksLikeHtml\(/g) ?? []).length < 2) bad.push('Conversations thread + snippet do not convert a stored markup body')
if (!existsSync(new URL('../../lib/comms/inbound-html.test.ts', import.meta.url))) bad.push('inbound-html.test.ts missing')

if (bad.length) {
  console.error('EMAIL-123 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('EMAIL-123 PASS')
