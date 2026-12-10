// SCAN-1616: a frequ.co short link opened by a link-preview fetcher (WhatsApp, iMessage, Slack) reaches the
// page in ONE hop. Before, the fetcher hopped frequ.co -> frequencylocal.com/q/<slug> -> the page, and
// WhatsApp showed no preview for frequ.co/post-your-event. Now the proxy answers the code route on frequ.co
// for a fetcher, and the code routes build their redirect on the app origin so it cannot loop back.
import { readFileSync } from 'node:fs'
const fail = (m) => { console.error(m); process.exit(1) }
const host = readFileSync('lib/sites/host.ts', 'utf8')
const proxy = readFileSync('proxy.ts', 'utf8')
const q = readFileSync('app/q/[slug]/route.ts', 'utf8')
const s = readFileSync('app/s/[slug]/route.ts', 'utf8')
if (!/if \(linkPreview\) return \{ kind: 'rewrite', pathname: path \}/.test(host)) fail('frequ.co does not answer a link-preview fetcher in one hop')
if (!/export function requestAppOrigin/.test(host)) fail('no requestAppOrigin helper')
if (!/linkPreview: isAutomatedRequest\(request\)/.test(proxy)) fail('proxy does not tell the short-link route a fetcher is asking')
for (const [name, src] of [['q', q], ['s', s]]) {
  if (!src.includes('requestAppOrigin(request.url)')) fail(`/${name} builds its redirect on the request origin (would loop on frequ.co)`)
}
console.log('ok')
