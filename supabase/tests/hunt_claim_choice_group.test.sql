-- pgTAP guard for migration 20270346640000_hunt_claim_choice_group.sql (FH-042T).
-- Owner ruling 2026-11-29: the claim command itself refuses a second branch of a fork (choice_group).
-- One fork with two branches (left, right) and a stop outside it. The run row is locked for the whole
-- command, so of two branches claimed at once the second runs after the first has committed: that is
-- the order tested here, first as the player door sends it (with the progress count it read before the
-- first credit) and then as a caller that evaluated nothing sends it (no count).
begin;
select plan(11);

insert into public.profiles (id, display_name, handle) values
  ('00000000-0000-4000-a142-000000000001', 'FH042T A', 'fh042t-a'),
  ('00000000-0000-4000-a142-000000000002', 'FH042T B', 'fh042t-b');
insert into public.hunts (id, slug, owner_profile_id) values
  ('00000000-0000-4000-a142-0000000000a1', 'fh042t-fork', '00000000-0000-4000-a142-000000000001');
insert into public.hunt_versions (id, hunt_id, version_no, status, content_hash, published_at) values
  ('00000000-0000-4000-a142-0000000000b1', '00000000-0000-4000-a142-0000000000a1', 1, 'published', 'hash-fh042t-1', now());
update public.hunts set status = 'live', current_version_id = '00000000-0000-4000-a142-0000000000b1' where id = '00000000-0000-4000-a142-0000000000a1';

insert into public.hunt_missions (version_id, hunt_id, mission_key, title, required_assurance, choice_group) values
  ('00000000-0000-4000-a142-0000000000b1', '00000000-0000-4000-a142-0000000000a1', 'left', 'Left branch', 'signed_node', 'fork-1'),
  ('00000000-0000-4000-a142-0000000000b1', '00000000-0000-4000-a142-0000000000a1', 'right', 'Right branch', 'signed_node', 'fork-1'),
  ('00000000-0000-4000-a142-0000000000b1', '00000000-0000-4000-a142-0000000000a1', 'after', 'After the fork', 'signed_node', null);
insert into public.hunt_nodes (id, hunt_id) values
  ('00000000-0000-4000-a142-0000000000f1', '00000000-0000-4000-a142-0000000000a1'),
  ('00000000-0000-4000-a142-0000000000f2', '00000000-0000-4000-a142-0000000000a1'),
  ('00000000-0000-4000-a142-0000000000f3', '00000000-0000-4000-a142-0000000000a1');
insert into public.hunt_placements (id, hunt_id, hunt_node_id, slug, medium) values
  ('00000000-0000-4000-a142-0000000000c1', '00000000-0000-4000-a142-0000000000a1', '00000000-0000-4000-a142-0000000000f1', 'fh042t-left', 'qr'),
  ('00000000-0000-4000-a142-0000000000c2', '00000000-0000-4000-a142-0000000000a1', '00000000-0000-4000-a142-0000000000f2', 'fh042t-right', 'qr'),
  ('00000000-0000-4000-a142-0000000000c3', '00000000-0000-4000-a142-0000000000a1', '00000000-0000-4000-a142-0000000000f3', 'fh042t-after', 'qr');
insert into public.hunt_mission_placements (version_id, hunt_id, mission_key, placement_id) values
  ('00000000-0000-4000-a142-0000000000b1', '00000000-0000-4000-a142-0000000000a1', 'left', '00000000-0000-4000-a142-0000000000c1'),
  ('00000000-0000-4000-a142-0000000000b1', '00000000-0000-4000-a142-0000000000a1', 'right', '00000000-0000-4000-a142-0000000000c2'),
  ('00000000-0000-4000-a142-0000000000b1', '00000000-0000-4000-a142-0000000000a1', 'after', '00000000-0000-4000-a142-0000000000c3');
insert into public.hunt_runs (id, hunt_id, version_id, subject_profile_id) values
  ('00000000-0000-4000-a142-0000000000d1', '00000000-0000-4000-a142-0000000000a1', '00000000-0000-4000-a142-0000000000b1', '00000000-0000-4000-a142-000000000001'),
  ('00000000-0000-4000-a142-0000000000d2', '00000000-0000-4000-a142-0000000000a1', '00000000-0000-4000-a142-0000000000b1', '00000000-0000-4000-a142-000000000002');

