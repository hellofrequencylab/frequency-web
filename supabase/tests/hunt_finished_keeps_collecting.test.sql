-- pgTAP guard for migration 20270346650000_hunt_finished_keeps_collecting.sql (FH-050S).
-- Owner ruling 2026-11-29: "Finished, keep collecting stops". keeps_collecting: a completed run
-- credits a stop it has not credited and stays exactly as finished as it was; a visit held for review
-- on a completed run can still be approved; a withdrawn or expired run is refused as before.
begin;
select plan(11);

insert into public.profiles (id, display_name, handle) values
  ('00000000-0000-4000-a150-000000000001', 'FH050S Player', 'fh050s-p'),
  ('00000000-0000-4000-a150-000000000002', 'FH050S Staff', 'fh050s-s'),
  ('00000000-0000-4000-a150-000000000003', 'FH050S Gone', 'fh050s-g'),
  ('00000000-0000-4000-a150-000000000004', 'FH050S Late', 'fh050s-l');
insert into public.hunts (id, slug, owner_profile_id) values
  ('00000000-0000-4000-a150-0000000000a1', 'fh050s-passport', '00000000-0000-4000-a150-000000000002');
insert into public.hunt_versions (id, hunt_id, version_no, status, content_hash, published_at) values
  ('00000000-0000-4000-a150-0000000000b1', '00000000-0000-4000-a150-0000000000a1', 1, 'published', 'hash-fh050s-1', now());
update public.hunts set status = 'live', current_version_id = '00000000-0000-4000-a150-0000000000b1' where id = '00000000-0000-4000-a150-0000000000a1';

insert into public.hunt_missions (version_id, hunt_id, mission_key, title, required_assurance) values
  ('00000000-0000-4000-a150-0000000000b1', '00000000-0000-4000-a150-0000000000a1', 'stop-1', 'One', 'signed_node'),
  ('00000000-0000-4000-a150-0000000000b1', '00000000-0000-4000-a150-0000000000a1', 'stop-2', 'Two', 'signed_node'),
  ('00000000-0000-4000-a150-0000000000b1', '00000000-0000-4000-a150-0000000000a1', 'stop-3', 'Three, staff', 'staff');
insert into public.hunt_nodes (id, hunt_id) values
  ('00000000-0000-4000-a150-0000000000f1', '00000000-0000-4000-a150-0000000000a1'),
  ('00000000-0000-4000-a150-0000000000f2', '00000000-0000-4000-a150-0000000000a1'),
  ('00000000-0000-4000-a150-0000000000f3', '00000000-0000-4000-a150-0000000000a1');
insert into public.hunt_placements (id, hunt_id, hunt_node_id, slug, medium) values
  ('00000000-0000-4000-a150-0000000000c1', '00000000-0000-4000-a150-0000000000a1', '00000000-0000-4000-a150-0000000000f1', 'fh050s-one', 'qr'),
  ('00000000-0000-4000-a150-0000000000c2', '00000000-0000-4000-a150-0000000000a1', '00000000-0000-4000-a150-0000000000f2', 'fh050s-two', 'qr'),
  ('00000000-0000-4000-a150-0000000000c3', '00000000-0000-4000-a150-0000000000a1', '00000000-0000-4000-a150-0000000000f3', 'fh050s-three', 'qr');
insert into public.hunt_mission_placements (version_id, hunt_id, mission_key, placement_id, evidence_policy) values
  ('00000000-0000-4000-a150-0000000000b1', '00000000-0000-4000-a150-0000000000a1', 'stop-1', '00000000-0000-4000-a150-0000000000c1', '{}'::jsonb),
  ('00000000-0000-4000-a150-0000000000b1', '00000000-0000-4000-a150-0000000000a1', 'stop-2', '00000000-0000-4000-a150-0000000000c2', '{}'::jsonb),
  ('00000000-0000-4000-a150-0000000000b1', '00000000-0000-4000-a150-0000000000a1', 'stop-3', '00000000-0000-4000-a150-0000000000c3', '{"hold_for_review": true}'::jsonb);
