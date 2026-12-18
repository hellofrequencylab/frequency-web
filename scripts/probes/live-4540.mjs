// LIVE-4540: an SEO tracker against competitors inside Insights (owner 2026-12-18). Consequence checked: the
// Insights Search tab is reachable (tab key + render + nav leaf), it reads our Search Console queries and the
// weekly rank check, the watch list and competitor list are stored service-role only with a starter set, the
// rank check is scheduled and switched by envFlag, and no paid call can run without the switch and a login.
import { existsSync, readFileSync } from 'node:fs'

const fails = []
const need = (ok, words) => { if (!ok) fails.push(words) }
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')

const page = read('app/(main)/admin/insights/page.tsx')
need(/'search'/.test(page) && /<SearchTab \/>/.test(page), 'the Insights page has no Search tab')
need(/\/admin\/insights\?tab=search/.test(read('lib/nav/studio.ts')), 'no Insights Search leaf in the admin nav')

const tab = read('components/admin/insights/search-tab.tsx')
need(/readSearchQueries\(\)/.test(tab), 'the Search tab does not read our Search Console queries')
need(/loadKeywordHistory\(\)/.test(tab) && /standings\(/.test(tab), 'the Search tab has no competitor scoreboard')
need(/unlistedAboveUs\(/.test(tab), 'the Search tab does not surface unlisted sites ranking above us')

const sql = read('supabase/migrations/20270350300000_seo_tracker.sql')
for (const t of ['seo_competitors', 'seo_keywords', 'seo_rank_checks']) {
  need(new RegExp(`create table if not exists public\\.${t}`).test(sql), `no ${t} table`)
  need(new RegExp(`revoke all on table public\\.${t} from public, anon, authenticated`).test(sql), `${t} is readable by members`)
}
need(/insert into public\.seo_competitors/.test(sql) && /insert into public\.seo_keywords/.test(sql), 'no starter competitors or keywords')

const run = read('lib/seo-tracker/run.ts')
need(/envFlag\('SEO_RANK_CHECK_ENABLED'\)/.test(run) && /dataForSeoConfigured\(\)/.test(run), 'the paid rank check is not behind its switch and login')
need(/MAX_ACTIVE_KEYWORDS/.test(run), 'the weekly post has no keyword cap')
need(/"\/api\/cron\/seo-rank"/.test(read('vercel.json')), 'the rank check is not scheduled')
need(/^SEO_RANK_CHECK_ENABLED=$/m.test(read('.env.example')), 'SEO_RANK_CHECK_ENABLED is not listed blank in .env.example')
need(/## SEO rank check/.test(read('docs/RUNBOOKS.md')), 'no activation gate in docs/RUNBOOKS.md')

if (fails.length) {
  console.error('LIVE-4540 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4540: the Insights Search tab tracks our rankings against competitors')
