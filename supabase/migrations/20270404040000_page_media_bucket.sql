-- page-media: the public home for audio and video an owner places ON A PAGE.
--
-- 20270404160200 makes `recordings-media` private, because it holds paid and members-only
-- recordings. The page editor's upload (uploadToLoom, lib/page-editor/loom-field-actions.ts) wrote
-- page audio and video into that same bucket and stored the public address in the page, so every
-- such address would stop answering. Page media is public by intent, the way a page's images are,
-- so it gets its own bucket and the private one stays closed.
--
-- * PUBLIC, like library-media: a published page is read by signed-out visitors.
-- * NO storage policy, on purpose: every write is the gated server action through the service role,
--   and a browser needs none to read a public object by its address. Nothing here can be listed.
-- * Nothing is moved out of recordings-media. A recording can never be published by this file.
--
-- Additive and idempotent. ROLLBACK (only once no library_assets row has
-- storage_bucket = 'page-media'): delete from storage.buckets where id = 'page-media';
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'page-media',
  'page-media',
  true,
  524288000, -- 500 MB, the ceiling lib/library/upload-kinds.ts already checks
  array[
    'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/opus',
    'audio/wav', 'audio/x-wav', 'audio/webm', 'audio/flac', 'audio/x-m4a',
    'video/mp4', 'video/quicktime', 'video/webm', 'video/ogg', 'video/x-m4v'
  ]
)
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

commit;
