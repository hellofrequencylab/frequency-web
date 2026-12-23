-- A dedicated Build shelf. Existing staff and all-access rules apply.
-- No new role, invite or grant is issued by this seed.
insert into public.build_categories (slug, title, summary, sort)
values ('product-library', 'Product', 'Frequency apps and how they work together.', 30)
on conflict (slug) do nothing;

insert into public.build_items (slug, category_slug, kind, title, kicker, summary, href, image, image_alt, sort)
values ('apps', 'product-library', 'page', 'Apps', 'App library',
  'Explore each Frequency app, its features, proposed access, related apps and development progress.',
  '/build/apps', '/brand/frequency/photos/night-string-lights-web.jpg', 'String lights at night', 10)
on conflict (slug) do nothing;
