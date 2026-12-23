#!/usr/bin/env python3
"""Chargebacks on tickets and gifts on real PostgreSQL 17: held while open, released when won, refunded once
when lost, in any order, any number of times, and at the same moment from two connections.
Run: PGFIX_DIR=<folder with pgfix.py> python3 test/local-db/sale_disputes.py
Every row is invented. The functions come from the repo's own migrations over minimal stub tables."""
import json, os, re, sys, threading
from pathlib import Path

d = os.environ.get('PGFIX_DIR')
if not d or not Path(d, 'pgfix.py').exists():
    sys.exit('Set PGFIX_DIR to the folder that holds pgfix.py (the disposable local PostgreSQL helper).')
sys.path.insert(0, d)
import pgfix

ROOT = Path(__file__).resolve().parents[2]
uid = lambda n: f'00000000-0000-4000-8000-{n:012d}'
HOST, MIA, EV, TIER, SP = (uid(i) for i in range(1, 6))
checks = 0


def check(name, got, want):
    global checks
    assert got == want, f'{name}: got {got!r}, wanted {want!r}'
    checks += 1
    print(f'ok  {name}')


STUBS = """
create table profiles(id uuid primary key, display_name text);
create table spaces(id uuid primary key);
create table events(id uuid primary key, is_cancelled boolean not null default false);
create table zap_config(action_type text primary key, zaps_amount int, daily_cap int, description text);
create table event_ticket_types(id uuid primary key, sold int not null default 0);
create table event_tickets(id uuid primary key default gen_random_uuid(), event_id uuid references events(id), ticket_type_id uuid, qty int default 1,
  buyer_profile_id uuid references profiles(id), guest_email text, status text not null default 'succeeded', refunded_at timestamptz,
  transferred_at timestamptz, entity_id uuid, platform_fee_cents int default 0, currency text default 'usd', amount_cents int not null default 4400,
  stripe_payment_intent_id text, attended_at timestamptz, attended_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default clock_timestamp());
create table event_rsvps(id uuid primary key default gen_random_uuid(), event_id uuid references events(id), profile_id uuid references profiles(id),
  guest_email text, status text not null default 'going', approval_status text not null default 'none',
  from_ticket_id uuid references event_tickets(id) on delete set null,
  attended_at timestamptz, attended_by uuid references profiles(id) on delete set null);
create table space_donations(id uuid primary key default gen_random_uuid(), space_id uuid, amount_cents int not null, status text not null default 'succeeded',
  refunded_at timestamptz, stripe_payment_intent_id text);
create function extensions.gen_random_bytes(n int) returns bytea language sql volatile
  as $$ select substr(decode(md5(random()::text) || md5(random()::text), 'hex'), 1, n) $$;
"""
seats = (ROOT / 'supabase/migrations/20270345005100_a_paid_ticket_is_a_seat_in_the_room.sql').read_text()
REFUND = re.search(r'create or replace function public\.refund_ticket_atomic.*?\$function\$;', seats, re.S).group(0)
FN = 'public.record_sale_dispute(text, text, text, integer)'

