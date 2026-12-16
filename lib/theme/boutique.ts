import { HEX_ACCENT, contrastRatio, type AccentVars } from "@/lib/spaces/accent";
import type { ThemeSurface } from "@/lib/theme/surface-vars";
// THE BOUTIQUE THEME (code id `boutique`, editor theme `Boutique`). PUBLIC: the twin of the private Shear theme (lib/theme/shear.ts),
// made for anyone in the theme library (owner 2026-12-16: "duplicate themes with the full kit, available in the theme store"). Same
// tokens, line for line, under its own root and its own --btq-* names, so a change to either theme never reaches the other. Made for
// salons, spas, wellness studios and any small boutique that wants calm luxury. PURE.
//
// The idea, in the design's words: high end, luxurious, alive and deep. Unbleached linen grounds with a fine film grain, a deep sage
// for every action, one clay ember for prices and dates, and a deep forest band (the night garden) at least once a page, over the
// leaf-blade texture. The signature shape is the ARCH (radius-pill on the top corners only) on portraits and story photographs.
// Playfair 2.0 set wide (wdth 112.5) and light (300) at opsz 1200 for display, with a narrower italic "exhale"; Mona Sans for the
// interface, and Mona Sans EXPANDED (font-stretch 125%) for every uppercase label.
//
// DAY FIRST ("Linen") with a Night register ("Evening", `data-th="night"`). Tokens are --btq-* so they never meet another theme's.
//
// Scope: these tokens live under [data-house-theme="boutique"] and are only ever emitted by the stand-alone site render. A site theme
// never styles a member, Space console or admin area (ADR-1906).

/** The brand scales (tokens.json), literal. Mail and the token block read these; nothing else spells a hex. */
export const BOUTIQUE_PALETTE = {
  sage50: "#F3F5EF", sage100: "#E3E8DC", sage200: "#CDD6C3", sage300: "#B3BFA8", sage400: "#9CAA90", sage500: "#84957A",
  sage600: "#6B7C61", sage700: "#556650", sage800: "#3E4C3A", sage900: "#263022",
  clay100: "#F3E5DC", clay300: "#DDB5A3", clay500: "#C08A73", clay700: "#94573F",
  sand50: "#FBF8F2", sand100: "#F4EFE5", sand200: "#E9E0CF", sand400: "#CBBD9F",
  stone500: "#8A8C84", stone700: "#4E524B",
  // Linen (Day) semantics
  bg: "#F6F3EC", surface: "#FCFAF5", sunken: "#ECEDE4", surfaceSand: "#F4EFE5",
  ink: "#1F261C", inkMuted: "#545E51", inkSubtle: "#7A8374",
  line: "#DEDFD4", lineStrong: "#7D8773",
  primary: "#556650", primaryHover: "#44523F", onPrimary: "#FBF8F2", primarySoft: "#E3E8DC",
  accent: "#94573F", accentSoft: "#F3E5DC",
  danger: "#A33E2D", success: "#476A3E",
  deep: "#15211A", deepRaised: "#1F2D24", onDeep: "#F4EFE5", onDeepMuted: "#B6C3AB",
  // Evening (Night) semantics
  nightBg: "#121711", nightSurface: "#1A2019", nightSunken: "#0E120D", nightSurfaceSand: "#1C1D16",
  nightInk: "#EEEAE0", nightInkMuted: "#ABB4A3", nightInkSubtle: "#868F80",
  nightLine: "#2B3328", nightLineStrong: "#6C7863",
  nightPrimary: "#A6BB98", nightPrimaryHover: "#BDCDB1", nightOnPrimary: "#121711", nightPrimarySoft: "#243021",
  nightAccent: "#DEA88F", nightAccentSoft: "#2F221B", nightFocus: "#C9D8BD",
  nightDanger: "#EC9584", nightSuccess: "#A0CB92",
  nightDeep: "#0B110D", nightDeepRaised: "#17221B",
} as const;

const P = BOUTIQUE_PALETTE;

/** The three accent families, each for both registers: Sage (the brand's action colour, the default), Clay (the ember) and Forest
 *  (the deep band's own green). `text` is accent text on the canvas (at least 4.5:1), `on` the label on an accent fill (at least 4.5:1). */
