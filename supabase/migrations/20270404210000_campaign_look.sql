-- EMAIL-168: a Space email's look (screens D3 / P4 "Plain or Theme"). theme (every existing row, the default)
-- wears the Space's brand frame; plain reads like a personal note with no frame. The legal footer and the
-- one-click unsubscribe are the same on both. Additive and idempotent.

alter table public.campaigns
  add column if not exists look text not null default 'theme';

do $$
begin
  alter table public.campaigns
    add constraint campaigns_look_check check (look in ('theme', 'plain'));
exception when duplicate_object then null;
end $$;

comment on column public.campaigns.look is
  'EMAIL-168: theme wears the Space brand frame; plain is a personal note with no frame. Footer and unsubscribe are the same on both.';
