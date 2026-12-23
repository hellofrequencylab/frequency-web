-- LIVE-4799: a practice can start without a Pillar.
--
-- `practices_secondary_domain_distinct` (20260827000000) says the second Pillar is never the first. It was
-- written as `secondary_domain_id is distinct from domain_id`, and NULL is not distinct from NULL, so it also
-- refused every row that has neither. Every create saves the practice first and its Pillar a moment later, so
-- each of them was refused: the wizard, the blank draft, a Space's practice and one made inside a Journey.
--
-- The rule itself is unchanged. This only lets through a row with no second Pillar, so no stored row can fail it.
alter table public.practices drop constraint if exists practices_secondary_domain_distinct;
alter table public.practices
  add constraint practices_secondary_domain_distinct
  check (secondary_domain_id is null or secondary_domain_id is distinct from domain_id);
