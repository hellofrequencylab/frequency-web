# Theme launch gate: every public theme, every kit piece

What is open lives in [`docs/BUILD-BACKLOG.json`](BUILD-BACKLOG.json) (`pnpm backlog`). This file is the process, not a status list.

**The rule.** A theme goes public (off `RETIRED_FROM_PICKERS`, on `/themes`, in a picker) only when every line below passes for it.
Never release with a placeholder: a slot that reads "picture on the way" is a fail, not a to-do (owner, 2026-12-16, after
`/themes/celestial` went live with ten empty slots).

**The probe.** `pnpm check:theme-launch` (`scripts/theme-launch-check.mjs`) runs the lines a script can measure:

```bash
node scripts/theme-launch-check.mjs                    # static rows, every public theme
node scripts/theme-launch-check.mjs --theme=travel     # one theme (gallery id, site id or slug)
node scripts/theme-launch-check.mjs --live             # + /themes/<slug> live: status, placeholders, every picture, og:image
node scripts/theme-launch-check.mjs --live --shots     # + phone 390 and desktop 1440 screenshots in .theme-launch/
```

A new public theme adds one line to `THEMES` in the script in its release PR. Exit 1 on any FAIL. WARN lines are for the eye pass.

## The checklist (one row per theme per piece)

| # | Piece | Passes when | Probe |
|---|---|---|---|
| 1 | Design-system source | The Claude Design export or zip is named (`docs/design-systems/<theme>/` or the project files), and every kit piece below traces back to it | static (in git) or by hand |
| 2 | Tokens | Day, and Night where the manifest's `register` dial says supported, plus every accent, read at contrast; no stray hex outside the theme sheet | static count + `pnpm audit:themes --theme=<id>` |
| 3 | Website kit pages | Every page of the starter kit renders at 390 and 1440: no empty section, no broken picture, no sideways scroll | static registry + the theme's render script |
| 4 | Spotlight | Every layout renders; the final Spotlight looks as good as the theme's demo, side by side with it | static registry + eye pass |
| 5 | Emails | Every catalog email renders in the theme (`lib/email-samples/catalog.ts`) | static |
| 6 | Share card | `public/brand/theme-share/<site id>.jpg`, 1200 x 630; the live og:image answers 200 | static + live |
| 7 | `/themes` gallery card | Real rendered site, Spotlight and email shots for every accent, with `.sm` copies; the accent visibly changes each shot | static + eye pass |
| 8 | `/themes/<slug>` page | A feature page (a `THEME_FEATURES` entry in `lib/themes/theme-feature-data.ts`) or its own route, never the generic kit page; 200, zero "picture on the way", every picture 200, both registers shown where the theme has both | static + live |
| 9 | Editor | In `WEBSITE_THEMES_LIVE`, off `RETIRED_FROM_PICKERS`, the starter kit loads, the Spotlight looks are in the picker | static |
| 10 | Generic content | No client or real names, no calendar dates (a weekday and a time are fine), no real prices, on every surface and in every shot | static (code + gallery sample) + live page text + eye pass |
| 11 | Phone and desktop | Someone looked at every surface at 390 and 1440, twice | `--shots` + eye pass |
| 12 | Layout | At 390 and 1440: no picture taller than 1.5 screens, no picture cropped past half (by object-fit or its frame; a hero backdrop behind a heading is exempt), no heading overlapped by a card or picture or drawn under one | live |

## The passes

1. **Static pass.** Run the probe. Fix every FAIL.
2. **Live pass.** Run it with `--live --shots` against production after the release deploys.
3. **Eye pass.** Open `.theme-launch/<theme>-390.png` and `-1440.png`, and every gallery shot per accent
   (`public/themes-index/s/themes/<dir>/shots/`). Look for: a broken-image icon, a shot that does not change with its accent,
   an email too small to read, a past date, a real name, a Spotlight plainer than the theme's demo.
4. **Second eye pass** after the fixes land, on the deployed site, by someone who did not make them.

## Where each piece lives

| Piece | File |
|---|---|
| Gallery card data, accents, sample Spotlight line | `components/frequency/site/pages/themes/kit-showcase/data.ts` |
| Gallery shots | `public/themes-index/s/themes/<dir>/shots/<accent>-{site,spot,email}[.sm].webp` |
| Theme page (feature layout) and its shots | `lib/themes/theme-feature-data.ts`, `public/brand/theme-pages/<id>/` |
| Theme page (generic kit layout) and its slots | `components/frequency/site/pages/themes/frequency-theme-kit.tsx`, `lib/themes/library-assets.ts` |
| Registers | `lib/themes/manifests/<id>.manifest.json` (`editor.dials.register`) |
| Pickers | `lib/sites/editor/state.ts` `WEBSITE_THEMES_LIVE`, `lib/theme/site-style.ts` `RETIRED_FROM_PICKERS` |
| Spotlight looks | `lib/spotlight/layouts.ts` |
| Kits | `lib/sites/kits/registry.ts` |
| Emails | `lib/email-samples/catalog.ts` |
| Share cards | `public/brand/theme-share/` |
