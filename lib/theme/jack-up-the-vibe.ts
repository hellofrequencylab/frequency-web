import { HEX_ACCENT, contrastRatio, type AccentVars } from "@/lib/spaces/accent";
import type { ThemeSurface } from "@/lib/theme/surface-vars";
// THE JACK UP THE VIBE THEME (code id `jack-up-the-vibe`, editor theme `JackUpTheVibe`). PRIVATE: drawn for Jack Glassford's practice
// and offered only to the Space it was drawn for (PRIVATE_THEME_SITES in lib/theme/site-style.ts). Built from the Claude Design handoff
// "Jack Up the Vibe Design System" (tokens/*.css, kit/tokens.json, kit/manifest.json; owner 2026-12-08). PURE.
//
// The idea, in the design's words: a tuner's field notes. Warm paper, a sturdy serif speaking plainly, fine measured lines, and the real
// emblem (a yellow tuning fork over blue and green rings) doing the talking. Young Serif headings in sentence case with one italic phrase
// set in Source Serif 4; Questrial for the interface; Source Serif 4 for reading and for people speaking; Orbitron 700 uppercase for
// labels, buttons and readouts, and Orbitron small caps for the wordmark only. Lines, not boxes. Pills for buttons, 24px for cards
// (the business card's corner), square for fields. Brown shadows, never grey; grain on every surface.
//
// DAY FIRST with a Night register (`data-th="night"`, kit/tokens.json night): a deep brown canvas, cream text, the fork yellow stays the
// fill and amber carries accent text. Tokens are --juv-* (the design's class prefix) so they never meet another theme's.
//
// Scope: these tokens live under [data-house-theme="jack-up-the-vibe"] and are only ever emitted by the stand-alone site render. A site
// theme never styles a member, Space console or admin area (ADR-1906).

/** The brand scales (tokens/colors.css), literal. Mail and the token block read these; nothing else spells a hex. */
export const JUV_PALETTE = {
  blue100: "#DCEAF2", blue300: "#7FB0CC", blue500: "#2B76A2", blue700: "#1F5878", blue900: "#143A50",
  green100: "#E1F0DB", green300: "#9BCB89", green500: "#5DA643", green700: "#427A2E", green900: "#2A4F1D",
  yellow100: "#FAF4C4", yellow300: "#F0E36A", yellow500: "#E8D52B", yellow700: "#A8951A",
  amber100: "#FBEFD6", amber300: "#F2C879", amber500: "#E0A038", amber700: "#8F5E14",
  ink900: "#2E2620", ink700: "#4D433A", ink500: "#6E6257", ink300: "#B9AFA3", ink200: "#DDD4C6",
  paper0: "#FFFBF3", paper50: "#FBF3E4", paper100: "#F4E8D4", paper200: "#EADCC2",
  earth100: "#F3E5CE", earth300: "#D6BC8A", earth500: "#A8834A", earth700: "#735731", earth900: "#3B2D1A",
  night900: "#1B3F4A",
  // kit/tokens.json night register
  nightBg: "#1E1710", nightSurface: "#2A2118", nightRaised: "#32281D", nightLine: "#4A3D2B", nightText: "#F6EEDD", nightSecondary: "#D9CDB6", nightMuted: "#A89A82", nightOnSeason: "#17110B",
} as const;

const P = JUV_PALETTE;

/** The five accent families, each for both registers. The fork yellow is the main one (kit/tokens.json); the others are the emblem's
 *  own colours (amber glow, blue outer ring, green inner rings) and the earth the card sits on. `text` is accent text on the canvas
 *  (at least 4.5:1), `on` is the label on an accent fill (at least 4.5:1). */
