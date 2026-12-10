#!/usr/bin/env node
// LIVE-3442 (owner 2026-12-10 on /admin/growth: "I need to be able to click on stuff like follow ups due to get to them",
// then "Why is it telling me 4 when there are 2"). Consequences: a dashboard number that stands for a list opens that
// list (MiniStat takes an href, and the Growth Pipeline numbers carry one); "Follow-ups due" opens Today filtered to CRM
// follow-ups; and its count only counts follow-ups due today or overdue, not next week's calls.
import { readFileSync } from 'node:fs'

const dash = readFileSync('components/admin/dash.tsx', 'utf8')
const pipe = readFileSync('components/widgets/growth/pipeline-area.tsx', 'utf8')
const crm = readFileSync('lib/crm/pipeline.ts', 'utf8')
const core = readFileSync('lib/work/needs-you-core.ts', 'utf8')
const today = readFileSync('app/(main)/admin/today/page.tsx', 'utf8')
const bad = []
const mini = dash.slice(dash.indexOf('export function MiniStat'), dash.indexOf('export function MiniGrid'))
if (!/href\?: string/.test(mini) || !/<Link href=\{href\}/.test(mini)) bad.push('MiniStat cannot link to its list')
if ((pipe.match(/href=\{(DEALS_HREF|FOLLOW_UPS_HREF)\}/g) ?? []).length < 4) bad.push('Growth Pipeline numbers do not link')
if (!/FOLLOW_UPS_HREF = '\/admin\/today\?who=followups'/.test(pipe)) bad.push('Follow-ups due does not open the follow-ups list')
if (!/dueThroughToday: true/.test(pipe) || !/lt\('due_at'/.test(crm)) bad.push('Follow-ups due counts not-yet-due follow-ups')
if (!/'followups'/.test(core) || !/'followups'/.test(today)) bad.push('Today has no follow-ups filter')
if (bad.length) {
  console.error(`LIVE-3442 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3442 ok: dashboard numbers open their lists, and Follow-ups due counts only what is due')
