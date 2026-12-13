-- LIVE-3693 (owner 2026-12-13): a Job descriptions shelf in the gated /build library, holding the
-- Frequency COO Job Description at /build/governance/coo/job-description. Data only: one category row and
-- one item row in the LIVE-3691 tables (service role only; RLS and grants unchanged). Founder (all_access)
-- sees it at once; collab gets it only if the owner adds the shelf on /admin/build-access.
-- Additive and idempotent (on conflict do nothing). House style: no em or en dashes.

begin;

insert into public.build_categories (slug, title, summary, sort) values
  ('jobs', 'Job descriptions', 'The open seats, written for the people who might fill them.', 30)
on conflict (slug) do nothing;

insert into public.build_items (slug, category_slug, kind, title, kicker, summary, href, image, image_alt, sort) values
  ('coo-job', 'jobs', 'page', 'Frequency COO Job Description', 'Job description',
   'The vision, who the role is for, what the COO holds, how we know it is working, and the path. Downloads as a PDF.',
   '/build/governance/coo/job-description', '/brand/frequency/photos/gathering-04.jpg', 'A Frequency gathering outdoors', 10)
on conflict (slug) do nothing;

commit;
