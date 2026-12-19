-- Follow the existing Partner pitch shelf grants. No new role or grant.
insert into public.build_items
  (slug, category_slug, kind, title, kicker, summary, href, image, image_alt, sort)
values
  ('system-map', 'partner-pitch', 'page', 'Frequency system map', 'Interactive map',
   'Follow a group of neighbors from their first gathering to a Circle of their own. Explore all five parts of Frequency.',
   '/build/system-map', '/brand/frequency/photos/boc-circle-dusk.jpg', 'A Circle gathering at dusk', 15)
on conflict (slug) do nothing;
