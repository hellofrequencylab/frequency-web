// LIVE-4432 probe: the team onboarding "Website and themes" section (C19, block 2.5) tours a screen a sandbox
// can open. /spaces/<slug>/settings/websites is the Network-only client websites page and says "That space
// isn't here" on every sandbox; the Website builder button sits on the Space console (/spaces/<slug>/manage).
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4432: ${m}`); process.exit(1) }
const tasks = readFileSync('lib/team/onboarding/tasks.ts', 'utf8')
const line = tasks.split('\n').find((l) => l.includes("t('C19',"))
if (!line) fail('no C19 task in lib/team/onboarding/tasks.ts')
if (line.includes("set('websites')")) fail('C19 still tours settings/websites, which 404s on a sandbox')
if (!line.includes("sb('/manage')")) fail('C19 does not tour the Space console, where the Website builder button is')
const links = readFileSync('components/spaces/manage-quick-links.tsx', 'utf8')
if (!links.includes("label: 'Website builder'")) fail('the console no longer has a Website builder button')
console.log('LIVE-4432: C19 tours the Space console, which has the Website builder button')