export const BOUTIQUE_ACCENTS = {
  sage: {
    label: "Sage",
    day: { accent: P.primary, hover: P.primaryHover, soft: P.primarySoft, bg: P.primarySoft, deep: P.sage800, text: P.primary, on: P.onPrimary },
    night: { accent: P.nightPrimary, hover: P.nightPrimaryHover, soft: P.nightPrimarySoft, bg: P.nightPrimarySoft, deep: P.sage500, text: P.nightPrimary, on: P.nightOnPrimary },
  },
  clay: {
    label: "Clay",
    day: { accent: P.clay700, hover: "#7D4834", soft: P.clay100, bg: P.clay100, deep: "#6F3F2C", text: P.clay700, on: P.sand50 },
    night: { accent: P.nightAccent, hover: "#E8BDA8", soft: P.nightAccentSoft, bg: P.nightAccentSoft, deep: P.clay500, text: P.nightAccent, on: P.nightBg },
  },
  forest: {
    label: "Forest",
    day: { accent: P.sage900, hover: P.sage800, soft: P.sage100, bg: P.sage100, deep: P.deep, text: P.sage800, on: P.sand50 },
    night: { accent: P.sage200, hover: P.sage100, soft: P.nightPrimarySoft, bg: P.nightPrimarySoft, deep: P.sage300, text: P.sage200, on: P.nightBg },
  },
} as const;

type BoutiqueAccentId = keyof typeof BOUTIQUE_ACCENTS;

const S = '[data-house-theme="boutique"]';
const NIGHT = '[data-house-theme="boutique"][data-th="night"]';

/** Film grain (the design's texture tokens): SVG fractal noise with its strength baked into the alpha, dark specks for linen and a
 *  light twin for the forest band and the Evening register. Generated in CSS, so it costs no image request. */
const GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.78' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .08 0 0 0 0 .1 0 0 0 0 .07 0 0 0 .11 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23g)'/%3E%3C/svg%3E")`;
const GRAIN_LIGHT = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.78' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .96 0 0 0 0 .94 0 0 0 0 .9 0 0 0 .09 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23g)'/%3E%3C/svg%3E")`;

/** The leaf-blade photograph the forest band breathes over (assets/Photography, served from public/). */
const BOUTIQUE_LEAF_TEXTURE_SRC = "/sites/boutique/photos/leaf-blades.webp";

/** The design's token block (tokens.json colour, type, spacing, radius, shadow, texture, duration and easing). Linen is the root;
 *  Evening follows. Names are the design's, prefixed `--btq-`. */