export const JUV_ACCENTS = {
  fork: { label: "Fork yellow", day: { accent: P.yellow500, hover: P.yellow300, soft: P.yellow100, bg: P.amber100, deep: P.yellow700, text: P.amber700, on: P.ink900 }, night: { accent: P.yellow500, hover: P.yellow300, soft: "#3A3214", bg: "#2F2616", deep: P.yellow700, text: P.amber300, on: P.ink900 } },
  amber: { label: "Amber glow", day: { accent: P.amber500, hover: P.amber300, soft: P.amber100, bg: P.amber100, deep: P.amber700, text: P.amber700, on: P.ink900 }, night: { accent: P.amber500, hover: P.amber300, soft: "#3A2C14", bg: "#2F2616", deep: P.amber700, text: P.amber300, on: P.ink900 } },
  blue: { label: "Ring blue", day: { accent: P.blue700, hover: P.blue900, soft: P.blue100, bg: P.blue100, deep: P.blue900, text: P.blue700, on: P.paper0 }, night: { accent: P.blue300, hover: P.blue100, soft: "#1F3340", bg: "#1B2A30", deep: P.blue500, text: P.blue300, on: P.nightOnSeason } },
  green: { label: "Ring green", day: { accent: P.green500, hover: P.green300, soft: P.green100, bg: P.green100, deep: P.green700, text: P.green700, on: P.ink900 }, night: { accent: P.green300, hover: P.green100, soft: "#22301C", bg: "#1F2A19", deep: P.green500, text: P.green300, on: P.nightOnSeason } },
  earth: { label: "Earth", day: { accent: P.earth700, hover: P.earth900, soft: P.earth100, bg: P.earth100, deep: P.earth900, text: P.earth700, on: P.paper0 }, night: { accent: P.earth300, hover: P.earth100, soft: "#3A2C1A", bg: "#2F2616", deep: P.earth500, text: P.earth300, on: P.nightOnSeason } },
} as const;

type JuvAccentId = keyof typeof JUV_ACCENTS;

const S = '[data-house-theme="jack-up-the-vibe"]';
const NIGHT = '[data-house-theme="jack-up-the-vibe"][data-th="night"]';

/** Fine paper grain for light grounds and its twin for dark ones (tokens/effects.css --paper-grain, --grain-light). */
const PAPER_GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='1.4' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .23 0 0 0 0 .18 0 0 0 0 .1 0 0 0 .11 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`;
const GRAIN_LIGHT = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='1.4' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .98 0 0 0 0 .96 0 0 0 0 .92 0 0 0 .07 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`;

/** The design's token block (tokens/colors, typography, spacing, effects). Day is the root; the Night block follows. Names are the
 *  design's, prefixed `--juv-`. Semantic names (canvas, text, line) are what the skin reads; the scales stay for the few literal roles
 *  (the emblem rings, the night section teal, the exploratory blue). */
