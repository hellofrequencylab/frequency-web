// EMAIL-099: the Founding Year price emails can go to members who do not already hold a Founder seat.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const src = read('lib/studio/campaigns.ts')
if (!src.includes("key: 'members_not_founders'")) bad.push('there is no members_not_founders audience')
if (!/from\('founding_members'\)[^\n]*\.eq\('status', 'active'\)/.test(src)) bad.push('the audience does not read active Founder seats')
if (!src.includes('!founders?.has(')) bad.push('the audience does not leave Founders out')
if (!/throw new Error\(`Could not read Founder seats/.test(src)) bad.push('a failed seat read does not stop the send')

if (bad.length) {
  console.error('EMAIL-099 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('EMAIL-099 PASS')
