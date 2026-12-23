#!/usr/bin/env python3
"""Lost chargebacks a single seller gives back, on real PostgreSQL 17: one row per dispute, service role only, and
the claim the app makes (lib/commerce/dispute-reversal.ts) goes to one of two connections that ask at once.
Run: PGFIX_DIR=<folder with pgfix.py> python3 test/local-db/order_dispute_reversals.py
Every row is invented."""
import os, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
ORDER = '00000000-0000-4000-8000-000000000001'
T = 'public.commerce_dispute_reversals'
checks = 0


def check(name, got, want):
    global checks
    assert got == want, f'{name}: got {got!r}, wanted {want!r}'
    checks += 1
    print(f'ok  {name}')


with pgfix.database() as db:
    a, b = db.client(), db.client()
    a.q(f"create table commerce_orders(id uuid primary key); insert into commerce_orders values('{ORDER}')")
    for _ in range(2):
        db.migration(a, 'order_dispute_reversals', ROOT)
    check('the migration applies twice', a.q(f'select count(*) from {T}'), '0')
    for role in ('anon', 'authenticated', 'service_role'):
        got = ''.join(a.q(f"select has_table_privilege('{role}', '{T}', '{p}')") for p in ('select', 'insert', 'update', 'delete'))
        check(f'{role} read, insert, update, delete', got, 'tttf' if role == 'service_role' else 'ffff')
    check('row security is on with no policy', a.q(f"select relrowsecurity::text || (select count(*) from pg_policy where polrelid='{T}'::regclass) from pg_class where oid='{T}'::regclass"), 'true0')

    owe = lambda dp, cents=500, expect=None, c=a: c.q(
        f"insert into {T}(dispute_id,order_id,stripe_charge_id,stripe_payment_intent_id,disputed_cents) values('{dp}','{ORDER}','ch_1','pi_1',{cents})", expect=expect)
    owe('dp_1')
    check('it starts owed and due now', a.q(f"select status || attempts || (next_attempt_at <= now()) from {T}"), 'owed0true')
    check('the same dispute is written once', owe('dp_1', expect='23505'), '23505')
    check('a dispute for nothing is refused', owe('dp_0', 0, '23514'), '23514')
    check('an order with one cannot be deleted', a.q('delete from commerce_orders', expect='23503'), '23503')

    sale = lambda pi: f"insert into {T}(dispute_id,stripe_charge_id,stripe_payment_intent_id,disputed_cents) values('dp_t{pi}','ch_2','{pi}',900)"
    a.q(sale('pi_2'))
    check('a ticket or a gift is owed with no order', a.q(f"select (order_id is null)::text || status from {T} where stripe_payment_intent_id='pi_2'"), 'trueowed')
    check('one that names no payment is refused', a.q(sale(''), expect='23514'), '23514')

    for i in range(20):
        owe(f'dp_race{i}')
        gate = threading.Barrier(2); won = []; errors = []
        def claim(c):
            try:
                gate.wait()
                won.append(c.q(f"update {T} set attempts=1, next_attempt_at=now()+interval '10 minutes' where dispute_id='dp_race{i}' and status='owed' and attempts=0 and next_attempt_at<=now() returning dispute_id"))
            except Exception as e: errors.append(e)
        ts = [threading.Thread(target=claim, args=(c,)) for c in (a, b)]
        [x.start() for x in ts]; [x.join() for x in ts]
        if errors: raise errors[0]
        if sorted(x is not None for x in won) != [False, True]: raise AssertionError((i, won))
    check('20 races: one of two workers gets the claim', True, True)
    print(f'{checks} checks passed')
