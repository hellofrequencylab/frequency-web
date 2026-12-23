-- LIVE-4799: every create saves the practice first and its Pillar a moment later, so a row with neither
-- Pillar has to be allowed. The same Pillar twice is still refused.
begin;
select plan(5);
insert into public.pillars(id, slug, name) select gen_random_uuid(), 'pillar-check-a', 'Pillar check A';
insert into public.pillars(id, slug, name) select gen_random_uuid(), 'pillar-check-b', 'Pillar check B';

select lives_ok($$insert into public.practices(title) values ('No Pillar yet')$$, 'a practice can start with no Pillar');
select lives_ok($$insert into public.practices(title, domain_id) select 'One Pillar', id from public.pillars where slug = 'pillar-check-a'$$, 'a practice can hold one Pillar');
select lives_ok($$insert into public.practices(title, domain_id, secondary_domain_id) select 'Two Pillars', a.id, b.id from public.pillars a, public.pillars b where a.slug = 'pillar-check-a' and b.slug = 'pillar-check-b'$$, 'two different Pillars are fine');
select throws_ok($$insert into public.practices(title, domain_id, secondary_domain_id) select 'Same twice', id, id from public.pillars where slug = 'pillar-check-a'$$, '23514', null, 'the same Pillar twice is refused');
select throws_ok($$update public.practices set secondary_domain_id = domain_id where title = 'One Pillar'$$, '23514', null, 'an edit cannot make them the same');

select * from finish();
rollback;
