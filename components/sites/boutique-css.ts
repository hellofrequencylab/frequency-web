import { SERVICES_CSS } from '@/components/sites/services-css'
import { BOUTIQUE_ACCENT_CSS, BOUTIQUE_DIALS_CSS, BOUTIQUE_TOKENS_CSS } from '@/lib/theme/boutique'

const A = '[data-house-theme="boutique"]'

// THE BOUTIQUE SKIN: the Shear skin (components/sites/shear-css.ts) as a PUBLIC theme (owner 2026-12-16: "duplicate themes with the
// full kit, available in the theme store"), on its own root and its own --btq-* tokens so neither theme ever restyles the other. The
// token sheet (lib/theme/boutique.ts) plus Frequency's native role blocks restyled through the theme: the Services role sheet re-pointed
// at Boutique's tokens (the Travel and Celestial Table way), so every block keeps its editor behaviour and wears linen, sage, clay and
// the forest band. Then the element rules (the design's type, buttons and fields) and the Boutique layer last: the film grain on every
// ground, the arch on portraits and story photographs, the forest band over the leaf texture with light falling from the top, the wide
// hairline display face with its narrower italic exhale, the expanded caps, and the layered green-black shadows. Every value is a
// --btq-* token; nothing here spells a colour, a face or a size. The one change from Shear: the lockup is the Space's own name as a
// wordmark (or its uploaded logo), because no studio's mark ships with a public theme.

const BLOCK_ALIASES = `${A},${A} [data-th]{
--btq-role-ink-950:var(--btq-deep);--btq-role-ink-900:var(--btq-bg);--btq-role-ink-850:var(--btq-surface);--btq-role-ink-800:var(--btq-raised);--btq-role-ink-700:var(--btq-sunken);
--btq-role-chrome-50:var(--btq-ink);--btq-role-chrome-200:var(--btq-ink-muted);
--btq-role-flare-300:var(--btq-sage-300);--btq-role-flare-400:var(--btq-sage-500);--btq-role-flare-500:var(--btq-accent);--btq-role-flare-600:var(--btq-accent-hover);--btq-role-flare-700:var(--btq-accent-deep);
--btq-role-accent:var(--btq-accent);--btq-role-accent-hover:var(--btq-accent-hover);--btq-role-accent-text:var(--btq-on-accent);--btq-role-accent-tint:var(--btq-accent-soft);
--btq-role-surface-page:var(--btq-bg);--btq-role-surface-sunken:var(--btq-sunken);--btq-role-surface-card:var(--btq-surface);--btq-role-surface-raised:var(--btq-raised);
--btq-role-text-primary:var(--btq-ink);--btq-role-text-secondary:var(--btq-ink-muted);--btq-role-text-muted:var(--btq-ink-subtle);--btq-role-text-accent:var(--btq-accent-text);
--btq-role-border-default:var(--btq-line);--btq-role-border-hairline:1px;--btq-role-border-strong:var(--btq-line-strong);--btq-role-border-subtle:var(--btq-line);
--btq-role-focus-ring:var(--btq-focus);
--btq-role-swell-300:var(--btq-clay-soft);--btq-role-swell-500:var(--btq-clay);--btq-role-halo-300:var(--btq-sage-200);--btq-role-halo-500:var(--btq-accent);
--btq-role-action-primary:var(--btq-accent);--btq-role-action-primary-text:var(--btq-on-accent);
--btq-role-success-500:var(--btq-success);--btq-role-warning-500:var(--btq-warning);--btq-role-danger-500:var(--btq-danger);
--btq-role-font-body:var(--btq-font-sans);--btq-role-font-display:var(--btq-font-display);--btq-role-font-mono:var(--btq-font-sans);--btq-role-font-accent:var(--btq-font-display);
--btq-role-fs-body-l:var(--btq-type-body-lg);--btq-role-fw-regular:400;--btq-role-fw-medium:500;--btq-role-fw-bold:600;--btq-role-fw-heavy:600;
--btq-role-lh-body:var(--btq-lead-body);--btq-role-lh-display:var(--btq-lead-display);--btq-role-ls-display:-.01em;--btq-role-ls-button:var(--btq-button-track);--btq-role-ls-mono:var(--btq-label-track);--btq-role-stretch-display:112.5%;
--btq-role-dur-fast:var(--btq-dur-quick);--btq-role-dur-base:var(--btq-dur-calm);--btq-role-ease-out:var(--btq-ease-breath);
--btq-role-container-max:var(--btq-container);--btq-role-gutter:var(--btq-gutter);--btq-role-radius-sm:var(--btq-radius-sm);--btq-role-radius-md:var(--btq-radius-md);--btq-role-radius-lg:var(--btq-radius-lg);--btq-role-radius-xl:var(--btq-radius-lg);--btq-role-radius-pill:var(--btq-radius-pill);
--btq-role-sheen:none;--btq-role-depth-sm:var(--btq-shadow-soft);--btq-role-depth-md:var(--btq-shadow-soft);--btq-role-depth-lg:var(--btq-shadow-lift);--btq-role-shadow-glow:none;
--btq-role-glow-sunset:none;--btq-role-glow-sky:none;--btq-role-spread-tr:none;--btq-role-spread-tl:none;--btq-role-spread-br:none;
--btq-role-overlay-bottom:linear-gradient(180deg,transparent 30%,var(--btq-scrim) 92%);--btq-role-overlay-scrim:linear-gradient(90deg,transparent 30%,var(--btq-scrim) 72%);--btq-role-grad-lit:var(--btq-accent);
--btq-role-min:270px;--btq-role-wm-len:0;
}`

const ROLE_BLOCKS = SERVICES_CSS.replaceAll('[data-house-theme="services"]', A)
  .replace(/--sv-shadow-(sm|md|lg)\b/g, '--btq-role-depth-$1')
  .replace(/--sv-/g, '--btq-role-')
  .replaceAll('sv-shimmer', 'btq-role-shimmer')
  .replaceAll('sv-drift', 'btq-role-drift')
  .replaceAll('sv-marquee', 'btq-role-marquee')

/** The design's element rules for native blocks: the semantic names every house component reads, Playfair wide and light with a
 *  narrower italic exhale, expanded Mona Sans caps, sage pills with a glint, warm fields set a breath into the page. */
