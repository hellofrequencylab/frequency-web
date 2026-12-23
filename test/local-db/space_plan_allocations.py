#!/usr/bin/env python3
"""The purchased-allowance ledger on real PostgreSQL 17: the migration applies cleanly and twice, the
table is service-only, a replayed event writes nothing twice (also when two deliveries race), an older
event is refused, a change supersedes and keeps history, and a cancel closes without deleting.

Run:  PGFIX_DIR=<path-b>/bin python3 test/local-db/space_plan_allocations.py

Every row is invented. The database is local, on a unix socket, and dropped at the end. The table and
the function come from the repo's own migration (20270403010000); `spaces` and `platform_flags` are
stubs. The cases mirror lib/billing/space-plan-allocations.test.ts, whose database is a port of this
function: this file is what keeps that port honest."""
import json, os, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
STUBS = """
create table public.spaces (id uuid primary key default gen_random_uuid(), type text not null default 'business', plan text);
create table public.platform_flags (key text primary key, value boolean not null default false);
"""
checks = 0


def check(name, got, want):
    global checks
    assert got == want, f'{name}: got {got!r}, wanted {want!r}'
    checks += 1
    print(f'ok  {name}')


def ts(seconds):
    return f"to_timestamp({seconds})"


def apply(client, space, sub, event, at, rows, close_at=None, period=(None, None), interval='month', code='v3|test'):
    """Call the real function. `rows` is [(feature_key, quantity, source_kind), ...]."""
    payload = json.dumps([{'feature_key': k, 'quantity': q, 'source_kind': s} for k, q, s in rows])
    opt = lambda v: 'null' if v is None else ts(v)
    sql = (f"select public.apply_space_plan_allocation('{space}', '{sub}', '{event}', {ts(at)}, '{payload}'::jsonb, "
           f"{opt(close_at)}, {opt(period[0])}, {opt(period[1])}, '{interval}', '{code}')")
    return json.loads(client.q(sql))


def race(first, second):
    """Hold the first call's transaction open, prove the second one waits, then let it through."""
    (a, call_a), (b, call_b) = first, second
    out = {}
    a.q('begin')
    out['a'] = call_a(a)
    t = threading.Thread(target=lambda: out.__setitem__('b', call_b(b)))
    t.start()
    t.join(0.4)
    waited = t.is_alive()
    a.q('commit')
    t.join(10)
    return out['a'], out['b'], waited


T0 = 1_800_000_000
DAY = 86_400
END = T0 + 30 * DAY
MIX = [('space_qr', 51, 'mix'), ('space_crm', 9000, 'mix'), ('space_checkin_stations', 8, 'mix')]