insert into public.hunt_runs (id, hunt_id, version_id, subject_profile_id, state, completed_at) values
  ('00000000-0000-4000-a150-0000000000d1', '00000000-0000-4000-a150-0000000000a1', '00000000-0000-4000-a150-0000000000b1', '00000000-0000-4000-a150-000000000001', 'active', null),
  ('00000000-0000-4000-a150-0000000000d3', '00000000-0000-4000-a150-0000000000a1', '00000000-0000-4000-a150-0000000000b1', '00000000-0000-4000-a150-000000000003', 'withdrawn', null),
  ('00000000-0000-4000-a150-0000000000d4', '00000000-0000-4000-a150-0000000000a1', '00000000-0000-4000-a150-0000000000b1', '00000000-0000-4000-a150-000000000004', 'expired', null);

-- The player credits one stop, and the app marks the run finished (lib/hunts/run-finish.ts).
select is(
  (public.hunt_claim_apply('00000000-0000-4000-a150-000000000001', '00000000-0000-4000-a150-0000000000d1', 'stop-1',
    '00000000-0000-4000-a150-0000000000c1', 'ev-1', 'signed_node', 'key-fh050s-01', 'hash-fh050s-req-01'))->>'result',
  'credited', 'an active run credits a stop');
update public.hunt_runs set state = 'completed', completed_at = '2026-11-29T12:00:00Z'
 where id = '00000000-0000-4000-a150-0000000000d1';

-- keeps_collecting: the finished run credits a stop it skipped.
select is(
  (public.hunt_claim_apply('00000000-0000-4000-a150-000000000001', '00000000-0000-4000-a150-0000000000d1', 'stop-2',
    '00000000-0000-4000-a150-0000000000c2', 'ev-2', 'signed_node', 'key-fh050s-02', 'hash-fh050s-req-02'))->>'result',
  'credited', 'a completed run credits a stop it has not credited');
select is((select count(*)::int from public.hunt_progress where run_id = '00000000-0000-4000-a150-0000000000d1'), 2,
  'the credit is written');
select is((select state from public.hunt_runs where id = '00000000-0000-4000-a150-0000000000d1'), 'completed',
  'the run stays completed');
select is((select completed_at from public.hunt_runs where id = '00000000-0000-4000-a150-0000000000d1'), '2026-11-29T12:00:00Z'::timestamptz,
  'and completed_at is the first finish, unchanged');
select is(
  (public.hunt_claim_apply('00000000-0000-4000-a150-000000000001', '00000000-0000-4000-a150-0000000000d1', 'stop-2',
    '00000000-0000-4000-a150-0000000000c2', 'ev-2b', 'signed_node', 'key-fh050s-03', 'hash-fh050s-req-03'))->>'result',
  'already_credited', 'the same stop again reads already_credited');

-- A visit held for staff review on the finished run is still approved.
select is(
  (public.hunt_claim_apply('00000000-0000-4000-a150-000000000001', '00000000-0000-4000-a150-0000000000d1', 'stop-3',
    '00000000-0000-4000-a150-0000000000c3', 'ev-3', 'signed_node', 'key-fh050s-04', 'hash-fh050s-req-04'))->>'result',
  'held', 'a completed run can have a visit held for review');
select is(
  (public.hunt_claim_review(
    (select id from public.hunt_claims where run_id = '00000000-0000-4000-a150-0000000000d1' and mission_key = 'stop-3'),
    '00000000-0000-4000-a150-000000000002', 'approve', 'Staff saw the player', 'key-fh050s-05', 'hash-fh050s-req-05'))->>'result',
  'credited', 'and staff can approve it');
select is((select completed_at from public.hunt_runs where id = '00000000-0000-4000-a150-0000000000d1'), '2026-11-29T12:00:00Z'::timestamptz,
  'the approval leaves the finish alone');

-- A run that was withdrawn or expired is refused as before.
select is(
  (public.hunt_claim_apply('00000000-0000-4000-a150-000000000003', '00000000-0000-4000-a150-0000000000d3', 'stop-1',
    '00000000-0000-4000-a150-0000000000c1', 'ev-w', 'signed_node', 'key-fh050s-06', 'hash-fh050s-req-06'))->>'result',
  'run_not_active', 'a withdrawn run is refused');
select is(
  (public.hunt_claim_apply('00000000-0000-4000-a150-000000000004', '00000000-0000-4000-a150-0000000000d4', 'stop-1',
    '00000000-0000-4000-a150-0000000000c1', 'ev-x', 'signed_node', 'key-fh050s-07', 'hash-fh050s-req-07'))->>'result',
  'run_not_active', 'an expired run is refused');

select * from finish();
rollback;
