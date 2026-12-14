import { HEX_ACCENT, contrastRatio, type AccentVars } from "@/lib/spaces/accent";
import type { ThemeSurface } from "@/lib/theme/surface-vars";
// THE SHEAR THEME (code id `shear`, editor theme `Shear`). PRIVATE: drawn for Shear Karma, the holistic salon, spa and healing
// collective at 2810 Pio Pico Drive, Carlsbad (shearkarma.com), and offered only to the Space it was drawn for (PRIVATE_THEME_SITES
// in lib/theme/site-style.ts). Built from the owner's Claude Design system "Shear Karma" (owner 2026-12-14: "Create the Space and
// build out a theme called Shear"); every value below is that system's tokens.json, line for line. PURE.
//
// The idea, in the design's words: high end, luxurious, alive and deep. Unbleached linen grounds with a fine film grain, a deep sage
// for every action, one clay ember for prices and dates, and a deep forest band (the night garden) at least once a page, over the
// leaf-blade texture. The signature shape is the ARCH (radius-pill on the top corners only) on portraits and story photographs.
// Playfair 2.0 set wide (wdth 112.5) and light (300) at opsz 1200 for display, with a narrower italic "exhale"; Mona Sans for the
// interface, and Mona Sans EXPANDED (font-stretch 125%) for every uppercase label.
//
// DAY FIRST ("Linen") with a Night register ("Evening", `data-th="night"`). Tokens are --shk-* so they never meet another theme's.
//
// Scope: these tokens live under [data-house-theme="shear"] and are only ever emitted by the stand-alone site render. A site theme
// never styles a member, Space console or admin area (ADR-1906).