with pgfix.database() as db:
    a, b = db.client(), db.client()
    a.q(STUBS)

    # 1. The migration applies cleanly, and a second run changes nothing.
    name = db.migration(a, 'space_plan_allocations', ROOT)
    check('the migration is inside the reserved timestamp range', '20270403010000' <= name[:14] <= '20270403019999', True)
    db.migration(a, 'space_plan_allocations', ROOT)
    check('the migration can be run twice', a.q("select count(*) from pg_proc where proname='apply_space_plan_allocation'"), '1')
    check('the sell switch is seeded OFF', a.q("select value from public.platform_flags where key='plan_mix_enabled'"), 'f')
    a.q("update public.platform_flags set value=true where key='plan_mix_enabled'")
    db.migration(a, 'space_plan_allocations', ROOT)
    check('a rerun never turns an operator-set switch back', a.q("select value from public.platform_flags where key='plan_mix_enabled'"), 't')

    # 2. Service-only: RLS on with no policy, no client grants on the table or the function.
    check('row level security is on', a.q("select relrowsecurity from pg_class where oid='public.space_plan_allocations'::regclass"), 't')
    check('no policy exists', a.q("select count(*) from pg_policies where tablename='space_plan_allocations'"), '0')
    for role in ('anon', 'authenticated'):
        check(f'{role} holds no table privilege', a.q(
            f"select bool_or(has_table_privilege('{role}', 'public.space_plan_allocations', p)) from unnest(array['select','insert','update','delete']) p"), 'f')
        check(f'{role} cannot call the writer', a.q(
            f"select has_function_privilege('{role}', 'public.apply_space_plan_allocation(uuid,text,text,timestamptz,jsonb,timestamptz,timestamptz,timestamptz,text,text)', 'execute')"), 'f')
    check('service_role can call the writer', a.q(
        "select has_function_privilege('service_role', 'public.apply_space_plan_allocation(uuid,text,text,timestamptz,jsonb,timestamptz,timestamptz,timestamptz,text,text)', 'execute')"), 't')
    a.q('set role anon')
    a.q('select count(*) from public.space_plan_allocations', expect='42501')
    a.q('reset role')
    check('the foreign key is indexed', a.q(
        "select count(*) from pg_indexes where tablename='space_plan_allocations' and indexdef like '%(space_id, feature_key, effective_from%'"), '1')

    studio, other = (a.q("insert into public.spaces (plan) values ('business') returning id") for _ in range(2))
    rows = lambda space, key='space_qr': a.rows(
        f"select version, quantity, source_event_id, extract(epoch from effective_from)::bigint, extract(epoch from effective_to)::bigint, closed_by_event_id "
        f"from public.space_plan_allocations where space_id='{space}' and feature_key='{key}' order by version")
    current = lambda space, at, key='space_qr': a.q(
        f"select max(quantity) from public.space_plan_allocations where space_id='{space}' and feature_key='{key}' "
        f"and effective_from <= {ts(at)} and (effective_to is null or effective_to > {ts(at)})")
    count = lambda space: int(a.q(f"select count(*) from public.space_plan_allocations where space_id='{space}'"))

    # 3. Settle.
    r = apply(a, studio, 'sub_1', 'evt_settle', T0, MIX, period=(T0, END))
    check('settle writes one row per meter', (r['status'], r['written'], r['closed']), ('applied', 3, 0))
    check('the row is version 1, open-ended, tied to its event', rows(studio), [('1', '51', 'evt_settle', str(T0), None, None)])
    check('the purchased quantity is current', current(studio, T0 + 5), '51')

    # 4. Replay: the same event writes nothing, whatever it carries.
    check('a replay of the settle writes nothing', apply(a, studio, 'sub_1', 'evt_settle', T0, MIX, period=(T0, END))['status'], 'replayed')
    check('a replay with different rows still writes nothing', apply(a, studio, 'sub_1', 'evt_settle', T0 + 9, [('space_qr', 999, 'mix')])['status'], 'replayed')
    check('the ledger holds exactly the settle', count(studio), 3)
    check('a second event that changes nothing writes nothing', apply(a, studio, 'sub_1', 'evt_same', T0, MIX, period=(T0, END))['status'], 'unchanged')

    # 5. Two deliveries of one NEW event at once: the second waits, then sees a replay.
    change = [('space_qr', 88, 'mix'), ('space_crm', 9000, 'mix'), ('space_checkin_stations', 8, 'mix')]
    call = lambda c: apply(c, studio, 'sub_1', 'evt_change', T0 + 1000, change, period=(T0, END))
    x, y, waited = race((a, call), (b, call))
    check('two deliveries of one event: the second waits for the first', waited, True)
    check('two deliveries of one event: one applies, one is a replay', (x['status'], y['status']), ('applied', 'replayed'))
    check('the change superseded version 1 and kept it', rows(studio), [
        ('1', '51', 'evt_settle', str(T0), str(T0 + 1000), 'evt_change'),
        ('2', '88', 'evt_change', str(T0 + 1000), None, None)])
    check('an unchanged meter kept its row and wrote no new version', rows(studio, 'space_crm'), [('1', '9000', 'evt_settle', str(T0), None, None)])
    check('history shows what was current before the change', current(studio, T0 + 500), '51')
    check('and what is current after it', current(studio, T0 + 1005), '88')

    # 6. The unique index is the last lock: two raw inserts for one (event, meter) cannot both land.
    insert = lambda c, version: c.q(
        f"insert into public.space_plan_allocations (space_id, feature_key, quantity, source_kind, stripe_subscription_id, source_event_id, version, effective_from, effective_to) "
        f"values ('{other}', 'space_qr', 7, 'mix', 'sub_x', 'evt_raw', {version}, {ts(T0)}, {ts(T0 + 1)}) returning 'inserted'")
    out = {}
    a.q('begin')
    out['a'] = insert(a, 1)
    t = threading.Thread(target=lambda: out.__setitem__('b', b.q(
        f"insert into public.space_plan_allocations (space_id, feature_key, quantity, source_kind, stripe_subscription_id, source_event_id, version, effective_from, effective_to) "
        f"values ('{other}', 'space_qr', 7, 'mix', 'sub_x', 'evt_raw', 2, {ts(T0)}, {ts(T0 + 1)})", expect='23505')))
    t.start(); t.join(0.4)
    waited = t.is_alive()
    a.q('commit'); t.join(10)
    check('two concurrent inserts for one source event: the second waits on the unique index', waited, True)
    check('two concurrent inserts for one source event: the second is refused (23505)', (out['a'], out['b']), ('inserted', '23505'))
    check('exactly one row landed', count(other), 1)
    a.q(f"insert into public.space_plan_allocations (space_id, feature_key, quantity, source_kind, stripe_subscription_id, source_event_id, version, effective_from) "
        f"values ('{other}', 'space_qr', 9, 'mix', 'sub_x', 'evt_open_1', 2, {ts(T0)})")
    a.q(f"insert into public.space_plan_allocations (space_id, feature_key, quantity, source_kind, stripe_subscription_id, source_event_id, version, effective_from) "
        f"values ('{other}', 'space_qr', 9, 'mix', 'sub_y', 'evt_open_2', 3, {ts(T0)})", expect='23505')
    check('a second open-ended row for one Space, meter and kind is refused', count(other), 2)
    a.q(f"delete from public.space_plan_allocations where space_id='{other}'")

    # 7. Out of order: an older event is refused, including an old cancel.
    check('an older change is stale', apply(a, studio, 'sub_1', 'evt_late', T0 + 500, MIX)['status'], 'stale')
    check('an older cancel is stale', apply(a, studio, 'sub_1', 'evt_late_cancel', T0 + 10, [])['status'], 'stale')
    check('nothing moved', current(studio, T0 + 1005), '88')

    # 8. Cancel at the end of the term: the rows carry the term end and lapse by themselves.
    r = apply(a, studio, 'sub_1', 'evt_cancel_scheduled', T0 + 3 * DAY, change, close_at=END, period=(T0, END))
    check('scheduling a cancel supersedes every row with one that ends at the term end', (r['status'], r['written'], r['closed']), ('applied', 3, 3))
    check('the purchased quantity holds through the paid term', current(studio, END - 60), '88')
    check('and lapses at the term end with no further write', current(studio, END), None)
    r = apply(a, studio, 'sub_1', 'evt_deleted', END, [])
    check('the final cancellation finds nothing left to close', (r['status'], r['closed']), ('unchanged', 0))
    check('NOTHING IS DELETED: every version ever written is still there', [v[0] for v in rows(studio)], ['1', '2', '3'])

    # 9. An immediate cancel closes the open rows and records the event; its replay closes nothing twice.
    apply(a, other, 'sub_2', 'evt_o_settle', T0, MIX)
    r = apply(a, other, 'sub_2', 'evt_o_deleted', T0 + 9 * DAY, [])
    check('an immediate cancel closes the open rows', (r['status'], r['written'], r['closed']), ('applied', 0, 3))
    check('the closed row names the event that closed it', rows(other), [('1', '51', 'evt_o_settle', str(T0), str(T0 + 9 * DAY), 'evt_o_deleted')])
    check('a replayed cancel is a replay', apply(a, other, 'sub_2', 'evt_o_deleted', T0 + 9 * DAY, [])['status'], 'replayed')

    # 10. Two subscriptions: a late cancel of the old one never closes the newer one's other meters,
    #     and a new subscription buying the same meter supersedes the old row rather than stacking.
    third = a.q("insert into public.spaces default values returning id")
    apply(a, third, 'sub_old', 'evt_t_settle', T0, [('space_qr', 51, 'mix')])
    apply(a, third, 'sub_new', 'evt_t_addon', T0 + 100, [('mindmap_expanded', 24, 'addon'), ('space_qr', 25, 'addon')])
    check('a mix row and an add-on row for one meter may both be current', a.q(
        f"select count(*) from public.space_plan_allocations where space_id='{third}' and feature_key='space_qr' and effective_to is null"), '2')
    check('the reader takes the larger, never the sum', current(third, T0 + 200), '51')
    apply(a, third, 'sub_old', 'evt_t_old_deleted', T0 + 300, [])
    check("the old subscription's cancel closed only its own row", (current(third, T0 + 400), current(third, T0 + 400, 'mindmap_expanded')), ('25', '24'))
    r = apply(a, third, 'sub_newer', 'evt_t_takeover', T0 + 500, [('space_qr', 40, 'addon')])
    check('a newer subscription buying the same meter and kind supersedes the old row', (r['written'], r['closed'], current(third, T0 + 600)), (1, 1, '40'))

    # 11. A duplicate meter in one call never stacks, and bad input is refused.
    fourth = a.q("insert into public.spaces default values returning id")
    apply(a, fourth, 'sub_4', 'evt_f', T0, [('space_qr', 10, 'mix'), ('space_qr', 30, 'mix')])
    check('a duplicate meter in one call keeps the larger, not the sum', rows(fourth), [('1', '30', 'evt_f', str(T0), None, None)])
    a.q(f"select public.apply_space_plan_allocation('{fourth}', 'sub_4', 'evt_bad', {ts(T0 + 1)}, '[{{\"feature_key\":\"space_qr\",\"quantity\":-1,\"source_kind\":\"mix\"}}]'::jsonb)", expect='23514')
    a.q(f"select public.apply_space_plan_allocation('{fourth}', 'sub_4', 'evt_bad', {ts(T0 + 1)}, '[{{\"feature_key\":\"space_qr\",\"quantity\":1,\"source_kind\":\"gift\"}}]'::jsonb)", expect='23514')
    a.q(f"select public.apply_space_plan_allocation('{fourth}', 'sub_4', '', {ts(T0 + 1)}, '[]'::jsonb)", expect='22023')
    check('a refused call wrote and closed nothing', rows(fourth), [('1', '30', 'evt_f', str(T0), None, None)])
    r = apply(a, fourth, 'sub_4', 'evt_f_ended', T0 + 50, [('space_qr', 30, 'mix')], close_at=T0 + 20)
    check('a term that already ended grants nothing and closes what was open', (r['written'], r['closed']), (0, 1))

    # 12. Eight clients, eight different events for one Space at once: every version number is distinct.
    fifth = a.q("insert into public.spaces default values returning id")
    crowd, got = [db.client() for _ in range(8)], []
    threads = [threading.Thread(target=lambda c=c, i=i: got.append(
        apply(c, fifth, 'sub_5', f'evt_crowd_{i}', T0 + 1000, [('space_qr', 10 + i, 'mix')])['status'])) for i, c in enumerate(crowd)]
    [t.start() for t in threads]; [t.join(15) for t in threads]
    check('eight events at once all apply, one after another', sorted(got), ['applied'] * 8)
    check('they wrote eight distinct versions and left exactly one open', (
        a.q(f"select count(distinct version) from public.space_plan_allocations where space_id='{fifth}'"),
        a.q(f"select count(*) from public.space_plan_allocations where space_id='{fifth}' and effective_to is null")), ('8', '1'))

    # 13. Deleting a Space takes its ledger rows with it (the FK), and nothing else.
    a.q(f"delete from public.spaces where id='{fifth}'")
    check('the rows of a deleted Space are gone, the others stand', (count(fifth), count(studio)), (0, 7))

print(f'\n{checks} checks passed.')
