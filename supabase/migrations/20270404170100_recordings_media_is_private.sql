-- Airwaves private playback, second step.
-- Apply only after verifying signed playback for all existing A/V consumers.
-- Never roll back to public reads. Disable access rules if a rollout must stop.
begin;
update storage.buckets set public = false where id = 'recordings-media';
do $$ begin
  if not exists (select 1 from storage.buckets where id='recordings-media' and public=false) then
    raise exception 'recordings-media is missing';
  end if;
end $$;
drop policy if exists airwaves_private_reads on storage.objects;
create policy airwaves_private_reads on storage.objects as restrictive for select
  to anon, authenticated using (bucket_id is distinct from 'recordings-media');
commit;
