-- LIVE-4572. The scheduler runs on the server. A Space owner is still a browser role.
begin;
select plan(14);

select is(relrowsecurity, true, 'private schedules require row security')
from pg_class where oid = 'public.flowweb_owner_reviews'::regclass;

select is(count(*), 0::bigint, 'no client policy may expose schedules')
from pg_policy where polrelid = 'public.flowweb_owner_reviews'::regclass;

select is(
  has_table_privilege(role_name, 'public.flowweb_owner_reviews', operation),
  role_name = 'service_role',
  format('%s on private schedules by %s', operation, role_name)
)
from (values ('anon'), ('authenticated'), ('service_role')) as roles(role_name)
cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) as commands(operation);

select * from finish();
rollback;
