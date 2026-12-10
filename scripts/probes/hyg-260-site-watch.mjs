// HYG-260 (OPS-SW-1): the site watches itself. Fails unless the daily Site Watch job is scheduled and
// heartbeat-wrapped, reads every source the owner asked for (GA4, Ads cost, Search Console, page speed,
// email, payments, crons, queue, live self-check), applies the sitemap resubmit fix, keeps its findings
// in a table with a migration, and Vera can answer from it.
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const vercel = read('vercel.json')
if (!/"\/api\/cron\/site-watch"/.test(vercel)) bad.push('vercel.json does not schedule /api/cron/site-watch')
const route = read('app/api/cron/site-watch/route.ts')
if (!route.includes("withCronHeartbeat('site-watch'")) bad.push('the site-watch route is not heartbeat-wrapped')
if (!route.includes("envFlag('SITE_WATCH_ENABLED')")) bad.push('the site-watch route has no SITE_WATCH_ENABLED switch')
const rules = read('lib/site-watch/rules.ts')
for (const kind of ['ga.traffic_spike', 'ga.key_event_drop', 'ga.bot_share', 'ads.no_conversions', 'gsc.clicks_drop', 'gsc.sitemap_errors', 'vitals.poor', 'email.bounce_rate', 'email.complaints', 'stripe.failed_payments', 'cron.stale', 'queue.lag', 'uptime.down', 'security.headers']) {
  if (!rules.includes(`'${kind}'`)) bad.push(`rules.ts has no ${kind} rule`)
}
const google = read('lib/site-watch/google.ts')
if (!/googleJson\(`https:\/\/analyticsdata\.googleapis\.com\/v1beta\//.test(google) || !google.includes('searchAnalytics/query')) bad.push('google.ts does not read GA4 and Search Console')
if (!/method: 'PUT'/.test(google)) bad.push('google.ts cannot resubmit the sitemap')
if (!readdirSync('supabase/migrations').some((f) => /_site_watch\.sql$/.test(f))) bad.push('no site_watch migration')
if (!read('lib/ai/vera/admin-lookups.ts').includes('site_health')) bad.push('Vera cannot answer site_health')
if (!read('docs/RUNBOOKS.md').includes('## Site Watch')) bad.push('RUNBOOKS has no Site Watch gate')

if (bad.length) {
  console.error('HYG-260 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('HYG-260 ok: Site Watch reads every source daily, fixes the safe things and reports the rest')