export const BOUTIQUE_TOKENS_CSS = `
${S}{
--btq-sage-50:${P.sage50};--btq-sage-100:${P.sage100};--btq-sage-200:${P.sage200};--btq-sage-300:${P.sage300};--btq-sage-400:${P.sage400};--btq-sage-500:${P.sage500};--btq-sage-600:${P.sage600};--btq-sage-700:${P.sage700};--btq-sage-800:${P.sage800};--btq-sage-900:${P.sage900};
--btq-clay-100:${P.clay100};--btq-clay-300:${P.clay300};--btq-clay-500:${P.clay500};--btq-clay-700:${P.clay700};
--btq-sand-50:${P.sand50};--btq-sand-100:${P.sand100};--btq-sand-200:${P.sand200};--btq-sand-400:${P.sand400};
--btq-bg:${P.bg};
--btq-surface:${P.surface};
--btq-raised:${P.surface};
--btq-sunken:${P.sunken};
--btq-surface-sand:${P.surfaceSand};
--btq-ink:${P.ink};
--btq-ink-muted:${P.inkMuted};
--btq-ink-subtle:${P.inkSubtle};
--btq-line:${P.line};
--btq-line-strong:${P.lineStrong};
--btq-primary:${P.primary};
--btq-primary-hover:${P.primaryHover};
--btq-on-primary:${P.onPrimary};
--btq-primary-soft:${P.primarySoft};
--btq-accent:${P.primary};
--btq-accent-hover:${P.primaryHover};
--btq-accent-soft:${P.primarySoft};
--btq-accent-bg:${P.primarySoft};
--btq-accent-deep:${P.sage800};
--btq-accent-text:${P.primary};
--btq-on-accent:${P.onPrimary};
--btq-clay:${P.accent};
--btq-clay-soft:${P.accentSoft};
--btq-focus:${P.primary};
--btq-danger:${P.danger};
--btq-success:${P.success};
--btq-warning:${P.clay700};
--btq-deep:${P.deep};
--btq-deep-raised:${P.deepRaised};
--btq-on-deep:${P.onDeep};
--btq-on-deep-muted:${P.onDeepMuted};
--btq-line-deep:rgba(244,239,229,.18);
--btq-scrim:rgba(11,17,13,.62);
--btq-veil:rgba(21,33,26,.8);
--btq-font-display:var(--font-btq-display,'Playfair'),'Playfair Display','Didot',Georgia,serif;
--btq-font-sans:var(--font-btq-sans,'Mona Sans'),'Helvetica Neue',Arial,sans-serif;
--btq-display-axes:"opsz" 1200,"wdth" 112.5;
--btq-italic-axes:"opsz" 1200,"wdth" 104;
--btq-title-axes:"opsz" 48,"wdth" 102;
--btq-display-weight:300;
--btq-type-label:11px;--btq-type-meta:13px;--btq-type-body-sm:14px;--btq-type-body:16px;--btq-type-body-lg:18px;
--btq-type-h3:24px;--btq-type-h2:clamp(30px,3.4vw,40px);--btq-type-h1:clamp(36px,4.6vw,56px);--btq-type-display:clamp(52px,6.2vw,88px);
--btq-label-track:.28em;--btq-button-track:.18em;--btq-label-stretch:125%;--btq-button-stretch:115%;
--btq-lead-display:1.02;--btq-lead-heading:1.15;--btq-lead-body:1.65;
--btq-space-1:4px;--btq-space-2:8px;--btq-space-3:12px;--btq-space-4:16px;--btq-space-6:24px;--btq-space-8:32px;--btq-space-12:48px;--btq-space-16:64px;--btq-space-20:80px;--btq-space-24:96px;--btq-space-32:128px;
--btq-section:clamp(64px,8vw,128px);--btq-gutter:clamp(20px,4vw,64px);--btq-container:1200px;--btq-measure:600px;
--btq-radius-sm:4px;--btq-radius-md:12px;--btq-radius-lg:24px;--btq-radius-pill:999px;
--btq-arch:inset(0 round 999px 999px 12px 12px);
--btq-shadow-edge:inset 0 1px 0 rgba(255,255,255,.6),inset 0 0 0 1px rgba(31,38,28,.035);
--btq-shadow-soft:0 0 0 1px rgba(31,38,28,.03),0 1px 2px rgba(31,38,28,.05),0 8px 20px -10px rgba(31,38,28,.1),0 24px 48px -28px rgba(31,38,28,.16);
--btq-shadow-lift:0 0 0 1px rgba(31,38,28,.03),0 2px 6px rgba(31,38,28,.05),0 16px 32px -14px rgba(31,38,28,.14),0 40px 72px -36px rgba(31,38,28,.26);
--btq-shadow-press:inset 0 1px 2px rgba(31,38,28,.07);
--btq-shadow-button:inset 0 1px 0 rgba(255,255,255,.16),0 1px 2px rgba(21,33,26,.12),0 8px 18px -10px rgba(21,33,26,.4);
--btq-shadow-photo:0 1px 1px rgba(21,33,26,.06),0 22px 44px -26px rgba(21,33,26,.38);
--btq-shadow-deep:0 2px 4px rgba(11,17,13,.12),0 48px 96px -44px rgba(11,17,13,.55);
--btq-grain:${GRAIN};
--btq-grain-light:${GRAIN_LIGHT};
--btq-grain-size:220px;
--btq-leaf:url("${BOUTIQUE_LEAF_TEXTURE_SRC}");
--btq-light-fall:radial-gradient(120% 70% at 50% -10%,rgba(244,239,229,.1),rgba(244,239,229,0) 60%);
--btq-vignette:radial-gradient(140% 120% at 50% 50%,rgba(5,9,6,0) 55%,rgba(5,9,6,.38) 100%);
--btq-dur-quick:200ms;--btq-dur-calm:450ms;--btq-dur-breath:1200ms;
--btq-ease-breath:cubic-bezier(.22,.61,.36,1);--btq-ease-settle:cubic-bezier(.16,1,.3,1);
color-scheme:light;
}
${NIGHT}{
--btq-bg:${P.nightBg};
--btq-surface:${P.nightSurface};
--btq-raised:${P.nightSurface};
--btq-sunken:${P.nightSunken};
--btq-surface-sand:${P.nightSurfaceSand};
--btq-ink:${P.nightInk};
--btq-ink-muted:${P.nightInkMuted};
--btq-ink-subtle:${P.nightInkSubtle};
--btq-line:${P.nightLine};
--btq-line-strong:${P.nightLineStrong};
--btq-primary:${P.nightPrimary};
--btq-primary-hover:${P.nightPrimaryHover};
--btq-on-primary:${P.nightOnPrimary};
--btq-primary-soft:${P.nightPrimarySoft};
--btq-accent:${P.nightPrimary};
--btq-accent-hover:${P.nightPrimaryHover};
--btq-accent-soft:${P.nightPrimarySoft};
--btq-accent-bg:${P.nightPrimarySoft};
--btq-accent-deep:${P.sage500};
--btq-accent-text:${P.nightPrimary};
--btq-on-accent:${P.nightOnPrimary};
--btq-clay:${P.nightAccent};
--btq-clay-soft:${P.nightAccentSoft};
--btq-focus:${P.nightFocus};
--btq-danger:${P.nightDanger};
--btq-success:${P.nightSuccess};
--btq-warning:${P.nightAccent};
--btq-deep:${P.nightDeep};
--btq-deep-raised:${P.nightDeepRaised};
--btq-grain:${GRAIN_LIGHT};
--btq-shadow-edge:inset 0 1px 0 rgba(244,239,229,.06),inset 0 0 0 1px rgba(244,239,229,.035);
--btq-shadow-soft:0 0 0 1px rgba(0,0,0,.2),0 1px 2px rgba(0,0,0,.35),0 8px 20px -10px rgba(0,0,0,.45),0 24px 48px -28px rgba(0,0,0,.6);
--btq-shadow-lift:0 0 0 1px rgba(0,0,0,.25),0 2px 6px rgba(0,0,0,.4),0 16px 32px -14px rgba(0,0,0,.55),0 40px 72px -36px rgba(0,0,0,.75);
--btq-shadow-press:inset 0 1px 2px rgba(0,0,0,.45);
--btq-shadow-photo:0 1px 1px rgba(0,0,0,.4),0 22px 44px -26px rgba(0,0,0,.8);
--btq-shadow-deep:0 2px 4px rgba(0,0,0,.5),0 48px 96px -44px rgba(0,0,0,.85);
color-scheme:dark;
}`;

