// SCAN-1500 / ADR-2003: the weekly sweep stops reporting hand-made backup snapshots as missing a
// primary key, and still reports a missing key on any real table. Feeds the sweep's own diff the
// twelve snapshot tables the advisor named on 2026-12-02, plus one real table that must surface.
import { readFileSync } from 'node:fs'
import { diffAdvisors, formatReport } from '../maintenance/advisor-diff.mjs'

const accepted = JSON.parse(readFileSync('scripts/maintenance/accepted-advisories.json', 'utf8'))
const snapshots = [
  'spaces_20261201_tg', 'spaces_20261201_tg2', 'circles_20261201_tg', 'circles_20261201_house',
  'circles_20261201_unlink', 'circle_templates_20261201_house', 'circle_channels_20261201_house',
  'circle_channels_20261201_unlink', 'topical_channels_20261201_house', 'events_20261201_tg',
  'the_group_comp_2026_11_30',
].map((name) => ({ name: 'no_primary_key', level: 'INFO', metadata: { schema: 'ops_backup', name } }))
snapshots.push({ name: 'no_primary_key', level: 'INFO', metadata: { schema: 'public', name: 'zz_backup_danieltyack_site_20261116' } })
const real = { name: 'no_primary_key', level: 'INFO', metadata: { schema: 'public', name: 'events' } }

const diff = diffAdvisors([{ lints: [...snapshots, real] }], accepted)
const fresh = diff.fresh.map((l) => `${l.metadata.schema}.${l.metadata.name}`)
const bad = []
if (fresh.some((t) => t !== 'public.events')) bad.push(`snapshot still reported: ${fresh.join(', ')}`)
if (!fresh.includes('public.events')) bad.push('a real table without a key is no longer reported')
if (!formatReport(diff).includes('public.events')) bad.push('the report does not name the table')
if (bad.length) { console.error('FAIL', bad); process.exit(1) }
console.log('ok: 12 backup snapshots accepted; a real keyless table still surfaces by name')