const ELEMENTS = `
${A}{
 --color-canvas:var(--btq-bg);--color-surface:var(--btq-surface);--color-surface-post:var(--btq-surface);--color-surface-elevated:var(--btq-raised);--color-surface-hover:var(--btq-sunken);
 --color-border:var(--btq-line);--color-border-strong:var(--btq-line-strong);--color-text:var(--btq-ink);--color-text-muted:var(--btq-ink-muted);--color-text-subtle:var(--btq-ink-subtle);
 --color-primary:var(--btq-accent);--color-primary-hover:var(--btq-accent-hover);--color-primary-strong:var(--btq-accent-text);--color-primary-bg:var(--btq-accent-bg);--color-text-on-primary:var(--btq-on-accent);
 --color-focus-ring:var(--btq-focus);--color-success:var(--btq-success);--color-warning:var(--btq-warning);--color-danger:var(--btq-danger);--color-info:var(--btq-accent);--color-ink:var(--btq-deep);--color-on-ink:var(--btq-on-deep);
 --radius-control:var(--btq-radius-pill);--radius-card:var(--btq-radius-lg);--radius-cover:var(--btq-radius-lg);--radius-media:var(--btq-radius-lg);
 --font-display:var(--btq-font-display);--font-body:var(--btq-font-sans);--font-label:var(--btq-font-sans);
 --shadow-float:var(--btq-shadow-lift);--design-display-tracking:-.01em;--design-display-leading:var(--btq-lead-display);
 --space-section:var(--btq-section);--space-gutter:var(--btq-gutter);--ease-out:var(--btq-ease-breath);
 position:relative;isolation:isolate;background-color:var(--btq-bg);background-image:var(--btq-grain);background-size:var(--btq-grain-size);color:var(--btq-ink);font-family:var(--btq-font-sans);font-optical-sizing:auto;text-wrap:pretty;-webkit-font-smoothing:antialiased;
}
${A} .sv-display,${A} .hs-h1,${A} .hs-h2{font-family:var(--btq-font-display);font-weight:var(--btq-display-weight);font-variation-settings:var(--btq-display-axes);letter-spacing:-.01em;line-height:var(--btq-lead-display);text-wrap:balance;color:var(--btq-ink)}
${A} .sv-display em,${A} .hs-h1 em,${A} .hs-h2 em,${A} .sv-hero-copy .sv-display em{font-style:italic;font-weight:300;font-variation-settings:var(--btq-italic-axes);color:var(--btq-accent-text);background:none;-webkit-background-clip:border-box;background-clip:border-box;animation:none;padding-right:0}
${A} .sv-hero .sv-display,${A} .hs-h1{font-size:var(--btq-type-display)}
${A} .sv-sec .sv-display,${A} .hs-h2{font-size:var(--btq-type-h1)}
${A} .sv-lede,${A} .hs-lede{font-size:var(--btq-type-body-lg);line-height:var(--btq-lead-body);color:var(--btq-ink-muted);max-width:var(--btq-measure)}
${A} .sv-eyebrow,${A} .sv-mono,${A} .hs-eyebrow,${A} .hs-label,${A} .hs-badge{font-family:var(--btq-font-sans);font-size:var(--btq-type-label);font-weight:600;line-height:1.4;font-stretch:var(--btq-label-stretch);letter-spacing:var(--btq-label-track);text-transform:uppercase;color:var(--btq-accent-text)}
${A} .sv-card,${A} .sv-panel,${A} .sv-tile,${A} .sv-qf-card{border:0;border-radius:var(--btq-radius-lg);background-color:var(--btq-surface);background-image:var(--btq-grain);background-size:var(--btq-grain-size);box-shadow:var(--btq-shadow-edge),var(--btq-shadow-soft)}
${A} .sv-btn,${A} .hs-btn,${A} .hs-btn-primary,${A} .hs-btn-dark{border:1px solid transparent;border-radius:var(--btq-radius-pill);background:var(--btq-accent);color:var(--btq-on-accent);min-height:48px;padding-inline:var(--btq-space-8);font-family:var(--btq-font-sans);font-size:var(--btq-type-label);font-weight:600;font-stretch:var(--btq-button-stretch);letter-spacing:var(--btq-button-track);text-transform:uppercase;box-shadow:var(--btq-shadow-button);transition:background var(--btq-dur-calm) var(--btq-ease-breath),box-shadow var(--btq-dur-calm) var(--btq-ease-breath),transform var(--btq-dur-quick) var(--btq-ease-breath)}
${A} .sv-btn:hover,${A} .hs-btn:hover{background:var(--btq-accent-hover);box-shadow:var(--btq-shadow-button),var(--btq-shadow-soft)}
${A} .sv-btn:active,${A} .hs-btn:active{transform:translateY(1px)}
${A} input,${A} textarea,${A} select{background:var(--btq-surface);border:1px solid var(--btq-line-strong);border-radius:var(--btq-radius-sm);color:var(--btq-ink);font-family:var(--btq-font-sans);box-shadow:var(--btq-shadow-press)}
${A} input:focus,${A} textarea:focus,${A} select:focus{border-color:var(--btq-focus);outline:none;box-shadow:var(--btq-shadow-press),0 0 0 3px var(--btq-accent-soft)}
${A} ::placeholder{color:var(--btq-ink-subtle);opacity:1}
${A} ::selection{background:var(--btq-accent-soft);color:var(--btq-ink)}
`

