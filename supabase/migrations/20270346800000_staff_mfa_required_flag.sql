-- Staff two-step codes become an admin setting (owner ruling 2026-11-30: "give the option to turn it
-- back on in settings in the admin console"). platform_flags.staff_mfa_required, default OFF.
-- Toggled from /admin/roles; read by lib/auth/mfa.ts and proxy.ts. Additive and idempotent.
insert into public.platform_flags (key, value)
values ('staff_mfa_required', false)
on conflict (key) do nothing;
