// LIVE-3591: on /join the sign-up action is the first thing on a phone screen. Three event cards above the form
// pushed Continue with Google and "Join free" below the fold (owner 2026-12-11). Now Google, name, email and
// "Join free" come first, and the events follow as one line with this week's count and three small chips.
import { readFileSync } from 'node:fs'

const page = readFileSync('app/join/(induction)/page.tsx', 'utf8')
const join = readFileSync('components/frequency/site/pages/join/frequency-join.tsx', 'utf8')
const css = readFileSync('app/themes/frequency/site-pages-b.css', 'utf8')
const fails = []

const google = join.indexOf('<form action={signInWithGoogle}')
const form = join.indexOf("{current.id === 'join' && (\n              <form")
const joinFree = join.indexOf("'Join free'")
const events = join.indexOf('data-join-whats-on')
if (google < 0 || form < 0 || joinFree < 0 || events < 0) fails.push('join: a piece of step 1 is missing')
else {
  if (events < google) fails.push('join: the events sit above Continue with Google')
  if (events < joinFree) fails.push('join: the events sit above "Join free"')
}
const block = join.slice(events, join.indexOf("{current.id === 'place' && ("))
if (!/whatsOnWeek/.test(block) || !/this week/.test(block)) fails.push('join: no this-week count on the events line')
if (/\.jb-on li\{/.test(css) || !/\.jb-on-row\{[^}]*grid-template-columns:repeat\(3/.test(css))
  fails.push('css: the events are not three chips in one row')
if (!/whatsOnWeek=\{whatsOn\.ok \? whatsOn\.thisWeek : undefined\}/.test(page)) fails.push('page: this week count not passed')

if (fails.length) {
  console.error('LIVE-3591 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3591 ok: /join leads with Google and Join free; events follow as one line and three chips')
