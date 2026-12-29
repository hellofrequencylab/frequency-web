-- SEC-083 (Aikido 1593382568): feed post photos stop being public.
-- The `posts` bucket served every photo to anyone holding its link, including photos on
-- circle-only and Space posts. The bucket goes private; /api/post-photo/<uid>/<file> hands out a
-- 5 minute signed URL only to someone who can read a post carrying the photo (RLS) or to its
-- uploader. Posts that stored the old public URL are pointed at the gated path.
-- Idempotent: re-running finds the bucket private and no public URLs left.

update storage.buckets set public = false where id = 'posts' and public;

update public.posts p
set media_urls = (
  select array_agg(
    regexp_replace(u, '^https://[^/]+/storage/v1/object/public/posts/', '/api/post-photo/')
    order by ord)
  from unnest(p.media_urls) with ordinality as t(u, ord)
)
where exists (
  select 1 from unnest(p.media_urls) u where u ~ '^https://[^/]+/storage/v1/object/public/posts/'
);
