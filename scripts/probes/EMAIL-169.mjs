// EMAIL-169: a designed email draft (words in blocks, empty body) opens in the email designer, never blank in the
// plain writer. Fails when the Email page has no guard, or when the guard does not send it to the Marketing designer.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const page = read('app/(main)/spaces/[slug]/settings/email/email-body.tsx')
if (!/isDesignedCampaign\(editing\.id, space\.id\)/.test(page)) bad.push('the Email page does not check for a designed draft')
if (!/redirect\(`\/spaces\/\$\{space\.slug\}\/marketing`\)/.test(page)) bad.push('a designed draft is not sent to the designer')
if (!/export async function isDesignedCampaign/.test(read('lib/spaces/campaigns.ts'))) bad.push('no designed-draft read')
if (bad.length) {
  console.error('EMAIL-169: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-169: a designed draft opens in the email designer')
