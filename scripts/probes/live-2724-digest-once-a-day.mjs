// LIVE-2724. The morning Today digest goes out once a day per person even with LIFECYCLE_CAP_ENABLED off.
// With the cap off reserveLifecycleSend writes nothing, so the only thing that can stop a second cron fire on the
// same day is the queue's unique dedupe_key index. The digest email must carry the day key into the queue, stop
// (before the push) when the queue says it already holds that key, and enqueueEmail must hand that answer back.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-2724: ${m}`); process.exit(1) }
const digest = readFileSync('lib/work/today-digest.ts', 'utf8')
const email = readFileSync('lib/email.ts', 'utf8')

const at = digest.indexOf('async function sendOne(')
if (at < 0) fail('sendOne is gone from lib/work/today-digest.ts, so nothing here can say how the digest is sent')
const body = digest.slice(at, digest.indexOf('\n}\n', at))
if (!/enqueueEmail\([\s\S]*?\},\s*\{\s*dedupeKey:\s*capKey\s*\}\)/.test(body)) fail('the digest email is queued without the day key, so a second fire the same day sends it again while the lifecycle cap is off')
if (!/if\s*\(!\s*queued\.enqueued\)\s*return\s*'quiet'/.test(body)) fail('the digest ignores the queue saying it already holds today\'s email, so the push still goes out twice')
if (body.indexOf('dedupeKey: capKey') > body.indexOf("routeNotification('today.digest'")) fail('the push is routed before the email claims the day, so a repeat fire still pushes again')
if (!/export async function enqueueEmail\([\s\S]*?\):\s*Promise<\{\s*enqueued:\s*boolean\s*\}>/.test(email)) fail('enqueueEmail returns nothing, so no caller can tell a repeat from a send')
console.log('LIVE-2724: the digest email claims the day in the queue and a repeat fire stops before the push')