with pgfix.database() as db:
    a, b = db.client(), db.client()
    a.q(STUBS)
    for m in ('space_loyalty', 'loyalty_regulars_layer', 'door_admits_one_person_once', 'sale_disputes', 'sale_disputes'):
        db.migration(a, m, ROOT)
    a.q(REFUND)
    check('the migration applies twice', a.q("select count(*) from pg_proc where proname='record_sale_dispute'"), '1')
    for role, want in (('anon', 'f'), ('authenticated', 'f'), ('service_role', 't')):
        check(f'{role} may record a chargeback: {want}', a.q(f"select has_function_privilege('{role}', '{FN}', 'execute')"), want)
        check(f'{role} may write the table: f', a.q(f"select has_table_privilege('{role}', 'public.sale_disputes', 'insert')"), 'f')
    a.q(f"insert into profiles values('{HOST}','Sample Host'),('{MIA}','Mia'); insert into events(id) values('{EV}'); insert into event_ticket_types values('{TIER}', 10)")

    say = lambda dp, pi, outcome, cents=4400, c=a: c.q(f"select record_sale_dispute('{dp}','{pi}','{outcome}',{cents})")
    held = lambda pi, t='event_tickets': a.q(f"select status || ':' || (disputed_at is not null) from {t} where stripe_payment_intent_id='{pi}'")
    sold = lambda: a.q(f"select sold from event_ticket_types where id='{TIER}'")
    door = lambda t: json.loads(a.q(f"select door_admit_seat('{EV}','ticket','{t}','{HOST}')"))

    def ticket(pi, owner='null'):
        return a.q(f"insert into event_tickets(event_id,ticket_type_id,guest_email,buyer_profile_id,stripe_payment_intent_id) values('{EV}','{TIER}','{pi}@example.test',{owner},'{pi}') returning id")

    t = ticket('pi_won')
    check('an open chargeback holds the ticket', (say('dp_won', 'pi_won', 'open'), held('pi_won')), ('open', 'succeeded:true'))
    check('and keeps its seat', sold(), '10')
    check('the door refuses it', door(t), {'outcome': 'refused', 'reason': 'not_valid'})
    first = a.q("select disputed_at from event_tickets where stripe_payment_intent_id='pi_won'")
    check('the same event again changes nothing', (say('dp_won', 'pi_won', 'open'), a.q("select disputed_at from event_tickets where stripe_payment_intent_id='pi_won'")), ('open', first))
    check('winning releases it', (say('dp_won', 'pi_won', 'won'), held('pi_won')), ('clear', 'succeeded:false'))
    check('a late "opened" cannot hold it again', (say('dp_won', 'pi_won', 'open'), held('pi_won')), ('clear', 'succeeded:false'))
    check('a repeated or contradicting outcome cannot undo it', (say('dp_won', 'pi_won', 'lost'), held('pi_won')), ('clear', 'succeeded:false'))
    check('the door lets it in', door(t)['outcome'], 'admitted')

    t = ticket('pi_rsvp', f"'{MIA}'")
    r = a.q(f"insert into event_rsvps(event_id,profile_id) values('{EV}','{MIA}') returning id")
    say('dp_rsvp', 'pi_rsvp', 'open')
    check("the member's own RSVP pass does not walk a held ticket in",
          json.loads(a.q(f"select door_admit_seat('{EV}','rsvp','{r}','{HOST}')"))['outcome'], 'refused')

    ticket('pi_lost')
    a.q(f"insert into event_rsvps(event_id,guest_email,from_ticket_id) select '{EV}', guest_email, id from event_tickets where stripe_payment_intent_id='pi_lost'")
    check('lost, with no "opened" ever seen', (say('dp_lost', 'pi_lost', 'lost'), held('pi_lost')), ('lost', 'succeeded:true'))
    refund = "select count(*) from refund_ticket_atomic('pi_lost')"
    check('the refund record flips it once', (a.q(refund), a.q(refund), held('pi_lost'), sold()), ('1', '0', 'refunded:true', '9'))
    check('and gives the seat back', a.q("select count(*) from event_rsvps where from_ticket_id is not null"), '0')
    check('replaying the loss is quiet', (say('dp_lost', 'pi_lost', 'lost'), a.q(refund), sold()), ('lost', '0', '9'))

    gift = lambda pi, cents=5000: a.q(f"insert into space_donations(space_id,amount_cents,stripe_payment_intent_id) values('{SP}',{cents},'{pi}')")
    gift('pi_gift')
    check('a gift is held', (say('dp_g', 'pi_gift', 'open', 5000), held('pi_gift', 'space_donations')), ('open', 'succeeded:true'))
    check('a second chargeback on it is won, the first still holds it', (say('dp_g2', 'pi_gift', 'won', 5000), held('pi_gift', 'space_donations')), ('open', 'succeeded:true'))
    check('then the first is won', (say('dp_g', 'pi_gift', 'won', 5000), held('pi_gift', 'space_donations')), ('clear', 'succeeded:false'))
    gift('pi_part')
    check('a chargeback for part of a gift is recorded and holds nothing', (say('dp_p', 'pi_part', 'open', 2000), held('pi_part', 'space_donations')), ('partial', 'succeeded:false'))
    check('unless the rest was already refunded', (say('dp_p', 'pi_part', 'open', 5000), held('pi_part', 'space_donations')), ('open', 'succeeded:true'))
    check('a payment that is neither is left alone', (say('dp_x', 'pi_order', 'lost'), a.q("select count(*) from sale_disputes where dispute_id='dp_x'")), ('none', '0'))
    try:
        say('dp_g', 'pi_part', 'lost', 5000); wrong = 'accepted'
    except Exception as e:
        wrong = 'refused' if 'another payment' in str(e) else str(e)
    check('one dispute cannot be moved to another payment', wrong, 'refused')

    for i in range(20):
        pi = f'pi_race{i}'; ticket(pi)
        gate = threading.Barrier(2); errors = []
        def run(c, outcome):
            gate.wait()
            try: say(f'dp_race{i}', pi, outcome, 4400, c)
            except Exception as e: errors.append(e)
        ts = [threading.Thread(target=run, args=x) for x in ((a, 'open'), (b, 'won'))]
        [x.start() for x in ts]; [x.join() for x in ts]
        if errors: raise errors[0]
        if held(pi) != 'succeeded:false': raise AssertionError((i, held(pi)))
    check('20 races: opened and won at once always ends released', True, True)
    print(f'{checks} checks passed')
