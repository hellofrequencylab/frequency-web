// LIVE-4072 probe: the Space calendar's month stays readable when a Space dates many deals at once, and Day
// is a view of its own. A deal never draws a project bar; a month row folds its project bars after two
// lanes and lays them under the dates; two or more deal follow-ups on one day draw as one line on the Month
// and the Week; Day is a header tab and a date on the Month opens it.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4072: ${m}`); process.exit(1) }
const read = (f) => readFileSync(f, 'utf8')

const bars = read('lib/calendar/project-bars.ts')
if (!/p\.stage === 'cancelled' \|\| p\.targetKind === 'client'\) continue/.test(bars)) fail('a deal with a due day still draws a project bar')
if (!/export const MONTH_PROJECT_LANES = 2\b/.test(bars) || !/export function foldProjectLanes</.test(bars)) fail('month rows do not fold their project bars')

const items = read('lib/calendar/planner/day-items.ts')
if (!/export function splitDealTodos</.test(items) || !/deals\.length < 2\)/.test(items)) fail('deal follow-ups on a day are not grouped')

const month = read('components/calendar-suite/suite-month.tsx')
if (!/foldProjectLanes\(all, open\)/.test(month)) fail('the month does not fold project bars')
if (!/splitDealTodos\(dayTodos, ctx\.planById\)/.test(month)) fail('the month draws every deal follow-up as its own line')
if (!/className="cal-pgap"/.test(month)) fail('the month does not leave room under the dates for the bars')
if (!/onOpenDay\(day\)/.test(month)) fail('a date on the month does not open Day view')

const week = read('components/calendar-suite/suite-week.tsx')
if (!/splitDealTodos\(/.test(week)) fail('the week draws every deal follow-up as its own line')

const css = read('app/themes/frequency/admin-pages.css')
if (!/\.cal-pbars \{[^}]*margin-top: var\(--cal-day-head\)/.test(css)) fail('the project bars still sit above the dates')

const model = read('lib/calendar/planner/suite-model.ts')
if (!/SUITE_VIEWS = \['month', 'week', 'day', 'agenda'\]/.test(model)) fail('Day is not a tab')

console.log('LIVE-4072: the month stays readable with many deals, and Day is a tab')
