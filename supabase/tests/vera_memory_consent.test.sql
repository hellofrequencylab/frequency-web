-- LIVE-4554. Replay writes built before a consent change, including a delayed
-- insert that never saw a context row. No user or test fact survives rollback.
begin;
select plan(16);
select is(has_table_privilege('anon','public.vera_memory_epochs','select'),false,'visitors cannot read generations');
select is(has_table_privilege('authenticated','public.vera_memory_epochs','select'),false,'members cannot read generations');
select is(has_table_privilege('service_role','public.vera_memory_epochs','update'),false,'application cannot mint generations');
select is(has_function_privilege('authenticated','public.guard_vera_memory_write()','execute'),false,'the trigger is not a public RPC');
insert into auth.users(id,email,email_confirmed_at) values ('00000000-0000-4000-b444-000000004554','vera4554@test.local',now());
select set_config('test.vera.member',(select id::text from public.profiles where auth_user_id='00000000-0000-4000-b444-000000004554'),true);

insert into public.consent_records(profile_id,scope,granted) values(current_setting('test.vera.member')::uuid,'analytics',false);
select is((select count(*) from public.vera_memory_epochs where profile_id=current_setting('test.vera.member')::uuid),0::bigint,'unrelated scope leaves memory alone');
insert into public.consent_records(profile_id,scope,granted) values(current_setting('test.vera.member')::uuid,'ai_memory',false);
select throws_ok($q$insert into public.ai_member_context(profile_id) values(current_setting('test.vera.member')::uuid) on conflict(profile_id) do nothing$q$,'42501','Vera memory disabled','a late first insert fails');
select is((select count(*) from public.ai_member_context where profile_id=current_setting('test.vera.member')::uuid),0::bigint,'failed first insert stores nothing');

insert into public.consent_records(profile_id,scope,granted) values(current_setting('test.vera.member')::uuid,'ai_memory',true);
select throws_ok($q$insert into public.ai_member_context(profile_id) values(current_setting('test.vera.member')::uuid)$q$,'40001','Vera memory changed','re-enabling does not revive the old first insert');
select set_config('test.vera.epoch',(select epoch::text from public.vera_memory_epochs where profile_id=current_setting('test.vera.member')::uuid),true);
insert into public.ai_member_context(profile_id,write_epoch,facts)
  values(current_setting('test.vera.member')::uuid,current_setting('test.vera.epoch')::uuid,'{"goals":["draw","read"]}');
select is((select facts->'goals'->>0 from public.ai_member_context where profile_id=current_setting('test.vera.member')::uuid),'draw','new first save succeeds');

insert into public.consent_records(profile_id,scope,granted) values(current_setting('test.vera.member')::uuid,'ai_memory',false);
select throws_ok($q$update public.ai_member_context set summary='late' where profile_id=current_setting('test.vera.member')::uuid$q$,'42501','Vera memory disabled','late digest refused');
select throws_ok($q$update public.ai_member_context set facts='{"goals":["replacement"]}' where profile_id=current_setting('test.vera.member')::uuid$q$,'42501','Vera memory disabled','replacement is not removal');
update public.ai_member_context set facts='{"goals":["draw"]}',summary=null where profile_id=current_setting('test.vera.member')::uuid;
select is((select facts from public.ai_member_context where profile_id=current_setting('test.vera.member')::uuid),'{"goals":["draw"]}'::jsonb,'forget is still permitted');

insert into public.consent_records(profile_id,scope,granted) values(current_setting('test.vera.member')::uuid,'ai_memory',true);
select throws_ok($q$update public.ai_member_context set summary='stale' where profile_id=current_setting('test.vera.member')::uuid$q$,'40001','Vera memory changed','old edit cannot survive off then on');
select set_config('test.vera.epoch',(select epoch::text from public.vera_memory_epochs where profile_id=current_setting('test.vera.member')::uuid),true);
delete from public.ai_member_context where profile_id=current_setting('test.vera.member')::uuid;
select throws_ok($q$insert into public.ai_member_context(profile_id,write_epoch) values(current_setting('test.vera.member')::uuid,current_setting('test.vera.epoch')::uuid)$q$,'40001','Vera memory changed','a delayed write cannot undo erasure');
insert into public.ai_member_context(profile_id,write_epoch)
  select profile_id,epoch from public.vera_memory_epochs where profile_id=current_setting('test.vera.member')::uuid;
select is((select count(*) from public.ai_member_context where profile_id=current_setting('test.vera.member')::uuid),1::bigint,'fresh save after clear succeeds');

insert into public.consent_records(profile_id,scope,granted) values(current_setting('test.vera.member')::uuid,'ai_memory',false);
delete from public.ai_member_context where profile_id=current_setting('test.vera.member')::uuid;
select is((select count(*) from public.ai_member_context where profile_id=current_setting('test.vera.member')::uuid),0::bigint,'clear remains available with memory disabled');
select * from finish();
rollback;
