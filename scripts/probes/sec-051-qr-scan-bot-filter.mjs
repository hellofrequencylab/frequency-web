// SEC-051: GET /q/<slug> still redirects every request, but a machine is never counted. A HEAD probe,
// a browser prefetch, an empty user agent, or a bot / preview / scripted client used to write a
// qr_scans row and bump scan_count (a link checker made 1,482 fake scans in one day).
// Fails while the scan log runs for every request, or the filter lets a known machine through.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const route = read('app/q/[slug]/route.ts')

if (!/import \{ isAutomatedRequest \} from '@\/lib\/http\/bot-ua'/.test(route)) bad.push('the /q route never asks whether the request is a machine')
const gate = route.indexOf('const automated = isAutomatedRequest(request)')
const guard = route.indexOf('if (!automated) {')
const rpc = route.indexOf(".rpc('record_qr_scan'")
const tracked = route.indexOf("track('qr.scanned'")
if (gate < 0 || guard < gate || rpc < guard || tracked < guard) bad.push('record_qr_scan and qr.scanned run before (or without) the machine check')
// 2026-12-21: Daniel approved this one change. A scan no longer records Hunt progress by itself; the member is
// asked first (lib/qr/scan-ask.ts). So the route may record a member's scan only behind `mayAttribute`, which is
// false for a machine, and may send only a person to the question.
if (!/const mayAttribute = !automated && scanConsent\(request\.headers\)/.test(route)) bad.push('the consent gate no longer rules out a machine')
const records = route.match(/recordMemberScan\(|recordEngagementEvent\(/g) ?? []
if (records.length !== 1 || !/if \(profileId && mayAttribute && [^\n]*\) void recordMemberScan\(/.test(route)) bad.push('a machine still drives QR challenge progress')
const asks = route.match(/confirmPath\(slug/g) ?? []
if (asks.length !== 2 || !/if \(profileId && !automated && !asked && [^\n]*return to\(confirmPath\(slug, medium\)\)/.test(route) || !/automated \|\| asked \? [^\n]*: confirmPath\(slug, medium\)/.test(route)) bad.push('a machine can be sent to the check-in question')
if ((route.match(/\.rpc\('record_qr_scan'/g) ?? []).length !== 1) bad.push('more than one scan write in the route')

let mod = null
if (existsSync('lib/http/bot-ua.ts')) mod = await import('../../lib/http/bot-ua.ts')
if (!mod) bad.push('lib/http/bot-ua.ts is missing')
else {
  const req = (ua, method = 'GET', extra = {}) =>
    new Request('https://example.test/q/x', { method, headers: { ...(ua === null ? {} : { 'user-agent': ua }), ...extra } })
  const machines = [
    ['HEAD from a phone', req('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1', 'HEAD')],
    ['empty user agent', req(null)],
    ['blank user agent', req('   ')],
    ['curl', req('curl/8.5.0')],
    ['wget', req('Wget/1.21.4')],
    ['python-requests', req('python-requests/2.32.3')],
    ['Googlebot', req('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)')],
    ['a link checker', req('W3C-checklink/5.0.0 libwww-perl/6.77')],
    ['facebookexternalhit', req('facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)')],
    ['Slackbot', req('Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)')],
    ['Headless Chrome', req('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/131.0.0.0 Safari/537.36')],
    ['a preview fetcher', req('Mozilla/5.0 (compatible; Discordbot/2.0)')],
    ['a crawler', req('Mozilla/5.0 (compatible; SemrushCrawler)')],
    ['a spider', req('Baiduspider/2.0')],
    ['a browser prefetch', req('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36', 'GET', { 'sec-purpose': 'prefetch' })],
  ]
  for (const [name, r] of machines) if (!mod.isAutomatedRequest(r)) bad.push(`${name} still counts as a scan`)
  const people = [
    ['iPhone Safari', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'],
    ['Android Chrome', 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'],
    ['a Cubot phone', 'Mozilla/5.0 (Linux; Android 12; CUBOT KINGKONG 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36'],
    ['Instagram in-app', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.0'],
  ]
  for (const [name, ua] of people) if (mod.isAutomatedRequest(req(ua))) bad.push(`${name} is wrongly treated as a machine`)
}

if (bad.length) {
  console.error('SEC-051: ' + bad.join('; '))
  process.exit(1)
}
console.log('SEC-051: /q redirects every request but logs only people: HEAD, prefetch, empty and bot user agents are skipped')
