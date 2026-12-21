// EMAIL-128: a founder first note puts the personal line in its own paragraph under "Hey <name>,", so a line that
// opens with a capital never reads "Hey Nicole, Weaving qigong...". Fails when any founder sequence in code still
// runs the greeting and the personal line together.
import { readFileSync } from 'node:fs'
const copy = readFileSync('lib/crm/founder-outreach-copy.ts', 'utf8')
const bad = []
if (/'Hey \{\{first_name\}\}, \{\{personal_line\}\}'/.test(copy)) bad.push('a first note still runs "Hey {{first_name}}, {{personal_line}}" on one line')
if ((copy.match(/'Hey \{\{first_name\}\},',\n\s*'',\n\s*'\{\{personal_line\}\}',/g) ?? []).length < 4) bad.push('fewer than four first notes give the personal line its own paragraph')
if (bad.length) {
  console.error('EMAIL-128: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-128: every founder first note gives the personal line its own paragraph')
