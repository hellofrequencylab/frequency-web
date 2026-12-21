-- LIVE-4599. A Fifth Seat reservation is read and written on the server only. A member is still a browser role.
begin;
select plan(28);

select is(relrowsecurity, true, 'seats require row security')
from pg_class where oid = 'public.fifth_seats'::regclass;

select is(count(*), 0::bigint, 'no client policy may expose seats')
from pg_policy where polrelid = 'public.fifth_seats'::regclass;

select is(
  has_table_privilege(role_name, 'public.fifth_seats', operation),
  role_name = 'service_role',
  format('%s on seats by %s', operation, role_name)
)
from (values ('anon'), ('authenticated'), ('service_role')) as roles(role_name)
cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) as commands(operation);

select is(relrowsecurity, true, 'the seat log requires row security')
from pg_class where oid = 'public.fifth_seat_events'::regclass;

select is(count(*), 0::bigint, 'no client policy may expose the seat log')
from pg_policy where polrelid = 'public.fifth_seat_events'::regclass;

-- The log is append only: the service role reads and adds a line, and nobody changes or removes one.
select is(
  has_table_privilege(role_name, 'public.fifth_seat_events', operation),
  role_name = 'service_role' and operation in ('SELECT', 'INSERT'),
  format('%s on the seat log by %s', operation, role_name)
)
from (values ('anon'), ('authenticated'), ('service_role')) as roles(role_name)
cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) as commands(operation);

select * from finish();
rollback;
