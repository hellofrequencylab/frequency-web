-- The Plan builder (/build/app-catalog) gets its Build library entry (LIVE-4846).
--
-- The page shipped in #6724 behind buildGate('app-catalog'), and /build/apps, /apps and the system map link staff
-- to it, but production had no build_items row with that slug. The gate locks any page it cannot find in the
-- library, so it answered "Private page" to everyone, Daniel included.
--
-- This adds the row on the Product shelf beside Apps. It is not a standard item, so it keeps the private-page rule:
-- Admin and Janitor open it, everyone else needs a named approval. No role, invite or grant is issued.
-- Additive and safe to run twice.
-- ROLLBACK: delete from public.build_items where slug = 'app-catalog';

insert into public.build_items (slug, category_slug, kind, title, kicker, summary, href, image, image_alt, sort)
values ('app-catalog', 'product-library', 'page', 'App Catalog', 'Planning preview',
  'Compare proposed Space budgets, adjust usage across eight app groups and explore personal extras.',
  '/build/app-catalog', '/brand/frequency/photos/boc-circle-dusk.jpg', 'A Circle gathering at dusk', 20)
on conflict (slug) do nothing;
