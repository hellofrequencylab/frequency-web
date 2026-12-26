// LIVE-4858: the rest of Frequency's own copy calls a Network's member Spaces locations (follow-up to LIVE-4853,
// ADR-2041). Features, the networks niche door, the Spaces page, Network cards, the plan builder preview, the
// Space picker, the app catalog story for the Network app, the operator welcome email, the For networks menu blurb
// and the Network contact email all say location. Identifiers (network_chapter, includedChapters, /settings/chapters)
// keep the old spelling on purpose, so the probe reads display strings only.
// Run: node scripts/probes/LIVE-4858.mjs
import fs from 'node:fs'

const bad = []
const read = (p) => fs.readFileSync(p, 'utf8')
const want = (file, text, why) => { if (!read(file).includes(text)) bad.push(`${file}: ${why}`) }
const never = (file, re, why) => { if (re.test(read(file))) bad.push(`${file}: ${why}`) }

want('components/frequency/site/pages/features/features-data.ts', "name: 'Locations', line: 'One organization, every location under one home.'", 'the Network feature is not called Locations')
want('components/frequency/site/pages/funnel/niche/niche-door.tsx', 'Network gives every location its own Space', 'the networks niche door still says chapter')
want('components/frequency/site/pages/spaces/frequency-spaces.tsx', 'One organization with locations takes Network.', 'the Spaces page FAQ still says chapters')
want('components/network/network-cards.tsx', '`${parentName} location`', 'Network cards still label a member Space a chapter')
want('lib/apps/preview-copy.ts', 'Network is for one organization with locations, from ${networkPrice} a month with ${count(NETWORK_PLAN.includedChapters)} locations.', 'the plan builder preview still sells chapters')
want('lib/spaces/pick-space.ts', "return 'a new location'", 'the Space picker still offers a new chapter')
never('components/frequency/site/pages/app-studio/app-stories.ts', /network: \{[\s\S]*?\bchapters?\b[\s\S]*?\n  \},/, 'the Network app story still says chapter')
never('lib/marketing/operator-emails.ts', /network: \{[^}]*[Cc]hapter/g, 'the Network operator email still says chapter')
want('lib/nav/registry.ts', "desc: 'Many locations, one home'", 'the For networks menu blurb still says chapters')
want('lib/pricing/network-contact.ts', 'How many locations do you run?', 'the Network contact email still asks about chapters')

if (bad.length) {
  console.error(`LIVE-4858 FAIL\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-4858 ok: Network member Spaces are locations across the remaining copy')