export const JUV_TOKENS_CSS = `
${S}{
--juv-blue-100:${P.blue100};--juv-blue-300:${P.blue300};--juv-blue-500:${P.blue500};--juv-blue-700:${P.blue700};--juv-blue-900:${P.blue900};
--juv-green-100:${P.green100};--juv-green-300:${P.green300};--juv-green-500:${P.green500};--juv-green-700:${P.green700};--juv-green-900:${P.green900};
--juv-yellow-100:${P.yellow100};--juv-yellow-300:${P.yellow300};--juv-yellow-500:${P.yellow500};--juv-yellow-700:${P.yellow700};
--juv-amber-100:${P.amber100};--juv-amber-300:${P.amber300};--juv-amber-500:${P.amber500};--juv-amber-700:${P.amber700};
--juv-earth-100:${P.earth100};--juv-earth-300:${P.earth300};--juv-earth-500:${P.earth500};--juv-earth-700:${P.earth700};--juv-earth-900:${P.earth900};
--juv-paper-0:${P.paper0};--juv-paper-50:${P.paper50};--juv-paper-100:${P.paper100};--juv-paper-200:${P.paper200};--juv-ink-900:${P.ink900};--juv-night-bg:${P.nightBg};--juv-shade-ink:#000;
--juv-red-500:oklch(0.58 0.17 28);--juv-red-100:oklch(0.94 0.04 28);
--juv-canvas:${P.paper50};
--juv-surface:${P.paper0};
--juv-raised:${P.paper0};
--juv-sunken:${P.paper100};
--juv-grounded:${P.earth100};
--juv-earth:${P.earth900};
--juv-night:${P.night900};
--juv-text:${P.ink900};
--juv-text-2:${P.ink700};
--juv-text-muted:${P.ink500};
--juv-text-faint:${P.ink300};
--juv-text-earth:${P.earth700};
--juv-on-dark:${P.paper50};
--juv-on-dark-muted:${P.earth300};
--juv-on-dark-soft:${P.earth100};
--juv-link:${P.blue700};
--juv-link-hover:${P.blue900};
--juv-line:${P.earth300};
--juv-line-faint:${P.ink200};
--juv-line-strong:${P.ink900};
--juv-field-line:${P.ink300};
--juv-action:${P.ink900};
--juv-action-hover:${P.blue700};
--juv-on-action:${P.paper0};
--juv-glow:${P.amber500};
--juv-glow-soft:${P.amber300};
--juv-success:${P.green500};
--juv-success-bg:${P.green100};
--juv-info:${P.blue500};
--juv-info-bg:${P.blue100};
--juv-warning:${P.yellow500};
--juv-warning-bg:${P.yellow100};
--juv-danger:var(--juv-red-500);
--juv-danger-bg:var(--juv-red-100);
--juv-focus:${P.blue700};
--juv-focus-on-dark:${P.amber300};
--juv-scrim:rgba(46,34,20,.6);
--juv-accent:${P.yellow500};
--juv-accent-hover:${P.yellow300};
--juv-accent-soft:${P.yellow100};
--juv-accent-bg:${P.amber100};
--juv-accent-deep:${P.yellow700};
--juv-accent-text:${P.amber700};
--juv-on-accent:${P.ink900};
--juv-font-display:var(--font-juv-display,'Orbitron'),'Eurostile','Bank Gothic',sans-serif;
--juv-font-heading:var(--font-juv-heading,'Young Serif'),'Source Serif 4',Georgia,serif;
--juv-font-body:var(--font-juv-body,'Questrial'),'Century Gothic','Avant Garde',sans-serif;
--juv-font-serif:var(--font-juv-serif,'Source Serif 4'),'Iowan Old Style',Georgia,serif;
--juv-type-micro:11px;--juv-type-xs:13px;--juv-type-sm:15px;--juv-type-ui:16px;--juv-type-md:17px;--juv-type-lg:22px;--juv-type-xl:28px;--juv-type-2xl:36px;--juv-type-3xl:50px;--juv-type-4xl:68px;--juv-type-5xl:80px;
--juv-leading-tight:1.05;--juv-leading-heading:1.15;--juv-leading-snug:1.25;--juv-leading-quote:1.35;--juv-leading-body:1.55;--juv-leading-prose:1.6;
--juv-tracking-display:.04em;--juv-tracking-label:.08em;--juv-tracking-heading:-.01em;
--juv-space-1:4px;--juv-space-2:8px;--juv-space-3:12px;--juv-space-4:16px;--juv-space-5:24px;--juv-space-6:32px;--juv-space-7:48px;--juv-space-8:64px;--juv-space-9:96px;
--juv-r-sm:6px;--juv-r-md:12px;--juv-r-lg:24px;--juv-r-pill:999px;
--juv-container:1080px;--juv-container-wide:1440px;--juv-gutter-wide:clamp(20px,4vw,56px);--juv-gutter:24px;--juv-section-y:clamp(48px,7vw,88px);--juv-rail:200px;
--juv-control-sm:32px;--juv-control-md:44px;--juv-control-lg:54px;
--juv-border-w:1.5px;
--juv-depth-sm:0 1px 1px rgba(59,45,26,.08),0 2px 6px rgba(59,45,26,.07);
--juv-depth-md:0 1px 2px rgba(59,45,26,.08),0 10px 24px -8px rgba(59,45,26,.18);
--juv-depth-lg:0 2px 4px rgba(59,45,26,.08),0 26px 52px -14px rgba(59,45,26,.28);
--juv-shadow-inset:inset 0 16px 24px -20px rgba(59,45,26,.26),inset 0 -12px 20px -18px rgba(59,45,26,.14);
--juv-shadow-inset-dark:inset 0 18px 28px -20px rgba(0,0,0,.55),inset 0 -14px 24px -18px rgba(0,0,0,.35);
--juv-shadow-bar:0 1px 0 rgba(255,253,248,.7) inset,0 8px 20px -10px rgba(59,45,26,.32);
--juv-shadow-glow:0 0 0 6px rgba(224,160,56,.30);
--juv-shadow-emblem:0 0 0 1px rgba(251,243,228,.14),0 34px 60px -18px rgba(0,0,0,.6),0 10px 22px rgba(0,0,0,.3);
--juv-ring-step:14px;
--juv-paper-grain:${PAPER_GRAIN};
--juv-grain-light:${GRAIN_LIGHT};
--juv-ease:cubic-bezier(.2,.8,.2,1);
--juv-dur-fast:120ms;
--juv-dur:220ms;
--juv-dur-pulse:2400ms;
--juv-measure:62ch;
}
${NIGHT}{
--juv-canvas:${P.nightBg};
--juv-surface:${P.nightSurface};
--juv-raised:${P.nightRaised};
--juv-sunken:${P.nightSurface};
--juv-grounded:${P.nightSurface};
--juv-earth:#120D08;
--juv-night:#10262D;
--juv-text:${P.nightText};
--juv-text-2:${P.nightSecondary};
--juv-text-muted:${P.nightMuted};
--juv-text-faint:${P.nightLine};
--juv-text-earth:${P.earth300};
--juv-link:${P.blue300};
--juv-link-hover:${P.blue100};
--juv-line:${P.nightLine};
--juv-line-faint:${P.nightLine};
--juv-line-strong:${P.nightSecondary};
--juv-field-line:${P.nightMuted};
--juv-action:${P.nightText};
--juv-action-hover:${P.blue300};
--juv-on-action:${P.nightBg};
--juv-focus:${P.amber300};
--juv-accent:${P.yellow500};
--juv-accent-hover:${P.yellow300};
--juv-accent-soft:#3A3214;
--juv-accent-bg:#2F2616;
--juv-accent-deep:${P.yellow700};
--juv-accent-text:${P.amber300};
--juv-on-accent:${P.ink900};
--juv-paper-grain:${GRAIN_LIGHT};
--juv-depth-sm:0 1px 1px rgba(0,0,0,.3),0 2px 6px rgba(0,0,0,.28);
--juv-depth-md:0 1px 2px rgba(0,0,0,.3),0 10px 24px -8px rgba(0,0,0,.5);
--juv-depth-lg:0 2px 4px rgba(0,0,0,.3),0 26px 52px -14px rgba(0,0,0,.6);
--juv-shadow-inset:var(--juv-shadow-inset-dark);
--juv-shadow-bar:0 8px 20px -10px rgba(0,0,0,.6);
}`;

