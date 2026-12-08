// THE TRAVEL THEME TOKENS (id `travel`, editor theme `Travel`). Every value is read line for line from the Claude Design export
// "Travel Design System" (owner 2026-12-08): tokens/colors.css, tokens/typography.css and tokens/base.css. The only changes are
// mechanical: each name gains the `--tv-` prefix so nothing collides with Frequency's own `--accent` or `--space-*`, `:root`
// becomes the theme root [data-house-theme="travel"], and the two faces read the self-hosted next/font variables first
// (components/sites/travel-fonts.ts) instead of the Google Fonts @import. Day ("Paper and sea") is the root; Night ("Dusk at the
// water") is [data-time="night"]; [data-ground="deep"] flips the dark lagoon band and footer in both registers.
// The five body sizes are named `--tv-fs-*` (the export's `--text-xs` to `--text-xl`) so they do not read as size utilities.
// A value changes only with a new export from the owner, ported the same mechanical way.
// PURE: no React, no Supabase.

export const TRAVEL_TOKEN_NAMES = [
  "--tv-accent",
  "--tv-accent-2",
  "--tv-accent-2-soft",
  "--tv-accent-2-text",
  "--tv-accent-soft",
  "--tv-action-primary",
  "--tv-action-primary-hover",
  "--tv-action-primary-text",
  "--tv-action-soft",
  "--tv-bg-canvas",
  "--tv-bg-sunken",
  "--tv-border-hair",
  "--tv-border-strong",
  "--tv-coral-100",
  "--tv-coral-400",
  "--tv-coral-500",
  "--tv-coral-600",
  "--tv-coral-700",
  "--tv-danger",
  "--tv-display-lg",
  "--tv-display-md",
  "--tv-display-sm",
  "--tv-display-weight",
  "--tv-display-xl",
  "--tv-display-xs",
  "--tv-dur",
  "--tv-dur-route",
  "--tv-ease",
  "--tv-focus-ring",
  "--tv-font-display",
  "--tv-font-sans",
  "--tv-fs-lg",
  "--tv-fs-md",
  "--tv-fs-sm",
  "--tv-fs-xl",
  "--tv-fs-xs",
  "--tv-gold-100",
  "--tv-gold-400",
  "--tv-gold-500",
  "--tv-gold-700",
  "--tv-grain-blend",
  "--tv-grain-opacity",
  "--tv-gutter",
  "--tv-ink-400",
  "--tv-ink-500",
  "--tv-ink-700",
  "--tv-ink-900",
  "--tv-lagoon-100",
  "--tv-lagoon-300",
  "--tv-lagoon-500",
  "--tv-lagoon-600",
  "--tv-lagoon-700",
  "--tv-lagoon-900",
  "--tv-leading-body",
  "--tv-leading-snug",
  "--tv-leading-tight",
  "--tv-maxw",
  "--tv-measure",
  "--tv-paper-0",
  "--tv-paper-100",
  "--tv-paper-200",
  "--tv-paper-300",
  "--tv-paper-50",
  "--tv-photo-frame",
  "--tv-photo-scrim",
  "--tv-radius-card",
  "--tv-radius-control",
  "--tv-radius-panel",
  "--tv-radius-photo",
  "--tv-radius-pill",
  "--tv-sand-200",
  "--tv-sand-400",
  "--tv-sand-50",
  "--tv-sand-500",
  "--tv-sea-700",
  "--tv-sea-800",
  "--tv-sea-900",
  "--tv-sea-950",
  "--tv-section",
  "--tv-shadow-inset",
  "--tv-shadow-lift",
  "--tv-shadow-soft",
  "--tv-shadow-tint",
  "--tv-skeleton",
  "--tv-space-1",
  "--tv-space-2",
  "--tv-space-3",
  "--tv-space-4",
  "--tv-space-5",
  "--tv-space-6",
  "--tv-space-7",
  "--tv-space-8",
  "--tv-space-9",
  "--tv-success",
  "--tv-surface-card",
  "--tv-surface-deep",
  "--tv-surface-raised",
  "--tv-tap",
  "--tv-text-body",
  "--tv-text-faint",
  "--tv-text-link",
  "--tv-text-muted",
  "--tv-text-on-accent",
  "--tv-text-on-photo",
  "--tv-text-strong",
  "--tv-tracking-display",
  "--tv-warning"
] as const

