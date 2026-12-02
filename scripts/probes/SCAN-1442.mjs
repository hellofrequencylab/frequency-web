#!/usr/bin/env node
// SCAN-1442: one name per area in the Space console (owner 2026-12-01, settings audit, "Changes 1 to 10").
// The money tab is "Money", the content tab is "Content" and the plan page is "Plan and billing", on the
// rail, the tab, the page title and the back link alike. Fails when any of the old second names returns.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const fails = []
const want = (file, re, why) => { if (!re.test(read(file))) fails.push(`${file}: ${why}`) }
const never = (file, re, why) => { if (re.test(read(file))) fails.push(`${file}: ${why}`) }

want('lib/admin/modules/space-hub.ts', /key: 'offerings', label: 'Money'/, 'the money tab is not "Money"')
want('lib/admin/modules/space-hub.ts', /key: 'programs', label: 'Content'/, 'the content tab is not "Content"')
want('lib/spaces/console-back.ts', /offerings: 'Money'/, 'the back link does not say "Money"')
want('lib/spaces/console-back.ts', /programs: 'Content'/, 'the back link does not say "Content"')
want('lib/admin/modules/space-modules.ts', /id: 'space\.content', label: 'Content'/, 'the content box is not "Content"')
want('app/(main)/spaces/[slug]/settings/offerings/page.tsx', /title="Money"/, 'the money page title is not "Money"')
never('app/(main)/spaces/[slug]/settings/billing/page.tsx', /Plan and usage/, 'the plan page is titled "Plan and usage" again')
never('components/spaces/workspace/surface-panels.ts', /Plan and usage/, 'the plan panel is labelled "Plan and usage" again')
never('app/(main)/spaces/[slug]/crm/conversations/page.tsx', /eyebrow="Resonance"/, 'Conversations wears the retired "Resonance" label')
never('lib/admin/modules/space-modules.ts', /'space\.(enroll|checkin)'/, 'a retired tool id is back in the advanced list')

if (fails.length) {
  console.error('SCAN-1442 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1442 ok: Money, Content and Plan and billing each have one name')