/** The dials (kit/manifest.json): corners soft (24px, the card's own) / subtle (12px) / square (0); spacing balanced (the design's) /
 *  compact / airy. Buttons stay pills on every corner dial except square, where the design asks for square fields and keeps pills. */
export const JUV_DIALS_CSS = `
${S}[data-site-corners="subtle"]{--juv-r-lg:12px;--juv-r-md:8px}
${S}[data-site-corners="square"]{--juv-r-lg:0px;--juv-r-md:0px;--juv-r-sm:0px}
${S}[data-site-spacing="compact"]{--juv-section-y:clamp(36px,5vw,64px);--juv-gutter:18px}
${S}[data-site-spacing="airy"]{--juv-section-y:clamp(64px,9vw,120px)}
`;

/** The five families as `data-scheme` blocks: the site root names the family the owner's accent is (juvScheme), so each register wears
 *  that family's own measured values. Fork is the root's own, so it needs no block. Any other colour is `custom`: Day wears the owner's
 *  hex through --color-primary*, Night keeps the fork (a hand-picked day colour has no measured night pair). */
export const JUV_ACCENT_CSS = (Object.keys(JUV_ACCENTS) as JuvAccentId[])
  .filter((id) => id !== "fork")
  .map((id) => {
    const { day: d, night: n } = JUV_ACCENTS[id];
    return `${S}[data-scheme="${id}"]{--juv-accent:${d.accent};--juv-accent-hover:${d.hover};--juv-accent-soft:${d.soft};--juv-accent-bg:${d.bg};--juv-accent-deep:${d.deep};--juv-accent-text:${d.text};--juv-on-accent:${d.on}}
${NIGHT}[data-scheme="${id}"]{--juv-accent:${n.accent};--juv-accent-hover:${n.hover};--juv-accent-soft:${n.soft};--juv-accent-bg:${n.bg};--juv-accent-deep:${n.deep};--juv-accent-text:${n.text};--juv-on-accent:${n.on}}`;
  })
  .join("\n") + `
${S}[data-scheme="custom"]:not([data-th="night"]){--juv-accent:var(--color-primary);--juv-accent-hover:var(--color-primary-hover);--juv-accent-text:var(--color-primary-strong);--juv-accent-bg:var(--color-primary-bg);--juv-on-accent:var(--color-text-on-primary)}`;

