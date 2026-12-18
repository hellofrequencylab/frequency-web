// LIVE-4523: reports that measured nothing leave the admin, and two tools move beside what acts on them.
// Consequence checked: no forecast or strategy on Marketing intel (now on Members, ?tab=intel redirects);
// no experiments panel on Growth; /admin/growth no longer draws its own funnel or expansion numbers;
// Market read is a Vera AI link, email stats a tab of Marketing; Insights lists neither.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fails = []
const need = (ok, words) => { if (!ok) fails.push(words) }

const intel = read('components/admin/insights/intel-tab.tsx')
need(!/projectGrowth|buildStrategy|Forecast &amp; strategy|Forecast & strategy/.test(intel), 'Marketing intel still projects a forecast')
const page = read('app/(main)/admin/insights/page.tsx')
need(/intel: 'members'/.test(page) && /<IntelTab \/>/.test(page), 'Marketing intel is not on Members')
need(!/<ExperimentPanel/.test(read('components/admin/insights/growth-tab.tsx')), 'the experiments panel still shows')
const modules = read('lib/widgets/modules.ts')
need(!/'growth-funnel'|'growth-expansion'/.test(modules), '/admin/growth still draws its own funnel or expansion numbers')
const studio = read('lib/nav/studio.ts')
need(studio.includes("{ leaf: 'marketing-analytics', tabOf: 'crm-marketing', tab: 'Email stats' }"), 'email stats are not a Marketing tab')
need(/tab: 'AI Studio' \}, \{ leaf: 'marketing-market-read' \}/.test(studio), 'Market read is not a Vera AI link')
need(!/tabOf: 'insights', tab: '(Market read|Email|Marketing intel)'/.test(studio), 'Insights still lists Market read, Email or Marketing intel')
need(read('app/(main)/admin/marketing/analytics/page.tsx').includes('title="Marketing"'), 'email stats are not titled Marketing')

if (fails.length) {
  console.error('LIVE-4523 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4523: unused reports retired; Market read and email stats sit beside their tools')