/** The Boutique layer, read by the native role blocks through their data-role / data-part hooks (components/sites/role-blocks-css.ts). */
const BOUTIQUE_LAYER = `
${A} [data-role]{background-image:var(--btq-grain);background-size:var(--btq-grain-size)}
${A} [data-role] [data-part="eyebrow"]{font-family:var(--btq-font-sans);font-size:var(--btq-type-label);font-weight:600;font-stretch:var(--btq-label-stretch);letter-spacing:var(--btq-label-track);color:var(--btq-accent-text)}
${A} [data-role] [data-part="title"]{font-family:var(--btq-font-display);font-weight:var(--btq-display-weight);font-variation-settings:var(--btq-display-axes);letter-spacing:-.01em;line-height:1.06;text-transform:none}
${A} [data-role] [data-part="title"] em{font-family:var(--btq-font-display);font-weight:300;font-variation-settings:var(--btq-italic-axes);color:var(--btq-accent-text)}
${A} [data-role] [data-part="name"]{font-family:var(--btq-font-display);font-weight:400;font-variation-settings:var(--btq-title-axes);letter-spacing:0;text-transform:none}
${A} [data-role] [data-part="price"],${A} [data-role] [data-part="date"]{font-family:var(--btq-font-display);font-weight:400;font-variation-settings:var(--btq-title-axes);font-variant-numeric:lining-nums proportional-nums;color:var(--btq-clay)}
${A} [data-role] [data-part="index"]{font-family:var(--btq-font-display);font-weight:300;font-variation-settings:var(--btq-italic-axes);color:var(--btq-accent-text)}
${A} [data-role] [data-part="lead"]{font-size:var(--btq-type-body-lg);line-height:var(--btq-lead-body);color:var(--btq-ink-muted)}
${A} [data-role] [data-part="meta"],${A} [data-role] [data-part="badge"],${A} [data-role] [data-part="chip"],${A} [data-role] [data-part="label"]{font-family:var(--btq-font-sans);font-stretch:var(--btq-label-stretch);letter-spacing:.12em;text-transform:uppercase;font-size:var(--btq-type-label);font-weight:600}
${A} [data-role] [data-part="cta"]{border-radius:var(--btq-radius-pill);min-height:48px;padding-inline:var(--btq-space-8);font-family:var(--btq-font-sans);font-size:var(--btq-type-label);font-weight:600;font-stretch:var(--btq-button-stretch);letter-spacing:var(--btq-button-track);text-transform:uppercase;box-shadow:var(--btq-shadow-button);transition:background var(--btq-dur-calm) var(--btq-ease-breath),box-shadow var(--btq-dur-calm) var(--btq-ease-breath),transform var(--btq-dur-quick) var(--btq-ease-breath)}
${A} [data-role] [data-part="cta"][data-kind="secondary"]{box-shadow:none}
${A} [data-role] [data-part="cta"]:hover{box-shadow:var(--btq-shadow-button),var(--btq-shadow-soft)}
${A} [data-role] [data-part="cta"]:active{transform:translateY(1px)}
${A} [data-role] [data-part="input"]{border-radius:var(--btq-radius-sm);background:var(--btq-surface);box-shadow:var(--btq-shadow-press)}
${A} [data-role] [data-card]{border-color:transparent;background-color:var(--btq-surface);background-image:var(--btq-grain);background-size:var(--btq-grain-size);box-shadow:var(--btq-shadow-edge),var(--btq-shadow-soft);transition:box-shadow var(--btq-dur-calm) var(--btq-ease-breath),transform var(--btq-dur-calm) var(--btq-ease-settle)}
${A} [data-role] [data-card]:hover{box-shadow:var(--btq-shadow-edge),var(--btq-shadow-lift)}
${A} [data-role] [data-part="media"]{box-shadow:var(--btq-shadow-photo)}
${A} [data-role] [data-part="media"] img{transition:transform var(--btq-dur-breath) var(--btq-ease-settle)}
${A} [data-role] [data-part="item"]:hover [data-part="media"] img{transform:scale(1.04)}

/* THE ARCH: portraits and story photographs stand in an arched doorway (radius-pill on the top corners only), 4:5. */
${A} [data-role="story"] [data-part="media"],${A} [data-role="people"] [data-part="media"],${A} [data-role="people"] [data-part="portrait"],${A} [data-role="offerings"][data-variant="cards"] [data-part="media"],${A} [data-role="firstvisit"] [data-part="media"],${A} [data-role="proof"] [data-part="portrait"]{--rb-ratio:4/5;clip-path:var(--btq-arch);border-radius:0}

/* THE FOREST BAND: the night garden, at least once a page. Leaf-blade texture under a forest veil, light falling from the top, darker
   edges and film grain; text in sand. */
${A} [data-role][data-tone="band"]{--c-band:var(--btq-deep);--c-on-band:var(--btq-on-deep);background-color:var(--btq-deep);background-image:var(--btq-grain-light),var(--btq-light-fall),var(--btq-vignette),linear-gradient(var(--btq-veil),var(--btq-veil)),var(--btq-leaf);background-size:var(--btq-grain-size),auto,auto,auto,cover;background-position:0 0,center,center,center,center;color:var(--btq-on-deep)}
${A} [data-role][data-tone="band"] [data-part="eyebrow"]{color:var(--btq-on-deep-muted);opacity:1}
${A} [data-role][data-tone="band"] [data-part="title"] em{color:var(--btq-on-deep-muted)}
${A} [data-role][data-tone="band"] [data-part="lead"],${A} [data-role][data-tone="band"] [data-part="body"]{color:var(--btq-on-deep-muted);opacity:1}
${A} [data-role][data-tone="band"] [data-card]{background-color:var(--btq-deep-raised);background-image:var(--btq-grain-light);box-shadow:inset 0 0 0 1px var(--btq-line-deep)}
${A} [data-role][data-tone="band"] [data-part="cta"]{background:var(--btq-sand-50);border-color:var(--btq-sand-50);color:var(--btq-sage-900)}
${A} [data-role][data-tone="band"] [data-part="cta"][data-kind="secondary"]{background:transparent;border-color:var(--btq-on-deep-muted);color:var(--btq-on-deep)}
${A} [data-role][data-tone="band"] [data-part="price"],${A} [data-role][data-tone="band"] [data-part="date"]{color:var(--btq-clay-300)}
${A} [data-role][data-tone="band"] [data-part="cta"]:focus-visible,${A} [data-role][data-tone="band"] a:focus-visible{outline-color:var(--btq-on-deep)}

/* THE PAGE. Every section runs edge to edge, as the design's do: the house page column and its gaps step aside, and each role block
 * keeps its words in its own container with the gutter. Plain sections alternate linen and sunken sage so the page reads in bands,
 * never as cards floating on a ground. */
${A}[data-house-site]{background-color:var(--btq-bg)}
${A}[data-house-site] .mw-page{padding-bottom:0}
${A} .mw-wrap.mw-other{max-width:none;padding:0}
${A} .mw-other>div{padding-block:0;margin:0}
${A} .mw-other>div>*{margin-block:0}
${A} [id]{scroll-margin-top:112px}
${A} [data-role][data-tone="surface"]{--c-surface:var(--btq-sunken);--c-canvas:var(--btq-sunken);background-color:var(--btq-sunken)}
${A} [data-role][data-tone="surface"] [data-card]{background-color:var(--btq-raised)}
/* PHONE. The menu button holds the pages, so the link row under the bar steps aside; the visit card's facts stack (label over
   value); gift cards sit two to a row. */
@media (max-width:760px){${A} .hs-header .hs-nav{display:none}${A} [data-role="locations"] [data-part="item"]{grid-template-columns:1fr;gap:2px}${A} [data-role="shop"] [data-part="list"]{grid-template-columns:repeat(2,minmax(0,1fr))}}
/* Two forest bands in a row keep a seam: a hairline of light between them. */
${A} .site-doc-section:has([data-tone="band"])+.site-doc-section [data-role][data-tone="band"]{box-shadow:inset 0 1px 0 var(--btq-line-deep)}
${A} .site-doc-section:has([data-role]:not([data-tone="band"]):not([data-tone="surface"]):not([data-variant="full"]))+.site-doc-section [data-role]:not([data-tone="band"]):not([data-tone="surface"]):not([data-space-top]:not([data-space-top=""])):not([data-variant="center"]:not(:has([data-part="title"]))){padding-block-start:calc(var(--sp-section) * .45)}
/* A note (the cancellation policy, pricing, energy work) is a quiet paper card in its band, never a strip of its own. */
${A} [data-role="story"][data-variant="center"]:not(:has([data-part="title"])){padding-block:0 var(--sp-section)}
${A} [data-role="story"][data-variant="center"]:not(:has([data-part="title"])) [data-part="inner"]{max-width:46rem}
${A} [data-role="story"][data-variant="center"]:not(:has([data-part="title"])) [data-part="note"]{margin:0 auto;max-width:none;padding:var(--btq-space-6) var(--btq-space-8);border:1px solid var(--btq-line);border-radius:var(--btq-radius-md);background-color:var(--btq-raised);background-image:var(--btq-grain);box-shadow:var(--btq-shadow-edge);text-align:center;font-size:15px;color:var(--color-text-muted)}
${A} [data-role="story"][data-variant="center"]:not(:has([data-part="title"])) [data-part="note"] b{display:block;margin-bottom:var(--btq-space-2);font-family:var(--btq-font-sans);font-size:11px;font-weight:600;font-stretch:var(--btq-label-stretch);letter-spacing:var(--btq-label-track);text-transform:uppercase;color:var(--color-primary)}
${A} [data-role="story"][data-variant="center"]:not(:has([data-part="title"])) [data-part="note"]::before,${A} [data-role="story"][data-variant="center"]:not(:has([data-part="title"])) [data-part="note"]::after{display:none}
/* An empty calendar says what is coming in a dashed paper card, centred, never a loose line. */
${A} [data-role="gatherings"] [data-part="empty"]{margin:0;padding:var(--btq-space-8);border:1px dashed var(--btq-line-strong);border-radius:var(--btq-radius-md);background:color-mix(in srgb,var(--btq-raised) 70%,transparent);text-align:center;font-family:var(--btq-font-display);font-style:italic;font-size:20px;line-height:1.45;color:var(--color-text-muted)}
/* A single plan (The Journey) stands centred, not hanging on the left. */
${A} [data-role="membership"]:not([data-variant="spotlight"]) [data-part="list"]:has(> [data-part="item"]:only-child){grid-template-columns:minmax(0,30rem);justify-content:start}
/* Practitioner cards in a row share one height. */
${A} [data-role="people"] [data-part="list"]{align-items:stretch}
/* Three photographs: one tall on the left, two stacked on the right, no hole. */
@media (min-width:720px){${A} [data-role="gallery"][data-variant="mosaic"] [data-part="list"]:has(> [data-part="item"]:nth-child(3):last-child){grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);grid-auto-rows:minmax(14rem,auto)}${A} [data-role="gallery"][data-variant="mosaic"] [data-part="list"]:has(> [data-part="item"]:nth-child(3):last-child) [data-part="item"]:first-child{grid-column:1;grid-row:1/span 2}${A} [data-role="gallery"][data-variant="mosaic"] [data-part="list"]:has(> [data-part="item"]:nth-child(3):last-child) [data-part="item"]:not(:first-child){grid-column:2}}

/* THE HERO (the design's Hero): the photograph fills the page edge to edge at full strength, a forest scrim rises from the right, and
 * the words stand in the right column: a hairline before the caps eyebrow, the roman line with its italic phrase, the lead, then the
 * sand pill and an underlined text link. */
${A} [data-role="hero"][data-variant="full"]{min-height:clamp(34rem,78vh,54rem);align-items:center;padding-block:clamp(7rem,12vw,10rem) clamp(4rem,7vw,6rem)}
${A} [data-role="hero"][data-variant="full"] [data-part="media"] img{opacity:1}
${A} [data-role="hero"][data-variant="full"] [data-part="media"]::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent 28%,color-mix(in srgb,var(--btq-deep) 62%,transparent) 62%,color-mix(in srgb,var(--btq-deep) 78%,transparent)),linear-gradient(0deg,color-mix(in srgb,var(--btq-deep) 45%,transparent),transparent 40%);pointer-events:none}
${A} [data-role="hero"][data-variant="full"] [data-part="copy"]{justify-self:end;width:min(100%,34rem);color:var(--btq-on-deep)}
${A} [data-role="hero"][data-variant="full"] [data-part="eyebrow"]{display:inline-flex;align-items:center;gap:14px;color:var(--btq-on-deep)}
${A} [data-role="hero"][data-variant="full"] [data-part="eyebrow"]::before{content:"";width:28px;height:1px;background:currentColor;opacity:.7}
${A} [data-role="hero"][data-variant="full"] [data-part="title"]{color:var(--btq-on-deep)}
${A} [data-role="hero"][data-variant="full"] [data-part="title"] em{color:var(--btq-on-deep)}
${A} [data-role="hero"][data-variant="full"] [data-part="lead"]{color:var(--btq-on-deep);opacity:.9}
${A} [data-role="hero"][data-variant="full"] [data-part="cta"]{background:var(--btq-sand-50);border-color:var(--btq-sand-50);color:var(--btq-sage-900)}
${A} [data-role="hero"][data-variant="full"] [data-part="cta"][data-kind="secondary"]{min-height:auto;padding:4px 0;border:0;border-bottom:1px solid currentColor;border-radius:0;background:transparent;color:var(--btq-on-deep);box-shadow:none}
/* "Photo side: Left" mirrors the hero for a photograph whose subject stands on the right: the scrim rises from the left and the
 * words take the left column, so they never fall across a face. */
${A} [data-role="hero"][data-variant="full"][data-flip] [data-part="media"]::after{background:linear-gradient(270deg,transparent 28%,color-mix(in srgb,var(--btq-deep) 62%,transparent) 62%,color-mix(in srgb,var(--btq-deep) 78%,transparent)),linear-gradient(0deg,color-mix(in srgb,var(--btq-deep) 45%,transparent),transparent 40%)}
${A} [data-role="hero"][data-variant="full"][data-flip] [data-part="copy"]{justify-self:start}
@media (max-width:720px){${A} [data-role="hero"][data-variant="full"] [data-part="media"]::after,${A} [data-role="hero"][data-variant="full"][data-flip] [data-part="media"]::after{background:linear-gradient(0deg,color-mix(in srgb,var(--btq-deep) 82%,transparent) 10%,color-mix(in srgb,var(--btq-deep) 35%,transparent) 70%,transparent)}${A} [data-role="hero"][data-variant="full"]{align-items:end}${A} [data-role="hero"][data-variant="full"] [data-part="copy"],${A} [data-role="hero"][data-variant="full"][data-flip] [data-part="copy"]{justify-self:stretch}}

/* The hero over a photograph wears the scrim the design measured (on-deep text holds 4.5:1 over the brightest foliage). */
${A} [data-role="hero"][data-variant="full"] [data-part="media"],${A} [data-role="hero"][data-variant="glow"] [data-part="media"]{box-shadow:none}
${A} [data-role="hero"][data-variant="glow"]{background-color:var(--btq-deep);background-image:var(--btq-grain-light),var(--btq-light-fall),var(--btq-vignette);color:var(--btq-on-deep)}

/* The lockup and the forest footer. */
/* THE NAVBAR (the design's NavBar): a full-width bar, never a floating pill. Linen with grain and a hairline; the wordmark (or logo) on the
 * left; the pages in small wide-tracked caps whose underline draws from the left (and stays on the current page); one Book pill on
 * the right. On a page that opens with the full hero it is the transparent variant, laid over the photograph: sand wordmark, sand
 * links, an on-image Book pill and a deep hairline. The pages sort into the mega menu (components/sites/boutique-chrome.tsx: Services and About open panels, Events and Memberships stay plain), so four items sit in the bar; under 1000px they fold behind the menu button, and the row can never run under the wreath or the Book pill. */
${A} .hs-header{position:sticky;top:0;padding:0;animation:none;opacity:1;transform:none;z-index:50}
${A} .hs-header[data-hidden]{opacity:1;transform:none;pointer-events:auto}
${A} .hs-pill{max-width:none;margin:0;min-height:88px;padding:12px max(var(--btq-gutter),calc((100% - var(--btq-container)) / 2));column-gap:var(--btq-space-8);border-radius:0;background-color:var(--btq-bg);background-image:var(--btq-grain);background-size:var(--btq-grain-size);-webkit-backdrop-filter:none;backdrop-filter:none;border-bottom:1px solid var(--btq-line);box-shadow:none;animation:none}
${A} .hs-header .hs-brand{padding-left:0}
${A} .hs-header .btq-mark{width:64px;height:64px}
${A} .hs-nav{-webkit-mask-image:none;mask-image:none;justify-self:center;min-width:0;max-width:100%;overflow:hidden}
${A} .hs-nav-track{gap:4px clamp(18px,2vw,30px);padding:0;font-family:var(--btq-font-sans);font-size:11.5px;font-weight:600;font-stretch:var(--btq-label-stretch);letter-spacing:.14em;text-transform:uppercase}
${A} .hs-nav a,${A} .hs-nav-mega{padding:8px 0;border-radius:0;color:var(--btq-ink);background:linear-gradient(currentColor,currentColor) 0 100%/0 1px no-repeat;transition:color var(--btq-dur-calm) var(--btq-ease-settle),background-size var(--btq-dur-calm) var(--btq-ease-settle)}
${A} .hs-nav a:hover,${A} .hs-nav-mega:hover{background-color:transparent;background-size:100% 1px;color:var(--btq-primary)}
${A} .hs-nav a[aria-current="page"]{background-size:100% 1px;color:var(--btq-primary)}
${A} .hs-header .hs-btn-dark{min-height:44px;padding-inline:26px;background:var(--btq-primary);color:var(--btq-on-primary);box-shadow:var(--btq-shadow-button)}
${A} .hs-menu-button{background:transparent;border:1px solid var(--btq-line-strong);color:var(--btq-ink)}
@media (min-width:1000px){${A} .hs-pill{grid-template-columns:auto minmax(0,1fr) auto;grid-template-areas:"logo nav cta"}${A} .hs-menu{display:none}}
@media (max-width:999px){${A} .hs-menu{display:block}${A} .hs-pill{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"logo cta";min-height:72px}${A} .hs-header .hs-nav{display:none}${A} .hs-header .btq-mark{width:52px;height:52px}}
/* THE MEGA PANEL: a linen sheet with grain and the lift shadow hanging under the bar; each door is the page in the display face
 * over its line, warming to clay-soft on hover; the Services panel carries an arched photograph that books a visit. */
${A} .hs-nav-mega{display:inline-flex;align-items:center;gap:6px;padding:8px 0;border:0;border-radius:0;background:linear-gradient(currentColor,currentColor) 0 100%/0 1px no-repeat;color:var(--btq-ink);font:inherit;letter-spacing:inherit;text-transform:inherit;cursor:pointer}
${A} .hs-nav-mega[aria-expanded="true"]{background-size:100% 1px;color:var(--btq-primary)}
${A} .hs-mega{padding-top:0}
${A} .hs-mega-panel{max-width:calc(var(--btq-container) + 2 * var(--btq-gutter));padding:var(--btq-space-4);border-radius:0 0 var(--btq-radius-lg) var(--btq-radius-lg);background-color:var(--btq-bg);background-image:var(--btq-grain);background-size:var(--btq-grain-size);-webkit-backdrop-filter:none;backdrop-filter:none;border:1px solid var(--btq-line);border-top:0;box-shadow:var(--btq-shadow-lift)}
${A} .hs-mega-links a{padding:var(--btq-space-4) var(--btq-space-5);border-radius:var(--btq-radius-md);color:var(--btq-ink);text-decoration:none;background:none}
${A} .hs-mega-links a:hover{background:var(--btq-clay-soft);color:var(--btq-ink)}
${A} .hs-mega-label{font-family:var(--btq-font-display);font-weight:400;font-size:22px;letter-spacing:-.005em;text-transform:none}
${A} .hs-mega-desc{font-family:var(--btq-font-sans);font-size:14px;letter-spacing:0;text-transform:none;color:var(--btq-ink-muted)}
${A} .hs-mega-feature{min-height:220px;border-radius:var(--btq-radius-pill) var(--btq-radius-pill) var(--btq-radius-md) var(--btq-radius-md);background:var(--btq-deep);color:var(--btq-on-deep);box-shadow:var(--btq-shadow-photo)}
${A} .hs-mega-feature-title{font-family:var(--btq-font-display);font-weight:400;font-size:26px;letter-spacing:0;text-transform:none}
${A} .hs-mega-feature-desc{font-family:var(--btq-font-sans);font-size:14px;letter-spacing:0;text-transform:none;color:var(--btq-on-deep-muted)}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .hs-nav-mega{color:var(--btq-on-deep)}
/* Transparent over the opening photograph. */
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header{position:fixed;left:0;right:0;top:0}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .hs-pill{background:linear-gradient(color-mix(in srgb,var(--btq-deep) 55%,transparent),transparent);border-bottom-color:var(--btq-line-deep)}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .hs-nav a{color:var(--btq-on-deep)}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .hs-nav a:hover,${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .hs-nav a[aria-current="page"]{color:var(--btq-on-deep)}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .hs-btn-dark{background:var(--btq-sand-50);color:var(--btq-sage-900)}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .hs-menu-button{border-color:var(--btq-on-deep-muted);color:var(--btq-on-deep)}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .btq-mark--linen{display:none}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .btq-mark--evening{display:block}
/* EVERY STATE OF THE BAR. It stays with the reader on every page (sticky, or fixed over an opening photograph). Clear over the
 * photograph only while the page sits at the top with no panel open; scrolled, or with a panel open, it is the linen bar, so the
 * bar and its panel read as one sheet. The colours ease between the two. */
${A} .hs-pill{transition:background-color var(--btq-dur-calm) var(--btq-ease-settle),border-color var(--btq-dur-calm) var(--btq-ease-settle),box-shadow var(--btq-dur-calm) var(--btq-ease-settle)}
${A} .hs-header[data-scrolled] .hs-pill{box-shadow:var(--btq-shadow-soft)}
${A} .hs-header[data-open] .hs-pill{border-bottom-color:transparent}
/* An uploaded logo (the operator's own file, usually a dark line mark) turns sand wherever the ground is deep: over the clear bar,
 * on the forest footer and at night. The theme's own marks swap files instead. */
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .btq-mark:not(.btq-mark--linen):not(.btq-mark--evening),${A} .btq-footer-ground .btq-mark:not(.btq-mark--linen):not(.btq-mark--evening),${A}[data-th="night"] .btq-mark:not(.btq-mark--linen):not(.btq-mark--evening){filter:brightness(0) invert(.97) sepia(.08)}
/* THE MARK OVER THE PHOTOGRAPH (owner 2026-12-14, "how can we make the logo more visible?"): an uploaded mark can be fine line work, so over
 * a busy photograph it is drawn larger, almost linen, with a soft deep halo that lifts its lines off the hair and leaves behind it,
 * and the bar's scrim deepens a little at the top. */
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .btq-mark{width:84px;height:84px}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .btq-mark:not(.btq-mark--linen):not(.btq-mark--evening){filter:brightness(0) invert(.97) sepia(.08) drop-shadow(0 1px 2px color-mix(in srgb,var(--btq-deep) 70%,transparent)) drop-shadow(0 4px 14px color-mix(in srgb,var(--btq-deep) 55%,transparent))}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .btq-mark--evening{filter:drop-shadow(0 1px 2px color-mix(in srgb,var(--btq-deep) 70%,transparent)) drop-shadow(0 4px 14px color-mix(in srgb,var(--btq-deep) 55%,transparent))}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .hs-pill{background:linear-gradient(color-mix(in srgb,var(--btq-deep) 72%,transparent),color-mix(in srgb,var(--btq-deep) 18%,transparent) 70%,transparent)}
/* THE PANEL, in every state: the doors sit at the top beside the photograph rather than floating in the middle; a door warms on
 * hover and on keyboard focus; the panel drops in with the bar's ease. */
${A} .hs-mega-panel{animation:btq-mega-in var(--btq-dur-calm) var(--btq-ease-settle) both}
${A} .hs-mega-links{align-content:start;padding:var(--btq-space-2)}
${A} .hs-mega-links a:focus-visible{outline:none;background:var(--btq-clay-soft);box-shadow:inset 0 0 0 1px var(--btq-primary)}
${A} .hs-mega-links a:hover .hs-mega-label,${A} .hs-mega-links a:focus-visible .hs-mega-label{color:var(--btq-primary)}
${A} .hs-mega-feature{min-height:200px}
@keyframes btq-mega-in{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){${A} .hs-mega-panel{animation:none}${A} .hs-pill{transition:none}}
/* THE PANEL AS A SHEET: it runs the full width of the bar it hangs from,
 * squared, with its content on the page's own column. A display line on the left names the group; the doors stack as ruled
 * rows (name, line, arrow) in the middle; the Services sheet closes on a photograph arched like the site's portraits. */
${A} .hs-mega,${A} .hs-header .hs-mega{left:0;right:0;padding:0!important}
${A} .hs-mega-panel,${A} .hs-header .hs-mega-panel{max-width:none!important;margin:0;border:0;border-bottom:1px solid var(--btq-line);border-radius:0;padding:var(--btq-space-8) max(var(--btq-gutter),calc((100% - var(--btq-container)) / 2)) var(--btq-space-12);display:grid;grid-template-columns:minmax(0,1fr);gap:var(--btq-space-12);align-items:stretch}
${A} .hs-mega-panel[data-feature]{grid-template-columns:minmax(0,1fr) minmax(0,320px)}
${A} .hs-mega-links{display:grid;grid-template-columns:minmax(0,260px) minmax(0,1fr);column-gap:var(--btq-space-12);align-content:start;padding:0}
${A} .hs-mega-lyric{grid-column:1;grid-row:1 / span 12;margin:0;padding-top:var(--btq-space-4);font-family:var(--btq-font-display);font-weight:400;font-size:28px;line-height:1.2;letter-spacing:-.01em;text-transform:none;color:var(--btq-ink);text-wrap:balance}
${A} .hs-mega-links a{grid-column:2;display:grid;grid-template-columns:minmax(0,200px) minmax(0,1fr) auto;align-items:baseline;column-gap:var(--btq-space-6);padding:var(--btq-space-4) var(--btq-space-3);border-radius:0;border-top:1px solid var(--btq-line);transition:background-color var(--btq-dur-quick) var(--btq-ease-settle)}
${A} .hs-mega-links a:last-child{border-bottom:1px solid var(--btq-line)}
${A} .hs-mega-links a::after{content:"\\2192";font-family:var(--btq-font-sans);font-size:16px;color:var(--btq-ink-muted);transition:transform var(--btq-dur-quick) var(--btq-ease-settle),color var(--btq-dur-quick) var(--btq-ease-settle)}
${A} .hs-mega-links a:hover::after,${A} .hs-mega-links a:focus-visible::after{transform:translateX(4px);color:var(--btq-primary)}
${A} .hs-mega-links a:hover,${A} .hs-mega-links a:focus-visible{border-radius:0}
${A} .hs-mega-label{font-size:21px}
${A} .hs-mega-feature{min-height:0;height:100%;min-height:240px;border-radius:160px 160px var(--btq-radius-md) var(--btq-radius-md)}
@media (max-width:1199px){${A} .hs-mega-links{grid-template-columns:minmax(0,1fr)}${A} .hs-mega-lyric{grid-row:auto;padding:0 0 var(--btq-space-4)}${A} .hs-mega-links a{grid-column:1;grid-template-columns:minmax(0,180px) minmax(0,1fr) auto}}
/* THE ADMIN LINKS: for the Space's own admins only, and never part of the design. They leave the page row for a small, quiet
 * strip in the bottom corner, faint until a pointer or keyboard reaches it. */
${A} .hs-nav-admin{position:fixed;left:var(--btq-space-3);bottom:var(--btq-space-3);z-index:60;gap:6px;padding:6px 12px;border:1px solid var(--btq-line);border-radius:var(--btq-radius-pill);background:color-mix(in srgb,var(--btq-bg) 88%,transparent);font-size:10px;letter-spacing:.1em;opacity:.35;transition:opacity var(--btq-dur-calm) var(--btq-ease-settle)}
${A} .hs-nav-admin:hover,${A} .hs-nav-admin:focus-within{opacity:1}
${A} .hs-nav-admin a,${A} .hs-header .hs-nav-admin a{padding:0;color:var(--btq-ink-muted)!important;background:none!important}
${A} .hs-header .hs-nav-admin a:hover{color:var(--btq-primary)!important}
${A} .hs-nav-admin-tag,${A} .hs-nav-admin-sep{padding:0;color:var(--btq-ink-muted)}
${A} .btq-logo{display:inline-flex;align-items:center;gap:var(--btq-space-3);color:inherit;text-decoration:none}
${A} .btq-mark{display:block;width:56px;height:56px;object-fit:contain}
${A} .btq-mark--evening{display:none}
${A}[data-th="night"] .btq-mark--linen,${A} .btq-footer-ground .btq-mark--linen{display:none}
${A}[data-th="night"] .btq-mark--evening,${A} .btq-footer-ground .btq-mark--evening{display:block}
${A} .btq-logo-name{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
/* THE WORDMARK: the Space's name in the wide light display face, ink on Linen, sand over the opening photograph and on the forest
 * footer (Evening re-points ink). */
${A} .btq-wordmark{display:block;font-family:var(--btq-font-display);font-variation-settings:var(--btq-display-axes);font-weight:var(--btq-display-weight);font-size:26px;line-height:1.1;letter-spacing:.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:min(42vw,360px);color:var(--btq-ink)}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .btq-wordmark{color:var(--btq-on-deep);text-shadow:0 1px 2px color-mix(in srgb,var(--btq-deep) 70%,transparent),0 4px 14px color-mix(in srgb,var(--btq-deep) 55%,transparent)}
${A} .btq-footer-ground .btq-wordmark{color:var(--btq-on-deep);font-size:34px;max-width:none;white-space:normal}
@media (max-width:999px){${A} .hs-header .btq-wordmark{font-size:21px;max-width:56vw}}
${A} .btq-footer-ground{position:relative;isolation:isolate;background-color:var(--btq-deep);background-image:var(--btq-grain-light),var(--btq-light-fall),var(--btq-vignette);color:var(--btq-on-deep);--color-text:var(--btq-on-deep);--color-text-muted:var(--btq-on-deep-muted);--color-text-subtle:var(--btq-on-deep-muted);--color-border:var(--btq-line-deep)}
${A} .btq-footer-ground a{color:var(--btq-on-deep)}
${A} .btq-footer-ground .btq-mark{width:96px;height:96px}
${A} [data-role="offerings"][data-variant="list"] [data-part="art"]{display:none}
${A} [data-role="offerings"][data-variant="list"] [data-part="item"]{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"text price" "text meta";column-gap:var(--btq-space-8);row-gap:var(--btq-space-1);align-items:start}
${A} [data-role="offerings"][data-variant="list"] [data-part="text"]{grid-area:text}
${A} [data-role="offerings"][data-variant="list"] [data-part="price"]{grid-area:price;justify-self:end;text-align:end;font-family:var(--btq-font-display);font-weight:400;font-size:22px;line-height:1.2;color:var(--btq-clay)}
${A} [data-role="offerings"][data-variant="list"] [data-part="meta"]{grid-area:meta;justify-self:end;margin:0;font-family:var(--btq-font-sans);font-size:11px;font-weight:600;font-stretch:var(--btq-label-stretch);letter-spacing:var(--btq-label-track);text-transform:uppercase;color:var(--color-text-muted)}
${A} [data-role="offerings"][data-variant="list"] [data-part="name"] a{color:inherit;text-decoration:none}
${A} [data-role="offerings"][data-variant="list"] [data-part="name"] a:hover{color:var(--color-primary)}
${A} [data-role="offerings"][data-variant="menu"] [data-part="jump"] a{border-color:var(--btq-line);border-radius:var(--btq-radius-pill);background:var(--btq-raised);box-shadow:var(--btq-shadow-edge);font-family:var(--btq-font-sans);font-size:11px;font-weight:600;font-stretch:var(--btq-label-stretch);letter-spacing:var(--btq-label-track);text-transform:uppercase}
${A} [data-role="offerings"][data-variant="menu"] [data-part="jump"] a:hover{background:var(--btq-sage-100);border-color:var(--color-primary);color:var(--color-primary)}
${A} [data-role="offerings"][data-variant="menu"] [data-part="group-title"]{font-family:var(--btq-font-display);font-weight:400;font-style:italic;font-size:clamp(24px,2.2vw,30px);color:var(--color-primary);border-block-end-color:var(--btq-line)}
${A} [data-role="offerings"][data-variant="menu"] [data-part="name"]{font-family:var(--btq-font-display);font-weight:400;font-size:20px;letter-spacing:-.005em}
${A} [data-role="offerings"][data-variant="menu"] [data-part="price"]{font-family:var(--btq-font-display);font-weight:400;font-size:22px;color:var(--btq-clay)}
${A} [data-role="offerings"][data-variant="menu"] [data-part="meta"]{font-family:var(--btq-font-sans);font-size:10.5px;font-stretch:var(--btq-label-stretch);letter-spacing:var(--btq-label-track);color:var(--color-text-muted)}
${A} [data-role="offerings"][data-variant="menu"] [data-part="item"]{border-block-end-color:var(--btq-line);transition:background .25s ease}
${A} [data-role="offerings"][data-variant="menu"] [data-part="item"]:hover{background:linear-gradient(90deg,transparent,var(--btq-clay-soft) 50%,transparent)}
${A} [data-role="offerings"][data-variant="menu"] [data-part="media"]{border-radius:var(--btq-radius-md);box-shadow:var(--btq-shadow-photo)}
${A} [data-role="offerings"][data-variant="menu"] [data-part="item"] > [data-part="cta"]{border-radius:var(--btq-radius-pill);font-family:var(--btq-font-sans);font-size:11px;font-weight:600;font-stretch:var(--btq-label-stretch);letter-spacing:var(--btq-label-track);text-transform:uppercase}
${A} .btq-footer-ground{padding-block:var(--btq-space-20) var(--btq-space-12)}
${A} .btq-footer-ground .hs-footer-top{max-width:calc(var(--btq-container) + 2 * var(--btq-gutter));margin:0 auto;padding:0 var(--btq-gutter);border:0;background:none;display:grid;grid-template-columns:minmax(0,1.3fr) repeat(auto-fit,minmax(150px,1fr));align-items:start;gap:var(--btq-space-12) var(--btq-space-16);box-sizing:border-box}
${A} .btq-footer-ground .hs-footer-brand{display:flex;flex-direction:column;gap:var(--btq-space-4);max-width:340px}
${A} .btq-footer-ground .hs-footer-brand p{margin:0;font-family:var(--btq-font-display);font-style:italic;font-weight:300;font-size:19px;line-height:1.5;color:var(--btq-on-deep)}
${A} .btq-footer-ground .hs-footer-col,${A} .btq-footer-ground .hs-footer-links{display:flex;flex-direction:column;align-items:flex-start;gap:var(--btq-space-3)}
${A} .btq-footer-ground .hs-footer-col-title{margin-bottom:var(--btq-space-2);font-family:var(--btq-font-sans);font-size:11px;font-weight:600;line-height:1.4;font-stretch:var(--btq-label-stretch);letter-spacing:var(--btq-label-track);text-transform:uppercase;color:var(--btq-on-deep-muted)}
${A} .btq-footer-ground .hs-footer-col a,${A} .btq-footer-ground .hs-footer-links a{font-family:var(--btq-font-sans);font-size:15px;line-height:1.5;color:var(--btq-on-deep);text-decoration:none;background:linear-gradient(currentColor,currentColor) 0 100%/0 1px no-repeat;transition:background-size var(--btq-dur-calm,.45s) var(--btq-ease-breath,ease)}
${A} .btq-footer-ground .hs-footer-col a:hover,${A} .btq-footer-ground .hs-footer-links a:hover{background-size:100% 1px}
${A} .btq-footer-ground .hs-footer{max-width:calc(var(--btq-container) + 2 * var(--btq-gutter));margin:var(--btq-space-16) auto 0;padding:var(--btq-space-6) var(--btq-gutter) 0;box-sizing:border-box;border-top:1px solid var(--btq-line-deep);background:none;display:flex;flex-wrap:wrap;justify-content:space-between;gap:var(--btq-space-3) var(--btq-space-8);font-family:var(--btq-font-sans);font-size:13px;color:var(--btq-on-deep-muted)}
${A} .btq-footer-ground .hs-footer a,${A} .btq-footer-ground .hs-footer-line,${A} .btq-footer-ground .hs-footer-note{color:var(--btq-on-deep-muted)}
${A} .btq-footer-ground .hs-footer-brand{max-width:380px}
${A} .btq-footer-ground .hs-footer-brand p.btq-footer-line{margin-top:var(--btq-space-2);font-weight:400;font-size:20px;line-height:1.45}
${A} .btq-footer-ground .btq-footer-address{display:flex;flex-direction:column;gap:2px;font-style:normal;font-family:var(--btq-font-sans);font-size:14px;line-height:1.6;color:var(--btq-on-deep-muted)}
${A} .btq-footer-ground .btq-footer-certs{display:flex;flex-wrap:wrap;gap:8px;margin:var(--btq-space-4) 0 0;padding:0;list-style:none}
${A} .btq-footer-ground .btq-footer-certs li{padding:6px 12px;border:1px solid var(--btq-line-deep);border-radius:var(--btq-radius-pill);font-family:var(--btq-font-sans);font-size:12px;line-height:1.3;color:var(--btq-on-deep-muted);white-space:nowrap}
@media (min-width:761px){${A} .btq-footer-ground .hs-footer-top[data-columns]{grid-template-columns:minmax(0,1.4fr) repeat(3,minmax(0,1fr))}}
@media (max-width:760px){${A} .btq-footer-ground .hs-footer-top{grid-template-columns:1fr 1fr}${A} .btq-footer-ground .hs-footer-brand{grid-column:1/-1}}

@media (prefers-reduced-motion:reduce){${A} [data-role] *{transition:none!important;animation:none!important}${A} [data-role] [data-part="item"]:hover [data-part="media"] img{transform:none}}
@media (prefers-reduced-transparency:reduce){${A},${A} [data-role],${A} [data-role] [data-card]{background-image:none}}
@media print{${A},${A} [data-role]{background-image:none}}
`