/** The brand scales (tokens.json), literal. Mail and the token block read these; nothing else spells a hex. */
export const SHEAR_PALETTE = {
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

const P = SHEAR_PALETTE;

/** The three accent families, each for both registers: Sage (the brand's action colour, the default), Clay (the ember) and Forest
 *  (the deep band's own green). `text` is accent text on the canvas (at least 4.5:1), `on` the label on an accent fill (at least 4.5:1). */
export const SHEAR_ACCENTS = {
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

type ShearAccentId = keyof typeof SHEAR_ACCENTS;

const S = '[data-house-theme="shear"]';
const NIGHT = '[data-house-theme="shear"][data-th="night"]';

/** Film grain (the design's texture tokens): SVG fractal noise with its strength baked into the alpha, dark specks for linen and a
 *  light twin for the forest band and the Evening register. Generated in CSS, so it costs no image request. */
const GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.78' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .08 0 0 0 0 .1 0 0 0 0 .07 0 0 0 .11 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23g)'/%3E%3C/svg%3E")`;
const GRAIN_LIGHT = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.78' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .96 0 0 0 0 .94 0 0 0 0 .9 0 0 0 .09 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23g)'/%3E%3C/svg%3E")`;

/** The leaf-blade photograph the forest band breathes over (assets/Photography, served from public/). */
export const SHEAR_LEAF_TEXTURE_SRC = "/sites/shear/photos/leaf-blades.webp";

/** The design's token block (tokens.json colour, type, spacing, radius, shadow, texture, duration and easing). Linen is the root;
 *  Evening follows. Names are the design's, prefixed `--shk-`. */
export const SHEAR_TOKENS_CSS = `
${S}{
--shk-sage-50:${P.sage50};--shk-sage-100:${P.sage100};--shk-sage-200:${P.sage200};--shk-sage-300:${P.sage300};--shk-sage-400:${P.sage400};--shk-sage-500:${P.sage500};--shk-sage-600:${P.sage600};--shk-sage-700:${P.sage700};--shk-sage-800:${P.sage800};--shk-sage-900:${P.sage900};
--shk-clay-100:${P.clay100};--shk-clay-300:${P.clay300};--shk-clay-500:${P.clay500};--shk-clay-700:${P.clay700};
--shk-sand-50:${P.sand50};--shk-sand-100:${P.sand100};--shk-sand-200:${P.sand200};--shk-sand-400:${P.sand400};
--shk-bg:${P.bg};
--shk-surface:${P.surface};
--shk-raised:${P.surface};
--shk-sunken:${P.sunken};
--shk-surface-sand:${P.surfaceSand};
--shk-ink:${P.ink};
--shk-ink-muted:${P.inkMuted};
--shk-ink-subtle:${P.inkSubtle};
--shk-line:${P.line};
--shk-line-strong:${P.lineStrong};
--shk-primary:${P.primary};
--shk-primary-hover:${P.primaryHover};
--shk-on-primary:${P.onPrimary};
--shk-primary-soft:${P.primarySoft};
--shk-accent:${P.primary};
--shk-accent-hover:${P.primaryHover};
--shk-accent-soft:${P.primarySoft};
--shk-accent-bg:${P.primarySoft};
--shk-accent-deep:${P.sage800};
--shk-accent-text:${P.primary};
--shk-on-accent:${P.onPrimary};
--shk-clay:${P.accent};
--shk-clay-soft:${P.accentSoft};
--shk-focus:${P.primary};
--shk-danger:${P.danger};
--shk-success:${P.success};
--shk-warning:${P.clay700};
--shk-deep:${P.deep};
--shk-deep-raised:${P.deepRaised};
--shk-on-deep:${P.onDeep};
--shk-on-deep-muted:${P.onDeepMuted};
--shk-line-deep:rgba(244,239,229,.18);
--shk-scrim:rgba(11,17,13,.62);
--shk-veil:rgba(21,33,26,.8);
--shk-font-display:var(--font-shk-display,'Playfair'),'Playfair Display','Didot',Georgia,serif;
--shk-font-sans:var(--font-shk-sans,'Mona Sans'),'Helvetica Neue',Arial,sans-serif;
--shk-display-axes:"opsz" 1200,"wdth" 112.5;
--shk-italic-axes:"opsz" 1200,"wdth" 104;
--shk-title-axes:"opsz" 48,"wdth" 102;
--shk-display-weight:300;
--shk-type-label:11px;--shk-type-meta:13px;--shk-type-body-sm:14px;--shk-type-body:16px;--shk-type-body-lg:18px;
--shk-type-h3:24px;--shk-type-h2:clamp(30px,3.4vw,40px);--shk-type-h1:clamp(36px,4.6vw,56px);--shk-type-display:clamp(52px,6.2vw,88px);
--shk-label-track:.28em;--shk-button-track:.18em;--shk-label-stretch:125%;--shk-button-stretch:115%;
--shk-lead-display:1.02;--shk-lead-heading:1.15;--shk-lead-body:1.65;
--shk-space-1:4px;--shk-space-2:8px;--shk-space-3:12px;--shk-space-4:16px;--shk-space-6:24px;--shk-space-8:32px;--shk-space-12:48px;--shk-space-16:64px;--shk-space-20:80px;--shk-space-24:96px;--shk-space-32:128px;
--shk-section:clamp(64px,8vw,128px);--shk-gutter:clamp(20px,4vw,64px);--shk-container:1200px;--shk-measure:600px;
--shk-radius-sm:4px;--shk-radius-md:12px;--shk-radius-lg:24px;--shk-radius-pill:999px;
--shk-arch:inset(0 round 999px 999px 12px 12px);
--shk-shadow-edge:inset 0 1px 0 rgba(255,255,255,.6),inset 0 0 0 1px rgba(31,38,28,.035);
--shk-shadow-soft:0 0 0 1px rgba(31,38,28,.03),0 1px 2px rgba(31,38,28,.05),0 8px 20px -10px rgba(31,38,28,.1),0 24px 48px -28px rgba(31,38,28,.16);
--shk-shadow-lift:0 0 0 1px rgba(31,38,28,.03),0 2px 6px rgba(31,38,28,.05),0 16px 32px -14px rgba(31,38,28,.14),0 40px 72px -36px rgba(31,38,28,.26);
--shk-shadow-press:inset 0 1px 2px rgba(31,38,28,.07);
--shk-shadow-button:inset 0 1px 0 rgba(255,255,255,.16),0 1px 2px rgba(21,33,26,.12),0 8px 18px -10px rgba(21,33,26,.4);
--shk-shadow-photo:0 1px 1px rgba(21,33,26,.06),0 22px 44px -26px rgba(21,33,26,.38);
--shk-shadow-deep:0 2px 4px rgba(11,17,13,.12),0 48px 96px -44px rgba(11,17,13,.55);
--shk-grain:${GRAIN};
--shk-grain-light:${GRAIN_LIGHT};
--shk-grain-size:220px;
--shk-leaf:url("${SHEAR_LEAF_TEXTURE_SRC}");
--shk-light-fall:radial-gradient(120% 70% at 50% -10%,rgba(244,239,229,.1),rgba(244,239,229,0) 60%);
--shk-vignette:radial-gradient(140% 120% at 50% 50%,rgba(5,9,6,0) 55%,rgba(5,9,6,.38) 100%);
--shk-dur-quick:200ms;--shk-dur-calm:450ms;--shk-dur-breath:1200ms;
--shk-ease-breath:cubic-bezier(.22,.61,.36,1);--shk-ease-settle:cubic-bezier(.16,1,.3,1);
color-scheme:light;
}
${NIGHT}{
--shk-bg:${P.nightBg};
--shk-surface:${P.nightSurface};
--shk-raised:${P.nightSurface};
--shk-sunken:${P.nightSunken};
--shk-surface-sand:${P.nightSurfaceSand};
--shk-ink:${P.nightInk};
--shk-ink-muted:${P.nightInkMuted};
--shk-ink-subtle:${P.nightInkSubtle};
--shk-line:${P.nightLine};
--shk-line-strong:${P.nightLineStrong};
--shk-primary:${P.nightPrimary};
--shk-primary-hover:${P.nightPrimaryHover};
--shk-on-primary:${P.nightOnPrimary};
--shk-primary-soft:${P.nightPrimarySoft};
--shk-accent:${P.nightPrimary};
--shk-accent-hover:${P.nightPrimaryHover};
--shk-accent-soft:${P.nightPrimarySoft};
--shk-accent-bg:${P.nightPrimarySoft};
--shk-accent-deep:${P.sage500};
--shk-accent-text:${P.nightPrimary};
--shk-on-accent:${P.nightOnPrimary};
--shk-clay:${P.nightAccent};
--shk-clay-soft:${P.nightAccentSoft};
--shk-focus:${P.nightFocus};
--shk-danger:${P.nightDanger};
--shk-success:${P.nightSuccess};
--shk-warning:${P.nightAccent};
--shk-deep:${P.nightDeep};
--shk-deep-raised:${P.nightDeepRaised};
--shk-grain:${GRAIN_LIGHT};
--shk-shadow-edge:inset 0 1px 0 rgba(244,239,229,.06),inset 0 0 0 1px rgba(244,239,229,.035);
--shk-shadow-soft:0 0 0 1px rgba(0,0,0,.2),0 1px 2px rgba(0,0,0,.35),0 8px 20px -10px rgba(0,0,0,.45),0 24px 48px -28px rgba(0,0,0,.6);
--shk-shadow-lift:0 0 0 1px rgba(0,0,0,.25),0 2px 6px rgba(0,0,0,.4),0 16px 32px -14px rgba(0,0,0,.55),0 40px 72px -36px rgba(0,0,0,.75);
--shk-shadow-press:inset 0 1px 2px rgba(0,0,0,.45);
--shk-shadow-photo:0 1px 1px rgba(0,0,0,.4),0 22px 44px -26px rgba(0,0,0,.8);
--shk-shadow-deep:0 2px 4px rgba(0,0,0,.5),0 48px 96px -44px rgba(0,0,0,.85);
color-scheme:dark;
}`;

/** Every --shk-* name the token block declares (block-contract-tokens.test.ts checks each is declared on the theme root, never the document root). */
export const SHEAR_TOKEN_NAMES = [...new Set([...SHEAR_TOKENS_CSS.matchAll(/(--shk-[a-z0-9-]+)\s*:/g)].map((m) => m[1]))];

/** The dials: corners soft (the design's 24px cards, pill buttons) / subtle (12px) / square (4px, arches kept); spacing balanced (the
 *  design's) / compact / airy. */
export const SHEAR_DIALS_CSS = `
${S}[data-site-corners="subtle"]{--shk-radius-lg:12px;--shk-radius-md:8px}
${S}[data-site-corners="square"]{--shk-radius-lg:4px;--shk-radius-md:4px;--shk-radius-pill:4px}
${S}[data-site-spacing="compact"]{--shk-section:clamp(44px,6vw,80px);--shk-gutter:clamp(16px,3vw,40px)}
${S}[data-site-spacing="airy"]{--shk-section:clamp(80px,10vw,160px)}
`;

/** The families as `data-scheme` blocks: the site root names the family the owner's accent is (shearScheme). Sage is the root's own, so
 *  it needs no block. Any other colour is `custom`: Linen wears the owner's hex through --color-primary*, Evening keeps sage. */
export const SHEAR_ACCENT_CSS = (Object.keys(SHEAR_ACCENTS) as ShearAccentId[])
  .filter((id) => id !== "sage")
  .map((id) => {
    const { day: d, night: n } = SHEAR_ACCENTS[id];
    return `${S}[data-scheme="${id}"]{--shk-accent:${d.accent};--shk-accent-hover:${d.hover};--shk-accent-soft:${d.soft};--shk-accent-bg:${d.bg};--shk-accent-deep:${d.deep};--shk-accent-text:${d.text};--shk-on-accent:${d.on}}
${NIGHT}[data-scheme="${id}"]{--shk-accent:${n.accent};--shk-accent-hover:${n.hover};--shk-accent-soft:${n.soft};--shk-accent-bg:${n.bg};--shk-accent-deep:${n.deep};--shk-accent-text:${n.text};--shk-on-accent:${n.on}}`;
  })
  .join("\n") + `
${S}[data-scheme="custom"]:not([data-th="night"]){--shk-accent:var(--color-primary);--shk-accent-hover:var(--color-primary-hover);--shk-accent-text:var(--color-primary-strong);--shk-accent-bg:var(--color-primary-bg);--shk-on-accent:var(--color-text-on-primary)}`;

/** The family a colour is (matched on either register's fill), or null for any other colour. */
export function shearAccentId(hex: string | null | undefined): ShearAccentId | null {
  const want = hex?.trim().toUpperCase();
  if (!want) return null;
  return (Object.keys(SHEAR_ACCENTS) as ShearAccentId[]).find((id) => SHEAR_ACCENTS[id].day.accent.toUpperCase() === want || SHEAR_ACCENTS[id].night.accent.toUpperCase() === want) ?? null;
}

/** The data-scheme a website root carries for the owner's accent: its family, sage when none is set, `custom` for any other hex. */
export function shearScheme(brandAccent: string | null | undefined): ShearAccentId | "custom" {
  const accent = brandAccent?.trim() || null;
  if (!accent || !HEX_ACCENT.test(accent)) return "sage";
  return shearAccentId(accent) ?? "custom";
}

/** The flat token set mail and previews wear for Shear (Linen, sage). Literal hex, because a mail client reads no variable. The solid
 *  is sage (the brand's action colour); the accent is the clay ember (prices, dates). */
export const SHEAR_SURFACE = {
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

/** The Space's --color-primary* family on a Shear website (Linen values; Evening re-points the skin's own tokens). No accent, or a
 *  family: that family's measured ramp. Any other hex: that hex, a deeper text shade, and a label (sand or ink) that reads. */
export function shearAccentVars(brandAccent: string | null | undefined): AccentVars {
  const accent = brandAccent?.trim() || null;
  const family = accent && HEX_ACCENT.test(accent) ? shearAccentId(accent) : null;
  if (!accent || !HEX_ACCENT.test(accent) || family) {
    const f = SHEAR_ACCENTS[family ?? "sage"].day;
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

/** The care note the design keeps beside every healing offer (Notice component, "About energy work"). */
export const SHEAR_CARE_NOTE = "Our healing sessions support emotional and energetic wellbeing. They are not a substitute for medical care, and we do not diagnose or treat physical conditions.";
