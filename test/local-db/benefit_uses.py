"""A member benefit's use limit on a real, disposable PostgreSQL. No network, no Stripe, no shared database.

The benefit tables, reserve/settle/refund_ticket_atomic and the new migration are the repo's own SQL; only
their neighbours are stand-ins. Every row is invented.

Run:  PGFIX_DIR=<folder with pgfix.py> python3 test/local-db/benefit_uses.py
"""
import json, os, re, sys, threading
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, os.environ.get('PGFIX_DIR', ''))
try:
    import pgfix
except ImportError:
    sys.exit('PGFIX_DIR must name the folder holding pgfix.py (the disposable Postgres helper).')
MIG = ROOT / 'supabase/migrations'
def src(v): return next(MIG.glob(v + '*.sql')).read_text()
def fn(v, name):
    m = re.search(r'create (?:or replace )?function public\.' + name + r'\(.*?\n\$(\w*)\$;', src(v), re.S)
    assert m, (v, name)
    return m.group(0)
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
SPACE, MIA, SAM, EV, EV2, BEN, FREE = (uid(i) for i in range(1, 8))
passed = 0
def check(label, got, want):
    global passed
    assert got == want, f'{label}: got {got!r}, wanted {want!r}'
    passed += 1; print('  ok ', label)

with pgfix.database() as db:
    a, b = db.client(), db.client()
    a.q("""create table spaces(id uuid primary key); create table profiles(id uuid primary key);
      create table space_membership_tiers(id uuid primary key);
      create table events(id uuid primary key, is_cancelled boolean not null default false);
      create table event_ticket_types(id uuid primary key, quantity int, sold int not null default 0);
      create table event_tickets(id uuid primary key default gen_random_uuid(), event_id uuid, ticket_type_id uuid, qty int, entity_id uuid,
        buyer_profile_id uuid, guest_email text, status text not null default 'pending', amount_cents int, platform_fee_cents int, currency text,
        stripe_checkout_session_id text unique, stripe_payment_intent_id text, succeeded_at timestamptz, refunded_at timestamptz,
        payment_processing_at timestamptz, created_at timestamptz not null default now());
      create table event_rsvps(id uuid primary key default gen_random_uuid(), event_id uuid references events(id) on delete cascade,
        profile_id uuid, status text not null, attended_at timestamptz, unique(event_id, profile_id));
      grant usage on schema public to anon, authenticated, service_role;
      alter default privileges in schema public grant all on tables to anon, authenticated, service_role;""")
    a.q(src('20270345004800'))
    a.q(fn('20270345004700', 'reserve_ticket_atomic')); a.q(fn('20270345004700', 'settle_ticket_atomic')); a.q(fn('20270345001700', 'refund_ticket_atomic'))
    mig = src('20270404060000'); a.q(mig); a.q(mig)
    a.q(f"""insert into spaces values('{SPACE}'); insert into profiles values('{MIA}'),('{SAM}'); insert into events(id) values('{EV}'),('{EV2}');
      insert into space_member_benefits(id,space_id,kind,value,label,max_uses,period) values
        ('{BEN}','{SPACE}','percent',1500,'15% off',1,'month'),('{FREE}','{SPACE}','included',0,'Guest pass',1,'month')""")

    def hold(key, who=MIA, ben=BEN, period='2026-12', c=a):
        r = json.loads(c.q(f"select hold_benefit_use('{ben}','{who}','{period}','{key}',8500,60)"))
        return 'ok' if r['reserved'] else r['reason']
    # The app's own count (countRedemptions).
    def used(who=MIA, ben=BEN, period='2026-12'):
        return int(a.q(f"select count(*) from space_benefit_redemptions where benefit_id='{ben}' and member_profile_id='{who}' and period_key='{period}' and held_until is null and released_at is null"))
    def ticket(cs, who=MIA): a.q(f"select reserve_ticket_atomic(null,'{EV}','{who}',2,17000,0,'usd','{cs}')")
    def settle(cs, c=a): return len(c.rows(f"select id from settle_ticket_atomic('{cs}','pi_{cs}')"))
    def refund(cs): return len(a.rows(f"select id from refund_ticket_atomic('pi_{cs}')"))
    def clear(): a.q('delete from space_benefit_redemptions; delete from event_rsvps; delete from event_tickets')

    print('1. who may')
    for role in ('anon', 'authenticated'):
        for f in ('hold_benefit_use(uuid,uuid,text,text,integer,integer)', 'release_benefit_use(text)'):
            check(f'{role} cannot call {f.split("(")[0]}', a.q(f"select has_function_privilege('{role}','public.{f}','execute')"), 'f')

    print('2. a paid ticket')
    check('an open checkout is a hold, not a use', (hold('ticket:cs1'), used()), ('ok', 0))
    ticket('cs1')
    check('a second checkout cannot have the same use', hold('ticket:cs2'), 'held')
    check('another member has their own', hold('ticket:cs_sam', SAM), 'ok')
    check('another month has its own', hold('ticket:cs_jan', period='2027-01'), 'ok')
    check('paying makes it one use, for two tickets', (settle('cs1'), used()), (1, 1))
    check('the same payment event again changes nothing', (settle('cs1'), used()), (0, 1))
    check('asking again for a finished purchase does not reopen it', (hold('ticket:cs1'), used()), ('ok', 1))
    check('giving back a hold never touches a finished use', (a.q("select release_benefit_use('ticket:cs1')"), used()), ('f', 1))
    check('the limit is spent', hold('ticket:cs2'), 'used')
    check('a refund gives the use back', (refund('cs1'), used()), (1, 0))
    check('a late replay of the payment does not take it again', (settle('cs1'), used()), (0, 0))
    check('and the member can use it', hold('ticket:cs3'), 'ok')
    clear()

    print('3. checkouts that never finish')
    hold('ticket:cs4'); ticket('cs4'); a.q("update event_tickets set status='failed' where stripe_checkout_session_id='cs4' and status='pending'")
    check('an abandoned checkout gives it back', (used(), hold('ticket:cs5')), (0, 'ok'))
    a.q("update space_benefit_redemptions set held_until=now()-interval '1 minute' where source_key='ticket:cs5'"); ticket('cs5')
    check('a hold that ran out blocks nobody', hold('ticket:cs6'), 'ok')
    check('money that arrives after it ran out is still counted', (settle('cs5'), used()), (1, 1))
    clear()
    hold('ticket:cs7'); ticket('cs7'); a.q("update event_tickets set payment_processing_at=now() where stripe_checkout_session_id='cs7'")
    check('a bank payment keeps its hold for days', a.q("select held_until > now()+interval '7 days' from space_benefit_redemptions where source_key='ticket:cs7'"), 't')
    clear()

    print('4. a free claim')
    claim = f'claim:{EV}:{MIA}'
    rsvp = lambda s, ev=EV: a.q(f"insert into event_rsvps(event_id,profile_id,status) values('{ev}','{MIA}','{s}') on conflict (event_id,profile_id) do update set status=excluded.status")
    check('claiming takes the use', (hold(claim, ben=FREE), rsvp('going'), used(ben=FREE)), ('ok', None, 1))
    check('a second event is refused', hold(f'claim:{EV2}:{MIA}', ben=FREE), 'used')
    rsvp('not_going'); check('giving up the place gives it back', used(ben=FREE), 0)
    hold(claim, ben=FREE); rsvp('waitlist'); rsvp('going')
    check('coming back is one use, through the waitlist too', used(ben=FREE), 1)
    a.q('update event_rsvps set attended_at=now()'); rsvp('not_going')
    check('someone who was checked in keeps it spent', used(ben=FREE), 1)
    clear(); hold(claim, ben=FREE); rsvp('going'); a.q(f"update events set is_cancelled=true where id='{EV}'")
    check('a cancelled event gives it back', used(ben=FREE), 0)
    clear(); rsvp('going', EV2); check('an ordinary RSVP counts nothing', a.q('select count(*) from space_benefit_redemptions'), '0')

    print('5. at the same moment')
    def race(*jobs):
        gate, out = threading.Barrier(len(jobs)), [None] * len(jobs)
        def run(i):
            gate.wait(); out[i] = jobs[i]()
        ts = [threading.Thread(target=run, args=(i,)) for i in range(len(jobs))]
        [t.start() for t in ts]; [t.join() for t in ts]
        return out
    wins = []
    for i in range(25):
        clear(); wins.append(sorted(race(lambda: hold(f'ticket:x{i}'), lambda: hold(f'ticket:y{i}', c=b))))
    check('25 races for the last use have one winner each', all(w == ['held', 'ok'] for w in wins), True)
    clear(); hold('ticket:cs9'); ticket('cs9')
    check('one payment event arriving twice at once is one use', (sorted(race(lambda: settle('cs9'), lambda: settle('cs9', b))), used()), ([0, 1], 1))
print(f'{passed} checks passed on real PostgreSQL')
