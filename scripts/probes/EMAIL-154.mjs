// EMAIL-154: Email Audiences (plan 3.4, screens D7 / P10). Fails when the Audiences view is missing behind the
// Home switch, when its counts are not the send's own eligibility read, or when "Email these people" cannot
// preset a saved audience or a tag.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const page = read('app/(main)/spaces/[slug]/settings/email/page.tsx')
const loader = read('lib/spaces/email-audiences.ts')
const body = read('app/(main)/spaces/[slug]/settings/email/email-body.tsx')
const bad = []
if (!/view === 'audiences'/.test(page) || !/loadEmailAudiences\(/.test(page)) bad.push('no Audiences view')
if (!/readAudienceEligibility\(spaceId, filter, 'marketing'\)/.test(loader)) bad.push('counts are not the send eligibility read')
if (!/presetSavedAudience\(to, segments, tags\)/.test(body)) bad.push('Email these people cannot preset a saved audience or tag')
if (!/label: 'Audiences'/.test(read('components/spaces/email/space-email-tabs.tsx'))) bad.push('no Audiences tab')
if (!/Always left out:/.test(read('components/spaces/email/email-audiences.tsx'))) bad.push('no always left out note')
if (!read('lib/spaces/email-audiences-core.test.ts').includes('EMAIL-154')) bad.push('the EMAIL-154 test is missing')
if (bad.length) {
  console.error('EMAIL-154: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-154: Audiences lists every list a Space can email, counted the way a send counts')