export const TRAVEL_TOKENS_CSS = `
/* Travel colors. Day "Paper and sea" on :root, Night "Dusk at the water" on [data-time="night"]. Components use the semantic names only. */
[data-house-theme="travel"]{
/* base ramps */
--tv-shadow-tint:#5C401C;--tv-paper-0:#FFFFFF;--tv-paper-50:#FFFCF7;--tv-paper-100:#FAF4EC;--tv-paper-200:#F1E7D9;--tv-paper-300:#E4D7C4;
--tv-ink-900:#221A16;--tv-ink-700:#43372F;--tv-ink-500:#6B5D53;--tv-ink-400:#75675C;
--tv-lagoon-100:#D9EEEC;--tv-lagoon-300:#7CC4C6;--tv-lagoon-500:#14868F;--tv-lagoon-600:#0F6F78;--tv-lagoon-700:#0B5A62;--tv-lagoon-900:#0C2624;
--tv-gold-100:#FAEBC4;--tv-gold-400:#F0BF52;--tv-gold-500:#E0A526;--tv-gold-700:#8A5F08;
--tv-coral-100:#FBDDD4;--tv-coral-400:#FF8A6E;--tv-coral-500:#E8553D;--tv-coral-600:#C8402A;--tv-coral-700:#A93320;
--tv-sea-950:#081C1B;--tv-sea-900:#0C2624;--tv-sea-800:#12322F;--tv-sea-700:#183D39;
--tv-sand-50:#F4EEDF;--tv-sand-200:#D5D9CF;--tv-sand-400:#9FB3AC;--tv-sand-500:#8CA09B;
/* semantic, Day */
--tv-bg-canvas:var(--tv-paper-100);--tv-bg-sunken:var(--tv-paper-200);--tv-surface-card:var(--tv-paper-50);--tv-surface-raised:var(--tv-paper-0);
--tv-text-strong:var(--tv-ink-900);--tv-text-body:var(--tv-ink-700);--tv-text-muted:var(--tv-ink-500);--tv-text-faint:var(--tv-ink-400);--tv-text-on-accent:var(--tv-paper-0);
--tv-border-hair:rgba(34,26,22,.1);--tv-border-strong:rgba(34,26,22,.28);
--tv-accent:var(--tv-lagoon-700);--tv-accent-soft:var(--tv-lagoon-100);--tv-accent-2:var(--tv-gold-500);--tv-accent-2-soft:var(--tv-gold-100);--tv-accent-2-text:var(--tv-gold-700);
--tv-action-primary:var(--tv-coral-600);--tv-action-primary-text:var(--tv-paper-0);--tv-action-primary-hover:var(--tv-coral-700);--tv-action-soft:var(--tv-coral-100);
--tv-focus-ring:var(--tv-lagoon-500);--tv-text-link:var(--tv-lagoon-700);
--tv-success:#2F7D4F;--tv-warning:var(--tv-gold-700);--tv-danger:#B3261E;
--tv-photo-frame:var(--tv-paper-0);--tv-skeleton:rgba(34,26,22,.07);
--tv-shadow-soft:0 0 0 1px rgba(34,26,22,.05),0 1px 1px rgba(92,64,28,.05),0 4px 8px -2px rgba(92,64,28,.07),0 16px 32px -14px rgba(92,64,28,.16);
--tv-shadow-lift:0 0 0 1px rgba(34,26,22,.05),0 2px 4px rgba(92,64,28,.06),0 12px 20px -8px rgba(92,64,28,.12),0 36px 64px -24px rgba(92,64,28,.3);--tv-shadow-inset:inset 0 1px 0 rgba(255,255,255,.7),inset 0 0 0 1px rgba(34,26,22,.04);--tv-grain-opacity:.55;/* @kind other */--tv-grain-blend:multiply;/* @kind other */
--tv-surface-deep:var(--tv-lagoon-900);--tv-photo-scrim:#140E0A;--tv-text-on-photo:var(--tv-paper-0);
color-scheme:light}
[data-house-theme="travel"][data-time="night"],[data-house-theme="travel"] [data-time="night"]{
--tv-bg-canvas:var(--tv-sea-900);--tv-bg-sunken:var(--tv-sea-950);--tv-surface-card:var(--tv-sea-800);--tv-surface-raised:var(--tv-sea-700);
--tv-text-strong:var(--tv-sand-50);--tv-text-body:var(--tv-sand-200);--tv-text-muted:var(--tv-sand-400);--tv-text-faint:var(--tv-sand-500);--tv-text-on-accent:var(--tv-sea-950);
--tv-border-hair:rgba(244,238,223,.14);--tv-border-strong:rgba(244,238,223,.36);
--tv-accent:#5FD0CC;--tv-accent-soft:rgba(95,208,204,.16);--tv-accent-2:var(--tv-gold-400);--tv-accent-2-soft:rgba(240,191,82,.16);--tv-accent-2-text:var(--tv-gold-400);
--tv-action-primary:var(--tv-coral-400);--tv-action-primary-text:#1A1410;--tv-action-primary-hover:#FFA28B;--tv-action-soft:rgba(255,138,110,.16);
--tv-focus-ring:#7FDCD7;--tv-text-link:#7FDCD7;
--tv-success:#6FCF97;--tv-warning:var(--tv-gold-400);--tv-danger:#FF8A80;
--tv-photo-frame:var(--tv-sand-50);--tv-skeleton:rgba(244,238,223,.1);
--tv-shadow-soft:0 0 0 1px rgba(244,238,223,.07),0 1px 1px rgba(2,10,10,.3),0 4px 8px -2px rgba(2,10,10,.35),0 16px 32px -14px rgba(2,10,10,.6);
--tv-shadow-lift:0 0 0 1px rgba(244,238,223,.09),0 2px 4px rgba(2,10,10,.3),0 12px 20px -8px rgba(2,10,10,.5),0 36px 64px -24px rgba(2,10,10,.8);--tv-shadow-inset:inset 0 1px 0 rgba(244,238,223,.07),inset 0 0 0 1px rgba(244,238,223,.04);--tv-grain-opacity:.3;/* @kind other */--tv-grain-blend:soft-light;/* @kind other */
--tv-surface-deep:var(--tv-sea-950);
color-scheme:dark}
/* Deep ground: the dark lagoon bands (how it works, footer). Same values in Day and Night. */
[data-house-theme="travel"][data-ground="deep"],[data-house-theme="travel"] [data-ground="deep"]{--tv-ground:var(--tv-surface-deep);
--tv-text-strong:var(--tv-sand-50);--tv-text-body:var(--tv-sand-200);--tv-text-muted:var(--tv-sand-400);--tv-text-faint:var(--tv-sand-500);
--tv-border-hair:rgba(244,238,223,.14);--tv-border-strong:rgba(244,238,223,.36);
--tv-surface-card:rgba(244,238,223,.07);--tv-surface-raised:rgba(244,238,223,.1);
--tv-accent:var(--tv-gold-400);--tv-accent-soft:rgba(240,191,82,.16);--tv-text-link:var(--tv-sand-50);--tv-focus-ring:var(--tv-gold-400);
--tv-action-primary:var(--tv-coral-400);--tv-action-primary-text:#1A1410;--tv-action-primary-hover:#FFA28B}
/* Travel type. Display: Funnel Display (headlines only). Text: Funnel Sans. Both Google Fonts. One family, two cuts, so every surface reads as one voice. */
[data-house-theme="travel"]{
--tv-font-display:var(--font-tv-display,'Funnel Display'),'Funnel Display','Helvetica Neue',Helvetica,Arial,sans-serif;
--tv-font-sans:var(--font-tv-body,'Funnel Sans'),'Funnel Sans','Helvetica Neue',Helvetica,Arial,sans-serif;
--tv-display-weight:600;/* @kind font */
/* scale: nothing under 13px, body 16 to 17 */
--tv-fs-xs:13px;--tv-fs-sm:15px;--tv-fs-md:16px;--tv-fs-lg:17px;--tv-fs-xl:20px;
--tv-display-xs:21px;--tv-display-sm:27px;--tv-display-md:clamp(30px,3.6vw,50px);/* @kind font */--tv-display-lg:clamp(38px,5.6vw,80px);/* @kind font */--tv-display-xl:clamp(46px,8.4vw,128px);/* @kind font */
--tv-leading-tight:1.02;--tv-leading-snug:1.25;--tv-leading-body:1.55;
--tv-tracking-display:-.035em;--tv-measure:60ch}
/* Travel base: radii, spacing, motion, element defaults. */
[data-house-theme="travel"]{
--tv-radius-card:24px;--tv-radius-control:14px;--tv-radius-pill:999px;--tv-radius-photo:20px;--tv-radius-panel:36px;
--tv-space-1:4px;--tv-space-2:8px;--tv-space-3:12px;--tv-space-4:16px;--tv-space-5:24px;--tv-space-6:32px;--tv-space-7:48px;--tv-space-8:64px;--tv-space-9:96px;
--tv-gutter:clamp(20px,5vw,72px);/* @kind spacing */--tv-maxw:1240px;--tv-section:clamp(56px,7.5vw,120px);/* @kind spacing */
--tv-tap:44px;--tv-ease:cubic-bezier(.2,.7,.2,1);/* @kind other */--tv-dur:180ms;/* @kind other */--tv-dur-route:1400ms;/* @kind other */}
@media(min-width:1800px){[data-house-theme="travel"]{--tv-maxw:1480px}}
[data-house-theme="travel"]{background:var(--tv-bg-canvas);color:var(--tv-text-body);font:400 var(--tv-fs-lg)/var(--tv-leading-body) var(--tv-font-sans);-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
[data-house-theme="travel"] *{box-sizing:border-box}
[data-house-theme="travel"] a{color:var(--tv-text-link);text-underline-offset:3px}
[data-house-theme="travel"] a:hover{color:var(--tv-text-strong)}
[data-house-theme="travel"] :focus-visible{outline:2px solid var(--tv-focus-ring);outline-offset:3px;border-radius:4px}
[data-house-theme="travel"] h1,[data-house-theme="travel"] h2,[data-house-theme="travel"] h3,[data-house-theme="travel"] h4{font-family:var(--tv-font-display);font-weight:var(--tv-display-weight);color:var(--tv-text-strong);letter-spacing:var(--tv-tracking-display);line-height:var(--tv-leading-tight);margin:0;text-wrap:balance}
[data-house-theme="travel"] h1{font-size:var(--tv-display-lg)}[data-house-theme="travel"] h2{font-size:var(--tv-display-md)}[data-house-theme="travel"] h3{font-size:var(--tv-display-xs);letter-spacing:-.02em;line-height:1.15}[data-house-theme="travel"] h4{font-size:var(--tv-fs-lg)}
[data-house-theme="travel"] strong{font-weight:600;color:var(--tv-text-strong)}
[data-house-theme="travel"] button,[data-house-theme="travel"] input,[data-house-theme="travel"] textarea,[data-house-theme="travel"] select{font-family:var(--tv-font-sans)}
[data-house-theme="travel"] p{margin:0;text-wrap:pretty;max-width:var(--tv-measure)}
[data-house-theme="travel"] img{display:block;max-width:100%}
@media(prefers-reduced-motion:reduce){[data-house-theme="travel"] *{animation:none!important;transition:none!important}}
`