/** The family a colour is (matched on either register's fill), or null for any other colour. */
export function juvAccentId(hex: string | null | undefined): JuvAccentId | null {
  const want = hex?.trim().toUpperCase();
  if (!want) return null;
  return (Object.keys(JUV_ACCENTS) as JuvAccentId[]).find((id) => JUV_ACCENTS[id].day.accent.toUpperCase() === want || JUV_ACCENTS[id].night.accent.toUpperCase() === want) ?? null;
}

/** The data-scheme a website root carries for the owner's accent: its family, the fork when none is set, `custom` for any other hex. */
export function juvScheme(brandAccent: string | null | undefined): JuvAccentId | "custom" {
  const accent = brandAccent?.trim() || null;
  if (!accent || !HEX_ACCENT.test(accent)) return "fork";
  return juvAccentId(accent) ?? "custom";
}

/** The flat token set mail and previews wear for Jack Up the Vibe (Day, fork yellow). Literal hex, because a mail client reads no
 *  variable. The solid is ink (primary buttons are ink, kit README); the accent is the fork. */
export const JUV_SURFACE = {
  canvas: P.paper50,
  raised: P.paper0,
  elevated: P.paper0,
  border: P.earth300,
  text: P.ink900,
  muted: P.ink700,
  subtle: P.ink500,
  solid: P.ink900,
  onSolid: P.paper0,
  dark: false,
  accent: { accent: P.yellow500, text: P.amber700, on: P.ink900, bg: P.amber100 },
  semantic: { success: P.green700, info: P.blue700, danger: "#B3402A" },
} as const satisfies ThemeSurface;

/** The Space's --color-primary* family on a Jack Up the Vibe website (Day values; the Night register re-points the skin's own tokens).
 *  No accent, or a family: that family's measured ramp. Any other hex: that hex, a deeper text shade, and a label (paper or ink) that
 *  reads. */
export function juvAccentVars(brandAccent: string | null | undefined): AccentVars {
  const accent = brandAccent?.trim() || null;
  const family = accent && HEX_ACCENT.test(accent) ? juvAccentId(accent) : null;
  if (!accent || !HEX_ACCENT.test(accent) || family) {
    const f = JUV_ACCENTS[family ?? "fork"].day;
    return {
      "--color-primary": f.accent,
      "--color-primary-hover": f.hover,
      "--color-primary-strong": f.text,
      "--color-primary-bg": f.bg,
      "--color-text-on-primary": f.on,
    };
  }
  const paper = JUV_SURFACE.raised;
  const ink = JUV_SURFACE.text;
  return {
    "--color-primary": accent,
    "--color-primary-hover": `color-mix(in srgb, ${accent} 80%, black)`,
    "--color-primary-strong": `color-mix(in srgb, ${accent} 70%, black)`,
    "--color-primary-bg": `color-mix(in srgb, ${accent} 10%, ${JUV_SURFACE.canvas})`,
    "--color-text-on-primary": contrastRatio(paper, accent) >= 4.5 ? paper : ink,
  };
}

/** The scope line the design keeps in every footer and beside every claim (readme §3). */
export const JUV_SCOPE_LINE = "This work is complementary and is not a substitute for medical treatment, psychotherapy or addiction care.";
