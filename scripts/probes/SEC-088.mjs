// SEC-088: three app redirects check where they send people (Aikido 1597246484/88/90/93). Static
// reads of the wiring, then the two guard tests run for behaviour.
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const fail = (m) => { console.error(`SEC-088: ${m}`); process.exit(1) }

const photo = read('app/api/post-photo/[...path]/route.ts')
if (!/storageRedirectTarget\(signed\.signedUrl/.test(photo)) fail('post-photo route does not check the signed URL host before redirecting')
if (/NextResponse\.redirect\(signed\.signedUrl/.test(photo)) fail('post-photo route still redirects to the raw signed URL')
const path = read('lib/feed/post-photo-path.ts')
if (!/const SAFE_PART = \/\^\[A-Za-z0-9\]/.test(path)) fail('post photo path parts are not allow-listed')
const pay = read('app/(main)/orders/pay/[orderId]/actions.ts')
if (!/paymentRedirectTarget\(result\.url\)/.test(pay) || /redirect\(result\.url\)/.test(pay)) fail('pay action redirects without the gateway allow-list')
const finish = read('app/finish/[feature]/route.ts')
if (!/safeNextPath\(featureEntry\(feature\)\.href\)/.test(finish)) fail('finish route does not hold the builder page to a same-site path')

try {
  execFileSync('npx', ['vitest', 'run', 'lib/feed/post-photo-path.test.ts', 'lib/commerce/pay-redirect.test.ts'], { stdio: 'pipe' })
} catch (e) {
  fail(`guard tests failed\n${String(e.stdout ?? '')}${String(e.stderr ?? '')}`)
}
console.log('SEC-088: photo, pay and finish redirects are checked')
