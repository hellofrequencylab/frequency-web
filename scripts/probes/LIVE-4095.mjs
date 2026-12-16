// LIVE-4095: a team profile has a birth chart editor (owner 2026-12-16: "We need a way to enter / edit a birth chart
// in a team profile"). Fails when /team or the admin teammate page loses the editor, when the editor loses the date,
// time (with "I don't know the time"), city or astrology switch, when the save stops letting only the person or an
// admin write, or when the details stop saving into the stores the Team reads.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const editor = read('components/team/birth-chart-editor.tsx')
for (const n of ['type="date"', 'type="time"', "I don't know the time", '<LocationAutocomplete', '<Switch', 'saveTeamBirthAction(', 'id="birth-chart"']) {
  if (!editor.includes(n)) bad.push(`the editor lost ${n}`)
}
if (!/Only \{self \? 'you' : subject\} and Team admins/.test(editor)) bad.push('the editor no longer says who can see the details')

const action = read('app/(main)/team/birth-actions.ts')
if (!/if \(target !== me\) await requireAdmin\('admin'\)/.test(action)) bad.push('the save lets a non-admin write someone else')
if (!action.includes('isTeamTarget(target)')) bad.push('the save does not check the person is on the Team')
if (!action.includes('buildBirthRecord(')) bad.push('the save does not compute the chart')

const team = read('lib/team/team.ts')
if (!team.includes("from('member_match_prefs').upsert(patch")) bad.push('a member chart no longer saves to member_match_prefs')
if (!team.includes('next.birth = { ...record, astrology_opt_in: optIn }')) bad.push('a no-account teammate chart no longer saves on the CRM contact')
if (!team.includes('birth.astrology_opt_in !== false ? teamAstro(')) bad.push('the pending read ignores the astrology switch')

if (!read('app/(main)/team/page.tsx').includes('<BirthChartEditor targetId={profileId} subject={null}')) bad.push('/team has no editor for your own chart')
if (!read('app/(main)/admin/team/person/[id]/page.tsx').includes('<BirthChartEditor targetId={card.id}')) bad.push('the admin teammate page has no editor')
if (!read('lib/astrology/birth-input.ts').startsWith("import 'server-only'")) bad.push('birth-input.ts is not server-only')
if (!/Enter or edit your birth chart/.test(read('content/help/leading/your-team-profile.md'))) bad.push('the help article does not explain the editor')

if (bad.length) {
  console.error('LIVE-4095 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4095 PASS')