-- Both branches were read as open with no progress (expected count 0). The left one lands first.
select is(
  (public.hunt_claim_apply('00000000-0000-4000-a142-000000000001', '00000000-0000-4000-a142-0000000000d1', 'left',
    '00000000-0000-4000-a142-0000000000c1', 'ev-left', 'signed_node', 'key-fh042t-01', 'hash-fh042t-req-01', 0))->>'result',
  'credited', 'the first branch of a choice_group is credited');
-- The second of the two, as the player door sends it: its count is from before the first credit.
select is(
  (public.hunt_claim_apply('00000000-0000-4000-a142-000000000001', '00000000-0000-4000-a142-0000000000d1', 'right',
    '00000000-0000-4000-a142-0000000000c2', 'ev-right', 'signed_node', 'key-fh042t-02', 'hash-fh042t-req-02', 0))->>'result',
  'stale_progress', 'the second branch claimed at once is stopped by the progress count under the run lock');
-- The same claim with a fresh count, or with none at all (a caller that evaluated nothing).
select is(
  (public.hunt_claim_apply('00000000-0000-4000-a142-000000000001', '00000000-0000-4000-a142-0000000000d1', 'right',
    '00000000-0000-4000-a142-0000000000c2', 'ev-right', 'signed_node', 'key-fh042t-03', 'hash-fh042t-req-03', 1))->>'result',
  'choice_taken', 'with a fresh count the command itself refuses the second branch');
select is(
  (public.hunt_claim_apply('00000000-0000-4000-a142-000000000001', '00000000-0000-4000-a142-0000000000d1', 'right',
    '00000000-0000-4000-a142-0000000000c2', 'ev-right', 'signed_node', 'key-fh042t-04', 'hash-fh042t-req-04'))->>'result',
  'choice_taken', 'and with no count at all');
select is((select count(*)::int from public.hunt_progress where run_id = '00000000-0000-4000-a142-0000000000d1'), 1,
  'the run holds one credit');
select is((select count(*)::int from public.hunt_claims where run_id = '00000000-0000-4000-a142-0000000000d1' and mission_key = 'right'), 0,
  'the refusal writes no claim');
select is((select count(*)::int from public.hunt_command_keys where idempotency_key in ('key-fh042t-03', 'key-fh042t-04')), 0,
  'and stores no command key');
-- A stop outside the fork is unaffected, and the same branch again is still already_credited.
select is(
  (public.hunt_claim_apply('00000000-0000-4000-a142-000000000001', '00000000-0000-4000-a142-0000000000d1', 'after',
    '00000000-0000-4000-a142-0000000000c3', 'ev-after', 'signed_node', 'key-fh042t-05', 'hash-fh042t-req-05'))->>'result',
  'credited', 'a stop outside the choice_group is credited as before');
select is(
  (public.hunt_claim_apply('00000000-0000-4000-a142-000000000001', '00000000-0000-4000-a142-0000000000d1', 'left',
    '00000000-0000-4000-a142-0000000000c1', 'ev-left-2', 'signed_node', 'key-fh042t-06', 'hash-fh042t-req-06'))->>'result',
  'already_credited', 'the chosen branch again reads already_credited');
-- Another player's run makes its own choice.
select is(
  (public.hunt_claim_apply('00000000-0000-4000-a142-000000000002', '00000000-0000-4000-a142-0000000000d2', 'right',
    '00000000-0000-4000-a142-0000000000c2', 'ev-right-b', 'signed_node', 'key-fh042t-07', 'hash-fh042t-req-07'))->>'result',
  'credited', 'a different run may take the other branch');
-- A reversed credit does not hold the choice.
update public.hunt_progress set disposition = 'reversed'
 where run_id = '00000000-0000-4000-a142-0000000000d2' and mission_key = 'right';
select is(
  (public.hunt_claim_apply('00000000-0000-4000-a142-000000000002', '00000000-0000-4000-a142-0000000000d2', 'left',
    '00000000-0000-4000-a142-0000000000c1', 'ev-left-b', 'signed_node', 'key-fh042t-08', 'hash-fh042t-req-08'))->>'result',
  'credited', 'a reversed credit does not take the choice');

select * from finish();
rollback;