/** Every --btq-* name the token block declares (block-contract-tokens.test.ts checks each is declared on the theme root, never the document root). */
export const BOUTIQUE_TOKEN_NAMES = [...new Set([...BOUTIQUE_TOKENS_CSS.matchAll(/(--btq-[a-z0-9-]+)\s*:/g)].map((m) => m[1]))];

/** The dials: corners soft (the design's 24px cards, pill buttons) / subtle (12px) / square (4px, arches kept); spacing balanced (the
 *  design's) / compact / airy. */
export const BOUTIQUE_DIALS_CSS = `
${S}[data-site-corners="subtle"]{--btq-radius-lg:12px;--btq-radius-md:8px}
${S}[data-site-corners="square"]{--btq-radius-lg:4px;--btq-radius-md:4px;--btq-radius-pill:4px}
${S}[data-site-spacing="compact"]{--btq-section:clamp(44px,6vw,80px);--btq-gutter:clamp(16px,3vw,40px)}
${S}[data-site-spacing="airy"]{--btq-section:clamp(80px,10vw,160px)}
`;

/** The families as `data-scheme` blocks: the site root names the family the owner's accent is (boutiqueScheme). Sage is the root's own, so
 *  it needs no block. Any other colour is `custom`: Linen wears the owner's hex through --color-primary*, Evening keeps sage. */
