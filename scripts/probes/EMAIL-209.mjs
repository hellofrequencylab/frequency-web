// EMAIL-209: the old Space Email page's lists and panels are deleted (Home, Tell Vera, voice, Moments, Emails list and
// row menu, Audiences and the rule editor, Results, outcomes, deliverability, recent sends, Settings, the off switch,
// the opted-out list). The Email app draws each of them, and the Space email policy still states the limits the code
// enforces, now that the complaint ceiling lives in the app (lib/spaces/email-health-core.ts).
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-209: ${m}`)
  process.exit(1)
}
const OLD = 'components/spaces/email/'
const gone = ['analytics-panel', 'audience-editor', 'email-audiences', 'email-home', 'email-menu', 'email-moments', 'email-off-switch', 'email-results', 'email-settings', 'emails-list', 'outcomes-panel', 'recent-sends', 'suppression-list', 'vera-ask-box', 'voice-input']
const left = gone.filter((f) => existsSync(`${OLD}${f}.tsx`))
if (left.length) fail(`old email panels remain: ${left.join(', ')}`)

const E = 'components/frequency/email/'
if (!read(`${E}vera-ask.tsx`).includes("'Tell Vera what you want to send'")) fail('the app Home has no Tell Vera box')
const emails = read(`${E}emails.tsx`)
for (const col of ['Email', 'Status', 'When', 'Clicked', 'Replied']) if (!emails.includes(`>${col}</th>`)) fail(`the Emails table has no ${col} column`)
if (!emails.includes("yes: 'Move to drafts'") || !emails.includes("yes: 'Delete draft'")) fail('the Emails rows have no menu')
const aud = read(`${E}audiences.tsx`)
if (!aud.includes('ruleSentence') || !aud.includes('rulesToFilter(rows)')) fail('the app Audiences do not show or edit rules in words')
if (!read(`${E}settings.tsx`).includes('<Look slug={p.slug}')) fail('the app Settings have no Look')
if (!read(`${E}home-moments.tsx`)) fail('the app Home has no Moments')

// The policy still matches the code (LIVE-707's promise).
const P = 'app/space-email-policy/page.tsx'
const norm = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')
const body = norm(read(P))
if (!body) fail('there is no Space email acceptable-use policy')
for (const s of ['What this covers', 'Who you may email', 'Unsubscribes', 'What you may not send', 'Sending limits', 'Bounces and spam complaints', 'When we turn email off', 'Asking us to look again']) {
  if (!body.includes(`title="${s}"`)) fail(`the policy has lost a section: ${s}`)
}
if (/[\u2013\u2014]/.test(body)) fail('the policy carries an em or en dash')
const cap = /export const DAILY_SEND_CAP = ([\d_]+)/.exec(read('lib/spaces/email.ts'))
if (!cap || !body.includes(`up to ${Number(cap[1].replace(/_/g, '')).toLocaleString('en-US')} emails a day`)) fail('the policy daily limit does not match the send backbone')
const cc = /export const COMPLAINT_CEILING = ([\d.]+)/.exec(read('lib/spaces/email-health-core.ts'))
if (!cc || !body.includes(`spam complaints go above ${Number(cc[1]) * 100}%`)) fail('the policy complaint line does not match what Results warns at')
console.log('EMAIL-209: the old email panels are gone; the Email app draws each, and the policy matches the code')