/** The flat palette theme-aware mail and Spotlight read (a mail client cannot resolve a CSS variable). Day, from the export's
 *  theme-contract.travel.json `tokens.day`: paper grounds, ink text, the coral action and the lagoon accent. */
export const TRAVEL_SURFACE = {
  dark: false,
  canvas: '#FAF4EC',
  raised: '#FFFCF7',
  elevated: '#FFFFFF',
  border: '#E4D7C4',
  text: '#43372F',
  muted: '#6B5D53',
  subtle: '#75675C',
  solid: '#C8402A',
  onSolid: '#FFFFFF',
  accent: { accent: '#0B5A62', text: '#0B5A62', on: '#FFFFFF', bg: '#D9EEEC' },
  semantic: { success: '#2F7D4F', info: '#14868F', danger: '#B3261E' },
} as const

/** The inks the design draws: the lagoon (the accent), the coral (every primary action) and the gold (stamps and seals). Lagoon is the default. */
export const TRAVEL_ACCENTS = [
  { id: 'lagoon', label: 'Lagoon', accent: '#0B5A62', text: '#0B5A62', on: '#FFFFFF' },
  { id: 'coral', label: 'Coral', accent: '#C8402A', text: '#A93320', on: '#FFFFFF' },
  { id: 'gold', label: 'Gold', accent: '#E0A526', text: '#8A5F08', on: '#221A16' },
] as const
