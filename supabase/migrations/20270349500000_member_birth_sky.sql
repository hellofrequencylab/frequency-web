-- LIVE-3701 (ADR-2020): the FULL birth sky for matching, ported from Onesky.
--
-- member_match_prefs.birth_sky holds the derived sky computed at save time by
-- lib/astrology/chart.ts computeBirthSky: every planet and the true Node, and, when the
-- member gives an optional birth time and city, the Human Design Design side plus the
-- Ascendant and Midheaven. Shape { v: 2, precision, instantMs, personality, design?, angles? }.
-- birth_data keeps the inputs (date, optional time, place label + lat/lng, IANA zone).
--
-- Additive and idempotent. Owner-only RLS on member_match_prefs already covers the new
-- column (read/insert/update own); no RPC returns it. Recomputable at any time; null means
-- "no chart", and readers fall back to natal_chart (v1) or the Sun sign.

alter table public.member_match_prefs
  add column if not exists birth_sky jsonb;

comment on column public.member_match_prefs.birth_sky is
  'DERIVED full birth sky (ADR-2020): computed in-process from birth_data at profile save (lib/astrology/chart.ts computeBirthSky), v2 shape { v, precision, instantMs, personality, design?, angles? }. SENSITIVE-class like the rest of the row; owner-only RLS; never returned by any RPC. Read server-side only, and only for members with astrology_opt_in. Recomputable; null falls back to natal_chart or the sun sign.';
