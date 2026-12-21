// LIVE-4599: the Fifth Seat reservation record. Fails until the two tables, their two writes, the pure
// rules and the one server module exist and hold the shape the feature leans on: service role only, an
// append-only log, one seat per person, an inviter that is never the holder, and one file that touches them.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fail = (m) => { console.error(m); process.exit(1) }

const sql = read('supabase/migrations/20270350800000_fifth_seats.sql').toLowerCase()
if (!sql) fail('the fifth_seats migration is missing')
for (const table of ['fifth_seats', 'fifth_seat_events']) {
  if (!sql.includes(`create table if not exists public.${table}`)) fail(`${table} is not created`)
  if (!sql.includes(`alter table public.${table} enable row level security`)) fail(`${table} has no row security`)
  if (!sql.includes(`revoke all on public.${table} from public, anon, authenticated`)) fail(`${table} is not revoked from the browser roles`)
  if (!read('scripts/rls-deny-all.txt').split('\n').includes(table)) fail(`${table} is not in the deny-all list`)
  if (!new RegExp(`^${table}\\s+internal$`, 'm').test(read('scripts/table-grants.txt'))) fail(`${table} has no internal grant verdict`)
  if (!read('lib/database.types.ts').includes(`      ${table}: {`)) fail(`${table} is missing from the generated types`)
}
if (!/profile_id uuid not null unique references public\.profiles\(id\)/.test(sql)) fail('one seat per person is not held by a unique holder')
if (!sql.includes('check (invited_by is null or invited_by <> profile_id)')) fail('the table does not refuse a self-invite')
if (!sql.includes('revoke all on public.fifth_seat_events from service_role') || !sql.includes('grant select, insert on public.fifth_seat_events to service_role')) {
  fail('the seat log is not append only')
}
for (const fn of ['fifth_seat_reserve', 'fifth_seat_release']) {
  if (!sql.includes(`create or replace function public.${fn}(`)) fail(`${fn} is missing`)
  if (!new RegExp(`revoke all on function public\\.${fn}\\([^)]*\\) from public, anon, authenticated`).test(sql)) fail(`${fn} is callable from a browser`)
  if (!new RegExp(`^${fn}\\s+internal$`, 'm').test(read('scripts/function-grants.txt'))) fail(`${fn} has no internal grant verdict`)
}
for (const test of ['supabase/tests/fifth_seats_access.test.sql', 'supabase/tests/fifth_seat_reserve.test.sql']) {
  if (!existsSync(test)) fail(`${test} is missing`)
}

const core = read('lib/fifth-seat/core.ts')
for (const name of ['canReserve', 'canMoveSeat', 'resolveInviter', 'countsTowardTest', 'tallySeats', 'pageAccess']) {
  if (!new RegExp(`export function ${name}\\b`).test(core)) fail(`lib/fifth-seat/core.ts does not export ${name}`)
}
if (/from '@\/lib\/supabase|server-only|next\/headers/.test(core)) fail('lib/fifth-seat/core.ts is no longer pure')
const tests = read('lib/fifth-seat/core.test.ts')
for (const proof of ['one seat per person', 'never points at oneself', 'never inside it']) {
  if (!tests.includes(proof)) fail(`lib/fifth-seat/core.test.ts lost the proof: ${proof}`)
}

const record = read('lib/fifth-seat/reservations.ts')
if (!record.startsWith("import 'server-only'")) fail('lib/fifth-seat/reservations.ts is not server-only')

// One file touches the two tables. Anything else that names them in a query is a second door.
const offenders = []
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path)
    else if (/\.(ts|tsx|mjs)$/.test(name) && path !== 'lib/fifth-seat/reservations.ts' && path !== 'lib/database.types.ts') {
      if (/\.from\(\s*['"]fifth_seat(s|_events)['"]|\.rpc\(\s*['"]fifth_seat_/.test(readFileSync(path, 'utf8'))) offenders.push(path)
    }
  }
}
for (const dir of ['app', 'lib', 'components']) walk(dir)
if (offenders.length) fail(`only lib/fifth-seat/reservations.ts may query the seat tables; also found in: ${offenders.join(', ')}`)
console.log('ok')
