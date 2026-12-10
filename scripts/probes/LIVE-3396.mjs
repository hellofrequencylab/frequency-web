// LIVE-3396: the domain card says Live only when the domain's home page answers, not on the four hosting checks alone.
import { readFileSync, existsSync } from 'node:fs'
const bad = []
if (!existsSync('lib/sites/domain-serving.ts') || !readFileSync('lib/sites/domain-serving.ts', 'utf8').includes('export async function siteDomainServes')) bad.push('no home-page check')
const panel = readFileSync('components/sites/site-domain-panel.tsx', 'utf8')
if (!panel.includes('status?.serving === false') || !panel.includes('Not loading yet')) bad.push('panel still says Live on a domain that does not load')
const action = readFileSync('app/(main)/spaces/[slug]/manage/layout/actions.ts', 'utf8')
if (!action.includes('siteDomainServes(domain)')) bad.push('Check again never asks the domain')
if (!readFileSync('components/sites/space-website-feature.tsx', 'utf8').includes('siteDomainServes(')) bad.push('first paint never asks the domain')
if (bad.length) { console.error(`LIVE-3396: ${bad.join('; ')}`); process.exit(1) }
console.log('LIVE-3396: Live means the domain answers')