export const BOUTIQUE_ACCENT_CSS = (Object.keys(BOUTIQUE_ACCENTS) as BoutiqueAccentId[])
  .filter((id) => id !== "sage")
  .map((id) => {
    const { day: d, night: n } = BOUTIQUE_ACCENTS[id];
    return `${S}[data-scheme="${id}"]{--btq-accent:${d.accent};--btq-accent-hover:${d.hover};--btq-accent-soft:${d.soft};--btq-accent-bg:${d.bg};--btq-accent-deep:${d.deep};--btq-accent-text:${d.text};--btq-on-accent:${d.on}}
${NIGHT}[data-scheme="${id}"]{--btq-accent:${n.accent};--btq-accent-hover:${n.hover};--btq-accent-soft:${n.soft};--btq-accent-bg:${n.bg};--btq-accent-deep:${n.deep};--btq-accent-text:${n.text};--btq-on-accent:${n.on}}`;
  })
  .join("\n") + `
${S}[data-scheme="custom"]:not([data-th="night"]){--btq-accent:var(--color-primary);--btq-accent-hover:var(--color-primary-hover);--btq-accent-text:var(--color-primary-strong);--btq-accent-bg:var(--color-primary-bg);--btq-on-accent:var(--color-text-on-primary)}`;

/** The family a colour is (matched on either register's fill), or null for any other colour. */
export function boutiqueAccentId(hex: string | null | undefined): BoutiqueAccentId | null {
  const want = hex?.trim().toUpperCase();
  if (!want) return null;
  return (Object.keys(BOUTIQUE_ACCENTS) as BoutiqueAccentId[]).find((id) => BOUTIQUE_ACCENTS[id].day.accent.toUpperCase() === want || BOUTIQUE_ACCENTS[id].night.accent.toUpperCase() === want) ?? null;
}

/** The data-scheme a website root carries for the owner's accent: its family, sage when none is set, `custom` for any other hex. */
export function boutiqueScheme(brandAccent: string | null | undefined): BoutiqueAccentId | "custom" {
  const accent = brandAccent?.trim() || null;
  if (!accent || !HEX_ACCENT.test(accent)) return "sage";
  return boutiqueAccentId(accent) ?? "custom";
}

/** The flat token set mail and previews wear for Boutique (Linen, sage). Literal hex, because a mail client reads no variable. The solid
 *  is sage (the brand's action colour); the accent is the clay ember (prices, dates). */
export const BOUTIQUE_SURFACE = {
  canvas: P.bg,
  raised: P.surface,
  elevated: P.sunken,
  border: P.line,
  text: P.ink,
  muted: P.inkMuted,
  subtle: P.inkSubtle,
  solid: P.primary,
  onSolid: P.onPrimary,
  dark: false,
  accent: { accent: P.accent, text: P.accent, on: P.sand50, bg: P.accentSoft },
  semantic: { success: P.success, info: P.primary, danger: P.danger },
} as const satisfies ThemeSurface;

/** The Space's --color-primary* family on a Boutique website (Linen values; Evening re-points the skin's own tokens). No accent, or a
 *  family: that family's measured ramp. Any other hex: that hex, a deeper text shade, and a label (sand or ink) that reads. */
export function boutiqueAccentVars(brandAccent: string | null | undefined): AccentVars {
  const accent = brandAccent?.trim() || null;
  const family = accent && HEX_ACCENT.test(accent) ? boutiqueAccentId(accent) : null;
  if (!accent || !HEX_ACCENT.test(accent) || family) {
    const f = BOUTIQUE_ACCENTS[family ?? "sage"].day;
    return {
      "--color-primary": f.accent,
      "--color-primary-hover": f.hover,
      "--color-primary-strong": f.text,
      "--color-primary-bg": f.bg,
      "--color-text-on-primary": f.on,
    };
  }
  const sand = P.sand50;
  const ink = P.ink;
  return {
    "--color-primary": accent,
    "--color-primary-hover": `color-mix(in srgb, ${accent} 82%, black)`,
    "--color-primary-strong": `color-mix(in srgb, ${accent} 70%, black)`,
    "--color-primary-bg": `color-mix(in srgb, ${accent} 10%, ${P.bg})`,
    "--color-text-on-primary": contrastRatio(sand, accent) >= 4.5 ? sand : ink,
  };
}

/** The care note the theme keeps beside every energy-work offer (the Notice block, "About energy work"). */
export const BOUTIQUE_CARE_NOTE = "Our healing sessions support emotional and energetic wellbeing. They are not a substitute for medical care, and we do not diagnose or treat physical conditions.";
