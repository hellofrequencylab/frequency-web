// LIVE-1961: frequ.co is the short-link domain. frequ.co/<slug> hops to /q/<slug>, frequ.co/s/<code> to /s/<code>,
// and new short links are minted on frequ.co in production.
import { readFileSync } from 'node:fs'
const host = readFileSync('lib/sites/host.ts', 'utf8')
const links = readFileSync('lib/qr/links.ts', 'utf8')
const share = readFileSync('lib/share/short-link.ts', 'utf8')
const fail = (m) => { console.error(m); process.exit(1) }
if (!host.includes("SHORT_LINK_HOST = 'frequ.co'")) fail('lib/sites/host.ts has no frequ.co short-link host')
if (!/if \(isShortLinkHost\(h\)\) return shortLinkHostRoute/.test(host)) fail('routeSiteHost does not route frequ.co first')
if (!links.includes('SHORT_LINK_ORIGIN')) fail('shortLinkUrl does not mint frequ.co links')
if (!share.includes('SHORT_LINK_ORIGIN')) fail('shortLinkFor does not mint frequ.co share links')
console.log('ok')
