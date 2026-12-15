// LIVE-3885: a teammate can get back into their own onboarding without minting a link (owner 2026-12-15: "I'd
// like to jump back into mine, but there's no link to and I don't want to create another"). From the tree:
//   1. on /admin/team/onboarding your own set-up row opens /team/onboarding and offers no new link;
//   2. Team home and the onboarding page both carry a "My onboarding" link to /team/onboarding.
import { readFileSync } from 'node:fs'

const fail = []
const strip = (p) => readFileSync(p, 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
const page = strip('app/(main)/admin/team/onboarding/page.tsx')
const team = strip('app/(main)/admin/team/page.tsx')
if (!/if \(me && p\.assigned\) \{\s*return <Link href=\{ONBOARDING_HOME\}[^\n]*>Open my onboarding<\/Link>/.test(page)) fail.push('your own row does not open your onboarding before any link button')
if (!/me=\{p\.id === admin\.profileId\}/.test(page)) fail.push('the page does not know which row is yours')
for (const [name, src] of [['onboarding page', page], ['Team home', team]]) {
  if (!/<Link href=\{ONBOARDING_HOME\}[^\n]*>My onboarding<\/Link>/.test(src)) fail.push(`${name} has no My onboarding link`)
}
if (fail.length) {
  console.error(`LIVE-3885 FAIL\n- ${fail.join('\n- ')}`)
  process.exit(1)
}
console.log('ok: your own row and Team home open your onboarding; no new link needed')