export const BOUTIQUE_CSS = `${BOUTIQUE_TOKENS_CSS}${BOUTIQUE_ACCENT_CSS}${BOUTIQUE_DIALS_CSS}${BLOCK_ALIASES}${ROLE_BLOCKS}${ELEMENTS}${BOUTIQUE_LAYER}
/* LIVE-3879: an event on the site wears the EventCard. The date stone is an arch on accent-soft, the month in the accent,
   the day in Playfair 300; the join box is a surface panel with a line edge that lifts on hover. */
${A} .hs-event-stone{border-radius:var(--btq-radius-pill) var(--btq-radius-pill) var(--btq-radius-sm) var(--btq-radius-sm);background:var(--btq-accent-soft)}
${A} .hs-event-stone-day{font-family:var(--btq-font-display);font-weight:300;color:var(--btq-ink)}
/* THE BOOK PAGE'S SERVICES (LIVE-3910): the shared booking picker draws each service as a kit card in the app's sans; on
   Boutique it wears the site's card, the display serif for the name, and the clay price every menu and package card uses. */
${A} [data-service-card]:not([data-service-row]):not([data-book-lead-card]){background-color:var(--btq-surface);background-image:var(--btq-grain);border-color:var(--btq-line);border-radius:var(--btq-radius-lg);box-shadow:var(--btq-shadow-edge);padding:1.35rem 1.5rem;gap:.35rem;transition:box-shadow var(--btq-dur-calm) var(--btq-ease-breath),border-color var(--btq-dur-calm) var(--btq-ease-breath)}
${A} [data-service-card]:not([data-service-row]):not([data-book-lead-card]):hover{box-shadow:var(--btq-shadow-lift);border-color:var(--btq-accent-soft);background-color:var(--btq-surface)}
${A} [data-service-name]{font-family:var(--btq-font-display);font-weight:400;font-variation-settings:var(--btq-title-axes);font-size:1.25rem;line-height:1.25;letter-spacing:0;color:var(--btq-ink)}
${A} [data-service-card] [data-service-price]{font-family:var(--btq-font-display);font-weight:400;font-variant-numeric:lining-nums proportional-nums;font-size:1.125rem;color:var(--btq-clay)}
${A} [data-service-length]{font-family:var(--btq-font-sans);font-size:.6875rem;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--btq-ink-muted)}
${A} [data-service-note]{color:var(--btq-ink-muted)}
${A} [data-site-book-head] .hs-eyebrow{margin-block-end:.75rem}
${A} [data-site-book-head] .hs-h2 em{font-style:italic;font-variation-settings:var(--btq-italic-axes);color:var(--btq-primary)}
${A} [data-service-row]{border-radius:var(--btq-radius-md);padding-block:1.25rem;transition:background-color var(--btq-dur-calm) var(--btq-ease-breath)}
${A} [data-service-row]:hover{background-color:var(--btq-surface)}
${A} [data-service-row] [data-service-name]{font-size:clamp(1.125rem,1rem + .5vw,1.375rem)}
${A} [data-service-row] [data-service-price]{font-size:clamp(1.125rem,1rem + .4vw,1.3125rem)}
${A} [data-service-leader]{border-color:var(--btq-line-strong);border-bottom-style:dotted;border-bottom-width:2px;opacity:.7}
${A} [data-service-go]{color:var(--btq-clay)}
${A} [data-service-group-head]{border-color:var(--btq-ink);padding-block-end:1rem;margin-block-end:.25rem}
${A} [data-service-group-name]{font-family:var(--btq-font-display);font-weight:400;font-variation-settings:var(--btq-title-axes);font-size:clamp(1.75rem,1.3rem + 1.6vw,2.5rem);line-height:1.1;letter-spacing:0;color:var(--btq-ink)}
${A} [data-service-group-num]{font-family:var(--btq-font-display);font-style:italic;font-variation-settings:var(--btq-italic-axes);font-size:1.125rem;font-weight:400;letter-spacing:0;color:var(--btq-clay)}
${A} [data-service-group-count]{font-family:var(--btq-font-sans);font-size:.6875rem;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--btq-ink-muted)}
${A} [data-service-groups-nav]{background:var(--btq-bg)}
${A} [data-service-groups-nav] a{font-family:var(--btq-font-sans);font-size:.8125rem;font-weight:500;letter-spacing:.02em;border-color:var(--btq-line);background:var(--btq-surface);color:var(--btq-ink);border-radius:var(--btq-radius-pill)}
${A} [data-service-groups-nav] a[aria-current]{background:var(--btq-primary);border-color:var(--btq-primary);color:var(--btq-on-primary)}
@media (min-width:64rem){${A} [data-service-groups-nav]{background:transparent}${A} [data-service-groups-nav] a,${A} [data-service-groups-nav] a[aria-current]{background:transparent;border-radius:0;border-color:var(--btq-line);color:var(--btq-ink-muted);font-size:.9375rem}${A} [data-service-groups-nav] a[aria-current]{border-color:var(--btq-primary);color:var(--btq-ink);font-weight:600}${A} [data-service-groups-nav] a span{font-family:var(--btq-font-display);font-style:italic;font-size:.875rem;color:var(--btq-clay)}}
${A} [data-book-lead-card]{position:relative;overflow:hidden;background-color:var(--btq-deep);background-image:var(--btq-grain-light);border-color:transparent;border-radius:var(--btq-radius-lg);box-shadow:var(--btq-shadow-deep);color:var(--btq-on-deep)}
${A} [data-book-lead-card] [data-book-lead-kicker]{font-family:var(--btq-font-sans);font-size:.6875rem;letter-spacing:.2em;color:var(--btq-clay-300)}
${A} [data-book-lead-card] [data-service-name]{font-size:clamp(1.75rem,1.3rem + 1.6vw,2.5rem);color:var(--btq-on-deep)}
${A} [data-book-lead-card] [data-service-length],${A} [data-book-lead-card] [data-service-note]{color:var(--btq-on-deep-muted)}
${A} [data-book-lead-go]{background:var(--btq-on-deep);color:var(--btq-deep);font-family:var(--btq-font-sans);font-size:.75rem;letter-spacing:.16em;text-transform:uppercase}
${A} [data-book-lead-card]:hover [data-book-lead-go]{background:var(--btq-sand-50)}
${A} [data-booking-picker] [data-booking-summary] h3,${A} [data-booking-summary] h3{font-family:var(--btq-font-display);font-weight:400;font-variation-settings:var(--btq-title-axes);font-size:clamp(1.5rem,1.2rem + 1vw,2rem);line-height:1.15;letter-spacing:0;color:var(--btq-ink)}
${A} [data-booking-summary] [data-service-price]{font-family:var(--btq-font-display);font-size:1.125rem;color:var(--btq-clay)}
${A} [data-booking-picker] h3{font-family:var(--btq-font-display);font-weight:400;font-size:1.375rem;letter-spacing:0;color:var(--btq-ink)}
${A} [data-booking-picker] button[data-open]{background:var(--btq-surface);box-shadow:inset 0 0 0 1px var(--btq-line);border-radius:var(--btq-radius-pill);font-family:var(--btq-font-sans);color:var(--btq-ink)}
${A} [data-booking-picker] button[data-open]:hover{box-shadow:inset 0 0 0 1px var(--btq-primary)}
${A} [data-booking-picker] button[data-open][aria-pressed="true"]{background:var(--btq-primary);box-shadow:var(--btq-shadow-button);color:var(--btq-on-primary)}
${A} [data-booking-slot]{border-color:var(--btq-line-strong);border-radius:var(--btq-radius-pill);font-family:var(--btq-font-sans);letter-spacing:.02em;color:var(--btq-ink)}
${A} [data-booking-slot]:hover{border-color:var(--btq-primary);background:var(--btq-primary);color:var(--btq-on-primary)}
${A} [data-book-step="times"] > button:first-child{font-family:var(--btq-font-sans);font-size:.75rem;letter-spacing:.16em;text-transform:uppercase;color:var(--btq-primary)}
${A} .hs-event-join{background:var(--btq-surface);border-color:var(--btq-line);border-radius:var(--btq-radius-lg);transition:box-shadow var(--btq-dur-calm) var(--btq-ease-breath)}
${A} .hs-event-join:hover{box-shadow:var(--btq-shadow-lift)}
/* A PRODUCT'S PAGE (LIVE-3882): the design system's ProductCard at page size. A paper card with a hairline edge; with no photo
   a soft sage field holds the product's initials in the display face; the price is large and light; a saving sits in a pill. */
${A} .hs-product-card{background-color:var(--btq-surface);background-image:var(--btq-grain);border-color:var(--btq-line);border-radius:var(--btq-radius-lg);box-shadow:var(--btq-shadow-edge)}
${A} .hs-product-mark{background:var(--btq-accent-soft)}
${A} .hs-product-mark span{font-family:var(--btq-font-display);font-weight:300;color:var(--btq-accent-text)}
${A} .hs-product-price span:first-child{font-family:var(--btq-font-display);font-weight:300;color:var(--btq-ink)}
${A} .hs-product-saving{border-radius:var(--btq-radius-pill);background:var(--btq-accent-soft);color:var(--btq-accent-text)}
${A} .hs-product-includes{border-color:var(--btq-line)}
/* The Shop role's ProductCard and the Booking role's package card (LIVE-3882): the monogram sits on the same sage field, and a
   leading package wears the accent hairline. */
${A} [data-role="shop"] [data-part="media"][data-monogram]{background:var(--btq-accent-soft)}
${A} [data-role="shop"] [data-part="mark"]{font-weight:300}
${A} [data-role="booking"] [data-part="item"][data-kind="package"]{border-radius:var(--btq-radius-lg)}
${A} [data-role="booking"] [data-part="item"][data-kind="package"] [data-part="price"]{font-weight:300}
${A} [data-role="booking"] [data-part="item"][data-kind="package"] [data-part="go"]{border-radius:var(--btq-radius-pill)}
/* LIVE-3883: the journal wears the LibraryCard. The category sits in sage caps, the title is balanced in the display
   face, the excerpt reads in muted ink and the read time closes the card; the reading page keeps the same voice. */
${A} [data-role="library"] [data-part="kind"]{font-family:var(--btq-font-sans);font-size:var(--btq-type-label);font-weight:600;font-stretch:var(--btq-label-stretch);letter-spacing:var(--btq-label-track);text-transform:uppercase;color:var(--btq-accent-text)}
${A} [data-role="library"] [data-part="name"]{text-wrap:balance}
${A} [data-role="library"] [data-part="body"]{font-family:var(--btq-font-sans);line-height:var(--btq-lead-body);color:var(--btq-ink-muted)}
${A} [data-role="library"] [data-part="meta"]{color:var(--btq-ink-subtle)}
${A} .hs-journal-title{text-wrap:balance}
${A} .hs-journal-meta{font-family:var(--btq-font-sans);font-size:var(--btq-type-label);font-weight:600;font-stretch:var(--btq-label-stretch);letter-spacing:.12em;text-transform:uppercase;color:var(--btq-ink-subtle)}
${A} .hs-journal-media{border-radius:var(--btq-radius-lg);box-shadow:var(--btq-shadow-photo)}
${A} .hs-journal-body{font-size:var(--btq-type-body-lg);line-height:var(--btq-lead-body);color:var(--btq-ink)}
${A} .hs-journal-door{background:var(--btq-surface);border-color:var(--btq-line);border-radius:var(--btq-radius-lg);transition:box-shadow var(--btq-dur-calm) var(--btq-ease-breath)}
${A} .hs-journal-door:hover{box-shadow:var(--btq-shadow-lift)}
`
