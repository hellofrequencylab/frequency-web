import { SERVICES_CSS } from '@/components/sites/services-css'
import { SHEAR_ACCENT_CSS, SHEAR_DIALS_CSS, SHEAR_TOKENS_CSS } from '@/lib/theme/shear'

const A = '[data-house-theme="shear"]'

// THE SHEAR SKIN (private to the Space `shearkarma`, owner 2026-12-14). The token sheet (lib/theme/shear.ts, the "Shear Karma" Claude
// Design system's tokens.json line for line) plus Frequency's native role blocks restyled through the theme: the Services role sheet
// re-pointed at Shear's tokens (the Travel and Celestial Table way), so every block keeps its editor behaviour and wears linen, sage,
// clay and the forest band. Then the element rules (the design's type, buttons and fields) and the Shear layer last: the film grain on
// every ground, the arch on portraits and story photographs, the forest band over the leaf texture with light falling from the top, the
// wide hairline display face with its narrower italic exhale, the expanded caps, and the layered green-black shadows. Every value is a
// --shk-* token; nothing here spells a colour, a face or a size.

const BLOCK_ALIASES = `${A},${A} [data-th]{
--shk-role-ink-950:var(--shk-deep);--shk-role-ink-900:var(--shk-bg);--shk-role-ink-850:var(--shk-surface);--shk-role-ink-800:var(--shk-raised);--shk-role-ink-700:var(--shk-sunken);
--shk-role-chrome-50:var(--shk-ink);--shk-role-chrome-200:var(--shk-ink-muted);
--shk-role-flare-300:var(--shk-sage-300);--shk-role-flare-400:var(--shk-sage-500);--shk-role-flare-500:var(--shk-accent);--shk-role-flare-600:var(--shk-accent-hover);--shk-role-flare-700:var(--shk-accent-deep);
--shk-role-accent:var(--shk-accent);--shk-role-accent-hover:var(--shk-accent-hover);--shk-role-accent-text:var(--shk-on-accent);--shk-role-accent-tint:var(--shk-accent-soft);
--shk-role-surface-page:var(--shk-bg);--shk-role-surface-sunken:var(--shk-sunken);--shk-role-surface-card:var(--shk-surface);--shk-role-surface-raised:var(--shk-raised);
--shk-role-text-primary:var(--shk-ink);--shk-role-text-secondary:var(--shk-ink-muted);--shk-role-text-muted:var(--shk-ink-subtle);--shk-role-text-accent:var(--shk-accent-text);
--shk-role-border-default:var(--shk-line);--shk-role-border-hairline:1px;--shk-role-border-strong:var(--shk-line-strong);--shk-role-border-subtle:var(--shk-line);
--shk-role-focus-ring:var(--shk-focus);
--shk-role-swell-300:var(--shk-clay-soft);--shk-role-swell-500:var(--shk-clay);--shk-role-halo-300:var(--shk-sage-200);--shk-role-halo-500:var(--shk-accent);
--shk-role-action-primary:var(--shk-accent);--shk-role-action-primary-text:var(--shk-on-accent);
--shk-role-success-500:var(--shk-success);--shk-role-warning-500:var(--shk-warning);--shk-role-danger-500:var(--shk-danger);
--shk-role-font-body:var(--shk-font-sans);--shk-role-font-display:var(--shk-font-display);--shk-role-font-mono:var(--shk-font-sans);--shk-role-font-accent:var(--shk-font-display);
--shk-role-fs-body-l:var(--shk-type-body-lg);--shk-role-fw-regular:400;--shk-role-fw-medium:500;--shk-role-fw-bold:600;--shk-role-fw-heavy:600;
--shk-role-lh-body:var(--shk-lead-body);--shk-role-lh-display:var(--shk-lead-display);--shk-role-ls-display:-.01em;--shk-role-ls-button:var(--shk-button-track);--shk-role-ls-mono:var(--shk-label-track);--shk-role-stretch-display:112.5%;
--shk-role-dur-fast:var(--shk-dur-quick);--shk-role-dur-base:var(--shk-dur-calm);--shk-role-ease-out:var(--shk-ease-breath);
--shk-role-container-max:var(--shk-container);--shk-role-gutter:var(--shk-gutter);--shk-role-radius-sm:var(--shk-radius-sm);--shk-role-radius-md:var(--shk-radius-md);--shk-role-radius-lg:var(--shk-radius-lg);--shk-role-radius-xl:var(--shk-radius-lg);--shk-role-radius-pill:var(--shk-radius-pill);
--shk-role-sheen:none;--shk-role-depth-sm:var(--shk-shadow-soft);--shk-role-depth-md:var(--shk-shadow-soft);--shk-role-depth-lg:var(--shk-shadow-lift);--shk-role-shadow-glow:none;
--shk-role-glow-sunset:none;--shk-role-glow-sky:none;--shk-role-spread-tr:none;--shk-role-spread-tl:none;--shk-role-spread-br:none;
--shk-role-overlay-bottom:linear-gradient(180deg,transparent 30%,var(--shk-scrim) 92%);--shk-role-overlay-scrim:linear-gradient(90deg,transparent 30%,var(--shk-scrim) 72%);--shk-role-grad-lit:var(--shk-accent);
--shk-role-min:270px;--shk-role-wm-len:0;
}`

const ROLE_BLOCKS = SERVICES_CSS.replaceAll('[data-house-theme="services"]', A)
  .replace(/--sv-shadow-(sm|md|lg)\b/g, '--shk-role-depth-$1')
  .replace(/--sv-/g, '--shk-role-')
  .replaceAll('sv-shimmer', 'shk-role-shimmer')
  .replaceAll('sv-drift', 'shk-role-drift')
  .replaceAll('sv-marquee', 'shk-role-marquee')

/** The design's element rules for native blocks: the semantic names every house component reads, Playfair wide and light with a
 *  narrower italic exhale, expanded Mona Sans caps, sage pills with a glint, warm fields set a breath into the page. */
const ELEMENTS = `
${A}{
 --color-canvas:var(--shk-bg);--color-surface:var(--shk-surface);--color-surface-post:var(--shk-surface);--color-surface-elevated:var(--shk-raised);--color-surface-hover:var(--shk-sunken);
 --color-border:var(--shk-line);--color-border-strong:var(--shk-line-strong);--color-text:var(--shk-ink);--color-text-muted:var(--shk-ink-muted);--color-text-subtle:var(--shk-ink-subtle);
 --color-primary:var(--shk-accent);--color-primary-hover:var(--shk-accent-hover);--color-primary-strong:var(--shk-accent-text);--color-primary-bg:var(--shk-accent-bg);--color-text-on-primary:var(--shk-on-accent);
 --color-focus-ring:var(--shk-focus);--color-success:var(--shk-success);--color-warning:var(--shk-warning);--color-danger:var(--shk-danger);--color-info:var(--shk-accent);--color-ink:var(--shk-deep);--color-on-ink:var(--shk-on-deep);
 --radius-control:var(--shk-radius-pill);--radius-card:var(--shk-radius-lg);--radius-cover:var(--shk-radius-lg);--radius-media:var(--shk-radius-lg);
 --font-display:var(--shk-font-display);--font-body:var(--shk-font-sans);--font-label:var(--shk-font-sans);
 --shadow-float:var(--shk-shadow-lift);--design-display-tracking:-.01em;--design-display-leading:var(--shk-lead-display);
 --space-section:var(--shk-section);--space-gutter:var(--shk-gutter);--ease-out:var(--shk-ease-breath);
 position:relative;isolation:isolate;background-color:var(--shk-bg);background-image:var(--shk-grain);background-size:var(--shk-grain-size);color:var(--shk-ink);font-family:var(--shk-font-sans);font-optical-sizing:auto;text-wrap:pretty;-webkit-font-smoothing:antialiased;
}
${A} .sv-display,${A} .hs-h1,${A} .hs-h2{font-family:var(--shk-font-display);font-weight:var(--shk-display-weight);font-variation-settings:var(--shk-display-axes);letter-spacing:-.01em;line-height:var(--shk-lead-display);text-wrap:balance;color:var(--shk-ink)}
${A} .sv-display em,${A} .hs-h1 em,${A} .hs-h2 em,${A} .sv-hero-copy .sv-display em{font-style:italic;font-weight:300;font-variation-settings:var(--shk-italic-axes);color:var(--shk-accent-text);background:none;-webkit-background-clip:border-box;background-clip:border-box;animation:none;padding-right:0}
${A} .sv-hero .sv-display,${A} .hs-h1{font-size:var(--shk-type-display)}
${A} .sv-sec .sv-display,${A} .hs-h2{font-size:var(--shk-type-h1)}
${A} .sv-lede,${A} .hs-lede{font-size:var(--shk-type-body-lg);line-height:var(--shk-lead-body);color:var(--shk-ink-muted);max-width:var(--shk-measure)}
${A} .sv-eyebrow,${A} .sv-mono,${A} .hs-eyebrow,${A} .hs-label,${A} .hs-badge{font-family:var(--shk-font-sans);font-size:var(--shk-type-label);font-weight:600;line-height:1.4;font-stretch:var(--shk-label-stretch);letter-spacing:var(--shk-label-track);text-transform:uppercase;color:var(--shk-accent-text)}
${A} .sv-card,${A} .sv-panel,${A} .sv-tile,${A} .sv-qf-card{border:0;border-radius:var(--shk-radius-lg);background-color:var(--shk-surface);background-image:var(--shk-grain);background-size:var(--shk-grain-size);box-shadow:var(--shk-shadow-edge),var(--shk-shadow-soft)}
${A} .sv-btn,${A} .hs-btn,${A} .hs-btn-primary,${A} .hs-btn-dark{border:1px solid transparent;border-radius:var(--shk-radius-pill);background:var(--shk-accent);color:var(--shk-on-accent);min-height:48px;padding-inline:var(--shk-space-8);font-family:var(--shk-font-sans);font-size:var(--shk-type-label);font-weight:600;font-stretch:var(--shk-button-stretch);letter-spacing:var(--shk-button-track);text-transform:uppercase;box-shadow:var(--shk-shadow-button);transition:background var(--shk-dur-calm) var(--shk-ease-breath),box-shadow var(--shk-dur-calm) var(--shk-ease-breath),transform var(--shk-dur-quick) var(--shk-ease-breath)}
${A} .sv-btn:hover,${A} .hs-btn:hover{background:var(--shk-accent-hover);box-shadow:var(--shk-shadow-button),var(--shk-shadow-soft)}
${A} .sv-btn:active,${A} .hs-btn:active{transform:translateY(1px)}
${A} input,${A} textarea,${A} select{background:var(--shk-surface);border:1px solid var(--shk-line-strong);border-radius:var(--shk-radius-sm);color:var(--shk-ink);font-family:var(--shk-font-sans);box-shadow:var(--shk-shadow-press)}
${A} input:focus,${A} textarea:focus,${A} select:focus{border-color:var(--shk-focus);outline:none;box-shadow:var(--shk-shadow-press),0 0 0 3px var(--shk-accent-soft)}
${A} ::placeholder{color:var(--shk-ink-subtle);opacity:1}
${A} ::selection{background:var(--shk-accent-soft);color:var(--shk-ink)}
`

/** The Shear layer, read by the native role blocks through their data-role / data-part hooks (components/sites/role-blocks-css.ts). */
const SHEAR_LAYER = `
${A} [data-role]{background-image:var(--shk-grain);background-size:var(--shk-grain-size)}
${A} [data-role] [data-part="eyebrow"]{font-family:var(--shk-font-sans);font-size:var(--shk-type-label);font-weight:600;font-stretch:var(--shk-label-stretch);letter-spacing:var(--shk-label-track);color:var(--shk-accent-text)}
${A} [data-role] [data-part="title"]{font-family:var(--shk-font-display);font-weight:var(--shk-display-weight);font-variation-settings:var(--shk-display-axes);letter-spacing:-.01em;line-height:1.06;text-transform:none}
${A} [data-role] [data-part="title"] em{font-family:var(--shk-font-display);font-weight:300;font-variation-settings:var(--shk-italic-axes);color:var(--shk-accent-text)}
${A} [data-role] [data-part="name"]{font-family:var(--shk-font-display);font-weight:400;font-variation-settings:var(--shk-title-axes);letter-spacing:0;text-transform:none}
${A} [data-role] [data-part="price"],${A} [data-role] [data-part="date"]{font-family:var(--shk-font-display);font-weight:400;font-variation-settings:var(--shk-title-axes);font-variant-numeric:lining-nums proportional-nums;color:var(--shk-clay)}
${A} [data-role] [data-part="index"]{font-family:var(--shk-font-display);font-weight:300;font-variation-settings:var(--shk-italic-axes);color:var(--shk-accent-text)}
${A} [data-role] [data-part="lead"]{font-size:var(--shk-type-body-lg);line-height:var(--shk-lead-body);color:var(--shk-ink-muted)}
${A} [data-role] [data-part="meta"],${A} [data-role] [data-part="badge"],${A} [data-role] [data-part="chip"],${A} [data-role] [data-part="label"]{font-family:var(--shk-font-sans);font-stretch:var(--shk-label-stretch);letter-spacing:.12em;text-transform:uppercase;font-size:var(--shk-type-label);font-weight:600}
${A} [data-role] [data-part="cta"]{border-radius:var(--shk-radius-pill);min-height:48px;padding-inline:var(--shk-space-8);font-family:var(--shk-font-sans);font-size:var(--shk-type-label);font-weight:600;font-stretch:var(--shk-button-stretch);letter-spacing:var(--shk-button-track);text-transform:uppercase;box-shadow:var(--shk-shadow-button);transition:background var(--shk-dur-calm) var(--shk-ease-breath),box-shadow var(--shk-dur-calm) var(--shk-ease-breath),transform var(--shk-dur-quick) var(--shk-ease-breath)}
${A} [data-role] [data-part="cta"][data-kind="secondary"]{box-shadow:none}
${A} [data-role] [data-part="cta"]:hover{box-shadow:var(--shk-shadow-button),var(--shk-shadow-soft)}
${A} [data-role] [data-part="cta"]:active{transform:translateY(1px)}
${A} [data-role] [data-part="input"]{border-radius:var(--shk-radius-sm);background:var(--shk-surface);box-shadow:var(--shk-shadow-press)}
${A} [data-role] [data-card]{border-color:transparent;background-color:var(--shk-surface);background-image:var(--shk-grain);background-size:var(--shk-grain-size);box-shadow:var(--shk-shadow-edge),var(--shk-shadow-soft);transition:box-shadow var(--shk-dur-calm) var(--shk-ease-breath),transform var(--shk-dur-calm) var(--shk-ease-settle)}
${A} [data-role] [data-card]:hover{box-shadow:var(--shk-shadow-edge),var(--shk-shadow-lift)}
${A} [data-role] [data-part="media"]{box-shadow:var(--shk-shadow-photo)}
${A} [data-role] [data-part="media"] img{transition:transform var(--shk-dur-breath) var(--shk-ease-settle)}
${A} [data-role] [data-part="item"]:hover [data-part="media"] img{transform:scale(1.04)}

/* THE ARCH: portraits and story photographs stand in an arched doorway (radius-pill on the top corners only), 4:5. */
${A} [data-role="story"] [data-part="media"],${A} [data-role="people"] [data-part="media"],${A} [data-role="people"] [data-part="portrait"],${A} [data-role="offerings"][data-variant="cards"] [data-part="media"],${A} [data-role="firstvisit"] [data-part="media"],${A} [data-role="proof"] [data-part="portrait"]{--rb-ratio:4/5;clip-path:var(--shk-arch);border-radius:0}

/* THE FOREST BAND: the night garden, at least once a page. Leaf-blade texture under a forest veil, light falling from the top, darker
   edges and film grain; text in sand. */
${A} [data-role][data-tone="band"]{--c-band:var(--shk-deep);--c-on-band:var(--shk-on-deep);background-color:var(--shk-deep);background-image:var(--shk-grain-light),var(--shk-light-fall),var(--shk-vignette),linear-gradient(var(--shk-veil),var(--shk-veil)),var(--shk-leaf);background-size:var(--shk-grain-size),auto,auto,auto,cover;background-position:0 0,center,center,center,center;color:var(--shk-on-deep)}
${A} [data-role][data-tone="band"] [data-part="eyebrow"]{color:var(--shk-on-deep-muted);opacity:1}
${A} [data-role][data-tone="band"] [data-part="title"] em{color:var(--shk-on-deep-muted)}
${A} [data-role][data-tone="band"] [data-part="lead"],${A} [data-role][data-tone="band"] [data-part="body"]{color:var(--shk-on-deep-muted);opacity:1}
${A} [data-role][data-tone="band"] [data-card]{background-color:var(--shk-deep-raised);background-image:var(--shk-grain-light);box-shadow:inset 0 0 0 1px var(--shk-line-deep)}
${A} [data-role][data-tone="band"] [data-part="cta"]{background:var(--shk-sand-50);border-color:var(--shk-sand-50);color:var(--shk-sage-900)}
${A} [data-role][data-tone="band"] [data-part="cta"][data-kind="secondary"]{background:transparent;border-color:var(--shk-on-deep-muted);color:var(--shk-on-deep)}
${A} [data-role][data-tone="band"] [data-part="price"],${A} [data-role][data-tone="band"] [data-part="date"]{color:var(--shk-clay-300)}
${A} [data-role][data-tone="band"] [data-part="cta"]:focus-visible,${A} [data-role][data-tone="band"] a:focus-visible{outline-color:var(--shk-on-deep)}

/* THE PAGE. Every section runs edge to edge, as the design's do: the house page column and its gaps step aside, and each role block
 * keeps its words in its own container with the gutter. Plain sections alternate linen and sunken sage so the page reads in bands,
 * never as cards floating on a ground. */
${A}[data-house-site]{background-color:var(--shk-bg)}
${A}[data-house-site] .mw-page{padding-bottom:0}
${A} .mw-wrap.mw-other{max-width:none;padding:0}
${A} .mw-other>div{padding-block:0;margin:0}
${A} .mw-other>div>*{margin-block:0}
${A} [id]{scroll-margin-top:112px}
${A} [data-role][data-tone="surface"]{--c-surface:var(--shk-sunken);--c-canvas:var(--shk-sunken);background-color:var(--shk-sunken)}
${A} [data-role][data-tone="surface"] [data-card]{background-color:var(--shk-raised)}
/* PHONE. The menu button holds the pages, so the link row under the bar steps aside; the visit card's facts stack (label over
   value); gift cards sit two to a row. */
@media (max-width:760px){${A} .hs-header .hs-nav{display:none}${A} [data-role="locations"] [data-part="item"]{grid-template-columns:1fr;gap:2px}${A} [data-role="shop"] [data-part="list"]{grid-template-columns:repeat(2,minmax(0,1fr))}}
/* Two forest bands in a row keep a seam: a hairline of light between them. */
${A} .site-doc-section:has([data-tone="band"])+.site-doc-section [data-role][data-tone="band"]{box-shadow:inset 0 1px 0 var(--shk-line-deep)}
${A} .site-doc-section:has([data-role]:not([data-tone="band"]):not([data-tone="surface"]):not([data-variant="full"]))+.site-doc-section [data-role]:not([data-tone="band"]):not([data-tone="surface"]):not([data-space-top]:not([data-space-top=""])):not([data-variant="center"]:not(:has([data-part="title"]))){padding-block-start:calc(var(--sp-section) * .45)}
/* A note (the cancellation policy, pricing, energy work) is a quiet paper card in its band, never a strip of its own. */
${A} [data-role="story"][data-variant="center"]:not(:has([data-part="title"])){padding-block:0 var(--sp-section)}
${A} [data-role="story"][data-variant="center"]:not(:has([data-part="title"])) [data-part="inner"]{max-width:46rem}
${A} [data-role="story"][data-variant="center"]:not(:has([data-part="title"])) [data-part="note"]{margin:0 auto;max-width:none;padding:var(--shk-space-6) var(--shk-space-8);border:1px solid var(--shk-line);border-radius:var(--shk-radius-md);background-color:var(--shk-raised);background-image:var(--shk-grain);box-shadow:var(--shk-shadow-edge);text-align:center;font-size:15px;color:var(--color-text-muted)}
${A} [data-role="story"][data-variant="center"]:not(:has([data-part="title"])) [data-part="note"] b{display:block;margin-bottom:var(--shk-space-2);font-family:var(--shk-font-sans);font-size:11px;font-weight:600;font-stretch:var(--shk-label-stretch);letter-spacing:var(--shk-label-track);text-transform:uppercase;color:var(--color-primary)}
${A} [data-role="story"][data-variant="center"]:not(:has([data-part="title"])) [data-part="note"]::before,${A} [data-role="story"][data-variant="center"]:not(:has([data-part="title"])) [data-part="note"]::after{display:none}
/* An empty calendar says what is coming in a dashed paper card, centred, never a loose line. */
${A} [data-role="gatherings"] [data-part="empty"]{margin:0;padding:var(--shk-space-8);border:1px dashed var(--shk-line-strong);border-radius:var(--shk-radius-md);background:color-mix(in srgb,var(--shk-raised) 70%,transparent);text-align:center;font-family:var(--shk-font-display);font-style:italic;font-size:20px;line-height:1.45;color:var(--color-text-muted)}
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
${A} [data-role="hero"][data-variant="full"] [data-part="media"]::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent 28%,color-mix(in srgb,var(--shk-deep) 62%,transparent) 62%,color-mix(in srgb,var(--shk-deep) 78%,transparent)),linear-gradient(0deg,color-mix(in srgb,var(--shk-deep) 45%,transparent),transparent 40%);pointer-events:none}
${A} [data-role="hero"][data-variant="full"] [data-part="copy"]{justify-self:end;width:min(100%,34rem);color:var(--shk-on-deep)}
${A} [data-role="hero"][data-variant="full"] [data-part="eyebrow"]{display:inline-flex;align-items:center;gap:14px;color:var(--shk-on-deep)}
${A} [data-role="hero"][data-variant="full"] [data-part="eyebrow"]::before{content:"";width:28px;height:1px;background:currentColor;opacity:.7}
${A} [data-role="hero"][data-variant="full"] [data-part="title"]{color:var(--shk-on-deep)}
${A} [data-role="hero"][data-variant="full"] [data-part="title"] em{color:var(--shk-on-deep)}
${A} [data-role="hero"][data-variant="full"] [data-part="lead"]{color:var(--shk-on-deep);opacity:.9}
${A} [data-role="hero"][data-variant="full"] [data-part="cta"]{background:var(--shk-sand-50);border-color:var(--shk-sand-50);color:var(--shk-sage-900)}
${A} [data-role="hero"][data-variant="full"] [data-part="cta"][data-kind="secondary"]{min-height:auto;padding:4px 0;border:0;border-bottom:1px solid currentColor;border-radius:0;background:transparent;color:var(--shk-on-deep);box-shadow:none}
/* "Photo side: Left" mirrors the hero for a photograph whose subject stands on the right: the scrim rises from the left and the
 * words take the left column, so they never fall across a face. */
${A} [data-role="hero"][data-variant="full"][data-flip] [data-part="media"]::after{background:linear-gradient(270deg,transparent 28%,color-mix(in srgb,var(--shk-deep) 62%,transparent) 62%,color-mix(in srgb,var(--shk-deep) 78%,transparent)),linear-gradient(0deg,color-mix(in srgb,var(--shk-deep) 45%,transparent),transparent 40%)}
${A} [data-role="hero"][data-variant="full"][data-flip] [data-part="copy"]{justify-self:start}
@media (max-width:720px){${A} [data-role="hero"][data-variant="full"] [data-part="media"]::after,${A} [data-role="hero"][data-variant="full"][data-flip] [data-part="media"]::after{background:linear-gradient(0deg,color-mix(in srgb,var(--shk-deep) 82%,transparent) 10%,color-mix(in srgb,var(--shk-deep) 35%,transparent) 70%,transparent)}${A} [data-role="hero"][data-variant="full"]{align-items:end}${A} [data-role="hero"][data-variant="full"] [data-part="copy"],${A} [data-role="hero"][data-variant="full"][data-flip] [data-part="copy"]{justify-self:stretch}}

/* The hero over a photograph wears the scrim the design measured (on-deep text holds 4.5:1 over the brightest foliage). */
${A} [data-role="hero"][data-variant="full"] [data-part="media"],${A} [data-role="hero"][data-variant="glow"] [data-part="media"]{box-shadow:none}
${A} [data-role="hero"][data-variant="glow"]{background-color:var(--shk-deep);background-image:var(--shk-grain-light),var(--shk-light-fall),var(--shk-vignette);color:var(--shk-on-deep)}

/* The lockup and the forest footer. */
/* THE NAVBAR (the design's NavBar): a full-width bar, never a floating pill. Linen with grain and a hairline; the 64px wreath on the
 * left; the pages in small wide-tracked caps whose underline draws from the left (and stays on the current page); one Book pill on
 * the right. On a page that opens with the full hero it is the transparent variant, laid over the photograph: sand wreath, sand
 * links, an on-image Book pill and a deep hairline. The pages sort into the mega menu (components/sites/shear-chrome.tsx: Services and About open panels, Gatherings and Memberships stay plain), so four items sit in the bar; under 1000px they fold behind the menu button, and the row can never run under the wreath or the Book pill. */
${A} .hs-header{position:sticky;top:0;padding:0;animation:none;opacity:1;transform:none;z-index:50}
${A} .hs-header[data-hidden]{opacity:1;transform:none;pointer-events:auto}
${A} .hs-pill{max-width:none;margin:0;min-height:88px;padding:12px max(var(--shk-gutter),calc((100% - var(--shk-container)) / 2));column-gap:var(--shk-space-8);border-radius:0;background-color:var(--shk-bg);background-image:var(--shk-grain);background-size:var(--shk-grain-size);-webkit-backdrop-filter:none;backdrop-filter:none;border-bottom:1px solid var(--shk-line);box-shadow:none;animation:none}
${A} .hs-header .hs-brand{padding-left:0}
${A} .hs-header .shk-mark{width:64px;height:64px}
${A} .hs-nav{-webkit-mask-image:none;mask-image:none;justify-self:center;min-width:0;max-width:100%;overflow:hidden}
${A} .hs-nav-track{gap:4px clamp(18px,2vw,30px);padding:0;font-family:var(--shk-font-sans);font-size:11.5px;font-weight:600;font-stretch:var(--shk-label-stretch);letter-spacing:.14em;text-transform:uppercase}
${A} .hs-nav a,${A} .hs-nav-mega{padding:8px 0;border-radius:0;color:var(--shk-ink);background:linear-gradient(currentColor,currentColor) 0 100%/0 1px no-repeat;transition:color var(--shk-dur-calm) var(--shk-ease-settle),background-size var(--shk-dur-calm) var(--shk-ease-settle)}
${A} .hs-nav a:hover,${A} .hs-nav-mega:hover{background-color:transparent;background-size:100% 1px;color:var(--shk-primary)}
${A} .hs-nav a[aria-current="page"]{background-size:100% 1px;color:var(--shk-primary)}
${A} .hs-header .hs-btn-dark{min-height:44px;padding-inline:26px;background:var(--shk-primary);color:var(--shk-on-primary);box-shadow:var(--shk-shadow-button)}
${A} .hs-menu-button{background:transparent;border:1px solid var(--shk-line-strong);color:var(--shk-ink)}
@media (min-width:1000px){${A} .hs-pill{grid-template-columns:auto minmax(0,1fr) auto;grid-template-areas:"logo nav cta"}${A} .hs-menu{display:none}}
@media (max-width:999px){${A} .hs-menu{display:block}${A} .hs-pill{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"logo cta";min-height:72px}${A} .hs-header .hs-nav{display:none}${A} .hs-header .shk-mark{width:52px;height:52px}}
/* THE MEGA PANEL: a linen sheet with grain and the lift shadow hanging under the bar; each door is the page in the display face
 * over its line, warming to clay-soft on hover; the Services panel carries an arched photograph that books a visit. */
${A} .hs-nav-mega{display:inline-flex;align-items:center;gap:6px;padding:8px 0;border:0;border-radius:0;background:linear-gradient(currentColor,currentColor) 0 100%/0 1px no-repeat;color:var(--shk-ink);font:inherit;letter-spacing:inherit;text-transform:inherit;cursor:pointer}
${A} .hs-nav-mega[aria-expanded="true"]{background-size:100% 1px;color:var(--shk-primary)}
${A} .hs-nav-split{display:inline-flex;align-items:center;margin-inline-end:-10px}
${A} .hs-nav-split .hs-nav-mega{width:32px;min-height:40px;justify-content:center;background:none}
${A} .hs-nav-split:has([aria-expanded="true"]) a{background-size:100% 1px;color:var(--shk-primary)}
${A} .hs-nav-split :focus-visible{outline:2px solid currentColor;outline-offset:-2px}
${A} .hs-menu-panel:has(.hs-menu-split){top:100%;max-height:calc(100dvh - 120px);overflow-y:auto;background:var(--shk-bg);color:var(--shk-ink);font-family:var(--shk-font-sans)}
${A} .hs-menu-panel:has(.hs-menu-split) a:not([data-cta]){display:flex;align-items:center;min-height:46px;padding:10px 16px;color:inherit}
${A} .hs-menu-split{display:grid;grid-template-columns:1fr auto}
${A} .hs-menu-split button{display:grid;place-items:center;width:46px;min-height:46px;color:var(--shk-primary);background:var(--shk-accent-soft);border:0;border-radius:50%;cursor:pointer}
${A} .hs-menu-split button[aria-expanded="true"] svg{transform:rotate(180deg)}
${A} .hs-menu-split>div{grid-column:1/-1;padding-inline-start:14px;border-inline-start:1px solid var(--shk-line);margin:4px 16px}
${A} .hs-menu-split>div a{font-size:16px}
${A} .hs-mega{padding-top:0}
${A} .hs-mega-panel{max-width:calc(var(--shk-container) + 2 * var(--shk-gutter));padding:var(--shk-space-4);border-radius:0 0 var(--shk-radius-lg) var(--shk-radius-lg);background-color:var(--shk-bg);background-image:var(--shk-grain);background-size:var(--shk-grain-size);-webkit-backdrop-filter:none;backdrop-filter:none;border:1px solid var(--shk-line);border-top:0;box-shadow:var(--shk-shadow-lift)}
${A} .hs-mega-links a{padding:var(--shk-space-4) var(--shk-space-5);border-radius:var(--shk-radius-md);color:var(--shk-ink);text-decoration:none;background:none}
${A} .hs-mega-links a:hover{background:var(--shk-clay-soft);color:var(--shk-ink)}
${A} .hs-mega-label{font-family:var(--shk-font-display);font-weight:400;font-size:22px;letter-spacing:-.005em;text-transform:none}
${A} .hs-mega-desc{font-family:var(--shk-font-sans);font-size:14px;letter-spacing:0;text-transform:none;color:var(--shk-ink-muted)}
${A} .hs-mega-feature{min-height:220px;border-radius:var(--shk-radius-pill) var(--shk-radius-pill) var(--shk-radius-md) var(--shk-radius-md);background:var(--shk-deep);color:var(--shk-on-deep);box-shadow:var(--shk-shadow-photo)}
${A} .hs-mega-feature-title{font-family:var(--shk-font-display);font-weight:400;font-size:26px;letter-spacing:0;text-transform:none}
${A} .hs-mega-feature-desc{font-family:var(--shk-font-sans);font-size:14px;letter-spacing:0;text-transform:none;color:var(--shk-on-deep-muted)}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .hs-nav-mega{color:var(--shk-on-deep)}
/* Transparent over the opening photograph. */
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header{position:fixed;left:0;right:0;top:0}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .hs-pill{background:linear-gradient(color-mix(in srgb,var(--shk-deep) 55%,transparent),transparent);border-bottom-color:var(--shk-line-deep)}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .hs-nav a{color:var(--shk-on-deep)}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .hs-nav a:hover,${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .hs-nav a[aria-current="page"]{color:var(--shk-on-deep)}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .hs-btn-dark{background:var(--shk-sand-50);color:var(--shk-sage-900)}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .hs-menu-button{border-color:var(--shk-on-deep-muted);color:var(--shk-on-deep)}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .shk-mark--linen{display:none}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .shk-mark--evening{display:block}
/* EVERY STATE OF THE BAR. It stays with the reader on every page (sticky, or fixed over an opening photograph). Clear over the
 * photograph only while the page sits at the top with no panel open; scrolled, or with a panel open, it is the linen bar, so the
 * bar and its panel read as one sheet. The colours ease between the two. */
${A} .hs-pill{transition:background-color var(--shk-dur-calm) var(--shk-ease-settle),border-color var(--shk-dur-calm) var(--shk-ease-settle),box-shadow var(--shk-dur-calm) var(--shk-ease-settle)}
${A} .hs-header[data-scrolled] .hs-pill{box-shadow:var(--shk-shadow-soft)}
${A} .hs-header[data-open] .hs-pill{border-bottom-color:transparent}
/* An uploaded logo (the operator's own file, usually the ink wreath) turns sand wherever the ground is deep: over the clear bar,
 * on the forest footer and at night. The theme's own marks swap files instead. */
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .shk-mark:not(.shk-mark--linen):not(.shk-mark--evening),${A} .shk-footer-ground .shk-mark:not(.shk-mark--linen):not(.shk-mark--evening),${A}[data-th="night"] .shk-mark:not(.shk-mark--linen):not(.shk-mark--evening){filter:brightness(0) invert(.97) sepia(.08)}
/* THE MARK OVER THE PHOTOGRAPH (owner 2026-12-14, "how can we make the logo more visible?"): the wreath is fine line work, so over
 * a busy photograph it is drawn larger, almost linen, with a soft deep halo that lifts its lines off the hair and leaves behind it,
 * and the bar's scrim deepens a little at the top. */
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .shk-mark{width:84px;height:84px}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .shk-mark:not(.shk-mark--linen):not(.shk-mark--evening){filter:brightness(0) invert(.97) sepia(.08) drop-shadow(0 1px 2px color-mix(in srgb,var(--shk-deep) 70%,transparent)) drop-shadow(0 4px 14px color-mix(in srgb,var(--shk-deep) 55%,transparent))}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .shk-mark--evening{filter:drop-shadow(0 1px 2px color-mix(in srgb,var(--shk-deep) 70%,transparent)) drop-shadow(0 4px 14px color-mix(in srgb,var(--shk-deep) 55%,transparent))}
${A}:has(main .site-doc-section:nth-child(1 of .site-doc-section) [data-role="hero"][data-variant="full"]) .hs-header:not([data-scrolled]):not([data-open]) .hs-pill{background:linear-gradient(color-mix(in srgb,var(--shk-deep) 72%,transparent),color-mix(in srgb,var(--shk-deep) 18%,transparent) 70%,transparent)}
/* THE PANEL, in every state: the doors sit at the top beside the photograph rather than floating in the middle; a door warms on
 * hover and on keyboard focus; the panel drops in with the bar's ease. */
${A} .hs-mega-panel{animation:shk-mega-in var(--shk-dur-calm) var(--shk-ease-settle) both}
${A} .hs-mega-links{align-content:start;padding:var(--shk-space-2)}
${A} .hs-mega-links a:focus-visible{outline:none;background:var(--shk-clay-soft);box-shadow:inset 0 0 0 1px var(--shk-primary)}
${A} .hs-mega-links a:hover .hs-mega-label,${A} .hs-mega-links a:focus-visible .hs-mega-label{color:var(--shk-primary)}
${A} .hs-mega-feature{min-height:200px}
@keyframes shk-mega-in{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){${A} .hs-mega-panel{animation:none}${A} .hs-pill{transition:none}}
/* THE PANEL AS A SHEET (owner 2026-12-14, "the mega menu is still fucked"): it runs the full width of the bar it hangs from,
 * squared, with its content on the page's own column. A display line on the left names the group; the doors stack as ruled
 * rows (name, line, arrow) in the middle; the Services sheet closes on a photograph arched like the site's portraits. */
${A} .hs-mega,${A} .hs-header .hs-mega{left:0;right:0;padding:0!important}
${A} .hs-mega-panel,${A} .hs-header .hs-mega-panel{max-width:none!important;margin:0;border:0;border-bottom:1px solid var(--shk-line);border-radius:0;padding:var(--shk-space-8) max(var(--shk-gutter),calc((100% - var(--shk-container)) / 2)) var(--shk-space-12);display:grid;grid-template-columns:minmax(0,1fr);gap:var(--shk-space-12);align-items:stretch}
${A} .hs-mega-panel[data-feature]{grid-template-columns:minmax(0,1fr) minmax(0,320px)}
${A} .hs-mega-links{display:grid;grid-template-columns:minmax(0,260px) minmax(0,1fr);column-gap:var(--shk-space-12);align-content:start;padding:0}
${A} .hs-mega-lyric{grid-column:1;grid-row:1 / span 12;margin:0;padding-top:var(--shk-space-4);font-family:var(--shk-font-display);font-weight:400;font-size:28px;line-height:1.2;letter-spacing:-.01em;text-transform:none;color:var(--shk-ink);text-wrap:balance}
${A} .hs-mega-links a{grid-column:2;display:grid;grid-template-columns:minmax(0,200px) minmax(0,1fr) auto;align-items:baseline;column-gap:var(--shk-space-6);padding:var(--shk-space-4) var(--shk-space-3);border-radius:0;border-top:1px solid var(--shk-line);transition:background-color var(--shk-dur-quick) var(--shk-ease-settle)}
${A} .hs-mega-links a:last-child{border-bottom:1px solid var(--shk-line)}
${A} .hs-mega-links a::after{content:"\\2192";font-family:var(--shk-font-sans);font-size:16px;color:var(--shk-ink-muted);transition:transform var(--shk-dur-quick) var(--shk-ease-settle),color var(--shk-dur-quick) var(--shk-ease-settle)}
${A} .hs-mega-links a:hover::after,${A} .hs-mega-links a:focus-visible::after{transform:translateX(4px);color:var(--shk-primary)}
${A} .hs-mega-links a:hover,${A} .hs-mega-links a:focus-visible{border-radius:0}
${A} .hs-mega-label{font-size:21px}
${A} .hs-mega-feature{min-height:0;height:100%;min-height:240px;border-radius:160px 160px var(--shk-radius-md) var(--shk-radius-md)}
@media (max-width:1199px){${A} .hs-mega-links{grid-template-columns:minmax(0,1fr)}${A} .hs-mega-lyric{grid-row:auto;padding:0 0 var(--shk-space-4)}${A} .hs-mega-links a{grid-column:1;grid-template-columns:minmax(0,180px) minmax(0,1fr) auto}}
/* THE ADMIN LINKS: for the Space's own admins only, and never part of the design. They leave the page row for a small, quiet
 * strip in the bottom corner, faint until a pointer or keyboard reaches it. */
${A} .hs-nav-admin{position:fixed;left:var(--shk-space-3);bottom:var(--shk-space-3);z-index:60;gap:6px;padding:6px 12px;border:1px solid var(--shk-line);border-radius:var(--shk-radius-pill);background:color-mix(in srgb,var(--shk-bg) 88%,transparent);font-size:10px;letter-spacing:.1em;opacity:.35;transition:opacity var(--shk-dur-calm) var(--shk-ease-settle)}
${A} .hs-nav-admin:hover,${A} .hs-nav-admin:focus-within{opacity:1}
${A} .hs-nav-admin a,${A} .hs-header .hs-nav-admin a{padding:0;color:var(--shk-ink-muted)!important;background:none!important}
${A} .hs-header .hs-nav-admin a:hover{color:var(--shk-primary)!important}
${A} .hs-nav-admin-tag,${A} .hs-nav-admin-sep{padding:0;color:var(--shk-ink-muted)}
${A} .shk-logo{display:inline-flex;align-items:center;gap:var(--shk-space-3);color:inherit;text-decoration:none}
${A} .shk-mark{display:block;width:56px;height:56px;object-fit:contain}
${A} .shk-mark--evening{display:none}
${A}[data-th="night"] .shk-mark--linen,${A} .shk-footer-ground .shk-mark--linen{display:none}
${A}[data-th="night"] .shk-mark--evening,${A} .shk-footer-ground .shk-mark--evening{display:block}
${A} .shk-logo-name{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
${A} .shk-footer-ground{position:relative;isolation:isolate;background-color:var(--shk-deep);background-image:var(--shk-grain-light),var(--shk-light-fall),var(--shk-vignette);color:var(--shk-on-deep);--color-text:var(--shk-on-deep);--color-text-muted:var(--shk-on-deep-muted);--color-text-subtle:var(--shk-on-deep-muted);--color-border:var(--shk-line-deep)}
${A} .shk-footer-ground a{color:var(--shk-on-deep)}
${A} .shk-footer-ground .shk-mark{width:96px;height:96px}
${A} [data-role="offerings"][data-variant="list"] [data-part="art"]{display:none}
${A} [data-role="offerings"][data-variant="list"] [data-part="item"]{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"text price" "text meta";column-gap:var(--shk-space-8);row-gap:var(--shk-space-1);align-items:start}
${A} [data-role="offerings"][data-variant="list"] [data-part="text"]{grid-area:text}
${A} [data-role="offerings"][data-variant="list"] [data-part="price"]{grid-area:price;justify-self:end;text-align:end;font-family:var(--shk-font-display);font-weight:400;font-size:22px;line-height:1.2;color:var(--shk-clay)}
${A} [data-role="offerings"][data-variant="list"] [data-part="meta"]{grid-area:meta;justify-self:end;margin:0;font-family:var(--shk-font-sans);font-size:11px;font-weight:600;font-stretch:var(--shk-label-stretch);letter-spacing:var(--shk-label-track);text-transform:uppercase;color:var(--color-text-muted)}
${A} [data-role="offerings"][data-variant="list"] [data-part="name"] a{color:inherit;text-decoration:none}
${A} [data-role="offerings"][data-variant="list"] [data-part="name"] a:hover{color:var(--color-primary)}
${A} [data-role="offerings"][data-variant="menu"] [data-part="jump"] a{border-color:var(--shk-line);border-radius:var(--shk-radius-pill);background:var(--shk-raised);box-shadow:var(--shk-shadow-edge);font-family:var(--shk-font-sans);font-size:11px;font-weight:600;font-stretch:var(--shk-label-stretch);letter-spacing:var(--shk-label-track);text-transform:uppercase}
${A} [data-role="offerings"][data-variant="menu"] [data-part="jump"] a:hover{background:var(--shk-sage-100);border-color:var(--color-primary);color:var(--color-primary)}
${A} [data-role="offerings"][data-variant="menu"] [data-part="group-title"]{font-family:var(--shk-font-display);font-weight:400;font-style:italic;font-size:clamp(24px,2.2vw,30px);color:var(--color-primary);border-block-end-color:var(--shk-line)}
${A} [data-role="offerings"][data-variant="menu"] [data-part="name"]{font-family:var(--shk-font-display);font-weight:400;font-size:20px;letter-spacing:-.005em}
${A} [data-role="offerings"][data-variant="menu"] [data-part="price"]{font-family:var(--shk-font-display);font-weight:400;font-size:22px;color:var(--shk-clay)}
${A} [data-role="offerings"][data-variant="menu"] [data-part="meta"]{font-family:var(--shk-font-sans);font-size:10.5px;font-stretch:var(--shk-label-stretch);letter-spacing:var(--shk-label-track);color:var(--color-text-muted)}
${A} [data-role="offerings"][data-variant="menu"] [data-part="item"]{border-block-end-color:var(--shk-line);transition:background .25s ease}
${A} [data-role="offerings"][data-variant="menu"] [data-part="item"]:hover{background:linear-gradient(90deg,transparent,var(--shk-clay-soft) 50%,transparent)}
${A} [data-role="offerings"][data-variant="menu"] [data-part="media"]{border-radius:var(--shk-radius-md);box-shadow:var(--shk-shadow-photo)}
${A} [data-role="offerings"][data-variant="menu"] [data-part="item"] > [data-part="cta"]{border-radius:var(--shk-radius-pill);font-family:var(--shk-font-sans);font-size:11px;font-weight:600;font-stretch:var(--shk-label-stretch);letter-spacing:var(--shk-label-track);text-transform:uppercase}
${A} .shk-footer-ground{padding-block:var(--shk-space-20) var(--shk-space-12)}
${A} .shk-footer-ground .hs-footer-top{max-width:calc(var(--shk-container) + 2 * var(--shk-gutter));margin:0 auto;padding:0 var(--shk-gutter);border:0;background:none;display:grid;grid-template-columns:minmax(0,1.3fr) repeat(auto-fit,minmax(150px,1fr));align-items:start;gap:var(--shk-space-12) var(--shk-space-16);box-sizing:border-box}
${A} .shk-footer-ground .hs-footer-brand{display:flex;flex-direction:column;gap:var(--shk-space-4);max-width:340px}
${A} .shk-footer-ground .hs-footer-brand p{margin:0;font-family:var(--shk-font-display);font-style:italic;font-weight:300;font-size:19px;line-height:1.5;color:var(--shk-on-deep)}
${A} .shk-footer-ground .hs-footer-col,${A} .shk-footer-ground .hs-footer-links{display:flex;flex-direction:column;align-items:flex-start;gap:var(--shk-space-3)}
${A} .shk-footer-ground .hs-footer-col-title{margin-bottom:var(--shk-space-2);font-family:var(--shk-font-sans);font-size:11px;font-weight:600;line-height:1.4;font-stretch:var(--shk-label-stretch);letter-spacing:var(--shk-label-track);text-transform:uppercase;color:var(--shk-on-deep-muted)}
${A} .shk-footer-ground .hs-footer-col a,${A} .shk-footer-ground .hs-footer-links a{font-family:var(--shk-font-sans);font-size:15px;line-height:1.5;color:var(--shk-on-deep);text-decoration:none;background:linear-gradient(currentColor,currentColor) 0 100%/0 1px no-repeat;transition:background-size var(--shk-dur-calm,.45s) var(--shk-ease-breath,ease)}
${A} .shk-footer-ground .hs-footer-col a:hover,${A} .shk-footer-ground .hs-footer-links a:hover{background-size:100% 1px}
${A} .shk-footer-ground .hs-footer{max-width:calc(var(--shk-container) + 2 * var(--shk-gutter));margin:var(--shk-space-16) auto 0;padding:var(--shk-space-6) var(--shk-gutter) 0;box-sizing:border-box;border-top:1px solid var(--shk-line-deep);background:none;display:flex;flex-wrap:wrap;justify-content:space-between;gap:var(--shk-space-3) var(--shk-space-8);font-family:var(--shk-font-sans);font-size:13px;color:var(--shk-on-deep-muted)}
${A} .shk-footer-ground .hs-footer a,${A} .shk-footer-ground .hs-footer-line,${A} .shk-footer-ground .hs-footer-note{color:var(--shk-on-deep-muted)}
${A} .shk-footer-ground .hs-footer-brand{max-width:380px}
${A} .shk-footer-ground .hs-footer-brand p.shk-footer-line{margin-top:var(--shk-space-2);font-weight:400;font-size:20px;line-height:1.45}
${A} .shk-footer-ground .shk-footer-address{display:flex;flex-direction:column;gap:2px;font-style:normal;font-family:var(--shk-font-sans);font-size:14px;line-height:1.6;color:var(--shk-on-deep-muted)}
${A} .shk-footer-ground .shk-footer-certs{display:flex;flex-wrap:wrap;gap:8px;margin:var(--shk-space-4) 0 0;padding:0;list-style:none}
${A} .shk-footer-ground .shk-footer-certs li{padding:6px 12px;border:1px solid var(--shk-line-deep);border-radius:var(--shk-radius-pill);font-family:var(--shk-font-sans);font-size:12px;line-height:1.3;color:var(--shk-on-deep-muted);white-space:nowrap}
@media (min-width:761px){${A} .shk-footer-ground .hs-footer-top[data-columns]{grid-template-columns:minmax(0,1.4fr) repeat(3,minmax(0,1fr))}}
@media (max-width:760px){${A} .shk-footer-ground .hs-footer-top{grid-template-columns:1fr 1fr}${A} .shk-footer-ground .hs-footer-brand{grid-column:1/-1}}

@media (prefers-reduced-motion:reduce){${A} [data-role] *{transition:none!important;animation:none!important}${A} [data-role] [data-part="item"]:hover [data-part="media"] img{transform:none}}
@media (prefers-reduced-transparency:reduce){${A},${A} [data-role],${A} [data-role] [data-card]{background-image:none}}
@media print{${A},${A} [data-role]{background-image:none}}
`

export const SHEAR_CSS = `${SHEAR_TOKENS_CSS}${SHEAR_ACCENT_CSS}${SHEAR_DIALS_CSS}${BLOCK_ALIASES}${ROLE_BLOCKS}${ELEMENTS}${SHEAR_LAYER}
/* LIVE-3879: an event on the site wears the EventCard. The date stone is an arch on accent-soft, the month in the accent,
   the day in Playfair 300; the join box is a surface panel with a line edge that lifts on hover. */
${A} .hs-event-stone{border-radius:var(--shk-radius-pill) var(--shk-radius-pill) var(--shk-radius-sm) var(--shk-radius-sm);background:var(--shk-accent-soft)}
${A} .hs-event-stone-day{font-family:var(--shk-font-display);font-weight:300;color:var(--shk-ink)}
/* THE BOOK PAGE'S SERVICES (LIVE-3910): the shared booking picker draws each service as a kit card in the app's sans; on
   Shear it wears the site's card, the display serif for the name, and the clay price every menu and package card uses. */
${A} [data-service-card]:not([data-service-row]):not([data-book-lead-card]){background-color:var(--shk-surface);background-image:var(--shk-grain);border-color:var(--shk-line);border-radius:var(--shk-radius-lg);box-shadow:var(--shk-shadow-edge);padding:1.35rem 1.5rem;gap:.35rem;transition:box-shadow var(--shk-dur-calm) var(--shk-ease-breath),border-color var(--shk-dur-calm) var(--shk-ease-breath)}
${A} [data-service-card]:not([data-service-row]):not([data-book-lead-card]):hover{box-shadow:var(--shk-shadow-lift);border-color:var(--shk-accent-soft);background-color:var(--shk-surface)}
${A} [data-service-name]{font-family:var(--shk-font-display);font-weight:400;font-variation-settings:var(--shk-title-axes);font-size:1.25rem;line-height:1.25;letter-spacing:0;color:var(--shk-ink)}
${A} [data-service-card] [data-service-price]{font-family:var(--shk-font-display);font-weight:400;font-variant-numeric:lining-nums proportional-nums;font-size:1.125rem;color:var(--shk-clay)}
${A} [data-service-length]{font-family:var(--shk-font-sans);font-size:.6875rem;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--shk-ink-muted)}
${A} [data-service-note]{color:var(--shk-ink-muted)}
${A} [data-site-book-head] .hs-eyebrow{margin-block-end:.75rem}
${A} [data-site-book-head] .hs-h2 em{font-style:italic;font-variation-settings:var(--shk-italic-axes);color:var(--shk-primary)}
${A} [data-service-row]{border-radius:var(--shk-radius-md);padding-block:1.25rem;transition:background-color var(--shk-dur-calm) var(--shk-ease-breath)}
${A} [data-service-row]:hover{background-color:var(--shk-surface)}
${A} [data-service-row] [data-service-name]{font-size:clamp(1.125rem,1rem + .5vw,1.375rem)}
${A} [data-service-row] [data-service-price]{font-size:clamp(1.125rem,1rem + .4vw,1.3125rem)}
${A} [data-service-leader]{border-color:var(--shk-line-strong);border-bottom-style:dotted;border-bottom-width:2px;opacity:.7}
${A} [data-service-go]{color:var(--shk-clay)}
${A} [data-service-group-head]{border-color:var(--shk-ink);padding-block-end:1rem;margin-block-end:.25rem}
${A} [data-service-group-name]{font-family:var(--shk-font-display);font-weight:400;font-variation-settings:var(--shk-title-axes);font-size:clamp(1.75rem,1.3rem + 1.6vw,2.5rem);line-height:1.1;letter-spacing:0;color:var(--shk-ink)}
${A} [data-service-group-num]{font-family:var(--shk-font-display);font-style:italic;font-variation-settings:var(--shk-italic-axes);font-size:1.125rem;font-weight:400;letter-spacing:0;color:var(--shk-clay)}
${A} [data-service-group-count]{font-family:var(--shk-font-sans);font-size:.6875rem;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--shk-ink-muted)}
${A} [data-service-groups-nav]{background:var(--shk-bg)}
${A} [data-service-groups-nav] a{font-family:var(--shk-font-sans);font-size:.8125rem;font-weight:500;letter-spacing:.02em;border-color:var(--shk-line);background:var(--shk-surface);color:var(--shk-ink);border-radius:var(--shk-radius-pill)}
${A} [data-service-groups-nav] a[aria-current]{background:var(--shk-primary);border-color:var(--shk-primary);color:var(--shk-on-primary)}
@media (min-width:64rem){${A} [data-service-groups-nav]{background:transparent}${A} [data-service-groups-nav] a,${A} [data-service-groups-nav] a[aria-current]{background:transparent;border-radius:0;border-color:var(--shk-line);color:var(--shk-ink-muted);font-size:.9375rem}${A} [data-service-groups-nav] a[aria-current]{border-color:var(--shk-primary);color:var(--shk-ink);font-weight:600}${A} [data-service-groups-nav] a span{font-family:var(--shk-font-display);font-style:italic;font-size:.875rem;color:var(--shk-clay)}}
${A} [data-book-lead-card]{position:relative;overflow:hidden;background-color:var(--shk-deep);background-image:var(--shk-grain-light);border-color:transparent;border-radius:var(--shk-radius-lg);box-shadow:var(--shk-shadow-deep);color:var(--shk-on-deep)}
${A} [data-book-lead-card] [data-book-lead-kicker]{font-family:var(--shk-font-sans);font-size:.6875rem;letter-spacing:.2em;color:var(--shk-clay-300)}
${A} [data-book-lead-card] [data-service-name]{font-size:clamp(1.75rem,1.3rem + 1.6vw,2.5rem);color:var(--shk-on-deep)}
${A} [data-book-lead-card] [data-service-length],${A} [data-book-lead-card] [data-service-note]{color:var(--shk-on-deep-muted)}
${A} [data-book-lead-go]{background:var(--shk-on-deep);color:var(--shk-deep);font-family:var(--shk-font-sans);font-size:.75rem;letter-spacing:.16em;text-transform:uppercase}
${A} [data-book-lead-card]:hover [data-book-lead-go]{background:var(--shk-sand-50)}
${A} [data-booking-picker] [data-booking-summary] h3,${A} [data-booking-summary] h3{font-family:var(--shk-font-display);font-weight:400;font-variation-settings:var(--shk-title-axes);font-size:clamp(1.5rem,1.2rem + 1vw,2rem);line-height:1.15;letter-spacing:0;color:var(--shk-ink)}
${A} [data-booking-summary] [data-service-price]{font-family:var(--shk-font-display);font-size:1.125rem;color:var(--shk-clay)}
${A} [data-booking-picker] h3{font-family:var(--shk-font-display);font-weight:400;font-size:1.375rem;letter-spacing:0;color:var(--shk-ink)}
${A} [data-booking-picker] button[data-open]{background:var(--shk-surface);box-shadow:inset 0 0 0 1px var(--shk-line);border-radius:var(--shk-radius-pill);font-family:var(--shk-font-sans);color:var(--shk-ink)}
${A} [data-booking-picker] button[data-open]:hover{box-shadow:inset 0 0 0 1px var(--shk-primary)}
${A} [data-booking-picker] button[data-open][aria-pressed="true"]{background:var(--shk-primary);box-shadow:var(--shk-shadow-button);color:var(--shk-on-primary)}
${A} [data-booking-slot]{border-color:var(--shk-line-strong);border-radius:var(--shk-radius-pill);font-family:var(--shk-font-sans);letter-spacing:.02em;color:var(--shk-ink)}
${A} [data-booking-slot]:hover{border-color:var(--shk-primary);background:var(--shk-primary);color:var(--shk-on-primary)}
${A} [data-book-step="times"] > button:first-child{font-family:var(--shk-font-sans);font-size:.75rem;letter-spacing:.16em;text-transform:uppercase;color:var(--shk-primary)}
${A} .hs-event-join{background:var(--shk-surface);border-color:var(--shk-line);border-radius:var(--shk-radius-lg);transition:box-shadow var(--shk-dur-calm) var(--shk-ease-breath)}
${A} .hs-event-join:hover{box-shadow:var(--shk-shadow-lift)}
/* A PRODUCT'S PAGE (LIVE-3882): the design system's ProductCard at page size. A paper card with a hairline edge; with no photo
   a soft sage field holds the product's initials in the display face; the price is large and light; a saving sits in a pill. */
${A} .hs-product-card{background-color:var(--shk-surface);background-image:var(--shk-grain);border-color:var(--shk-line);border-radius:var(--shk-radius-lg);box-shadow:var(--shk-shadow-edge)}
${A} .hs-product-mark{background:var(--shk-accent-soft)}
${A} .hs-product-mark span{font-family:var(--shk-font-display);font-weight:300;color:var(--shk-accent-text)}
${A} .hs-product-price span:first-child{font-family:var(--shk-font-display);font-weight:300;color:var(--shk-ink)}
${A} .hs-product-saving{border-radius:var(--shk-radius-pill);background:var(--shk-accent-soft);color:var(--shk-accent-text)}
${A} .hs-product-includes{border-color:var(--shk-line)}
/* The Shop role's ProductCard and the Booking role's package card (LIVE-3882): the monogram sits on the same sage field, and a
   leading package wears the accent hairline. */
${A} [data-role="shop"] [data-part="media"][data-monogram]{background:var(--shk-accent-soft)}
${A} [data-role="shop"] [data-part="mark"]{font-weight:300}
${A} [data-role="booking"] [data-part="item"][data-kind="package"]{border-radius:var(--shk-radius-lg)}
${A} [data-role="booking"] [data-part="item"][data-kind="package"] [data-part="price"]{font-weight:300}
${A} [data-role="booking"] [data-part="item"][data-kind="package"] [data-part="go"]{border-radius:var(--shk-radius-pill)}
/* LIVE-3883: the journal wears the LibraryCard. The category sits in sage caps, the title is balanced in the display
   face, the excerpt reads in muted ink and the read time closes the card; the reading page keeps the same voice. */
${A} [data-role="library"] [data-part="kind"]{font-family:var(--shk-font-sans);font-size:var(--shk-type-label);font-weight:600;font-stretch:var(--shk-label-stretch);letter-spacing:var(--shk-label-track);text-transform:uppercase;color:var(--shk-accent-text)}
${A} [data-role="library"] [data-part="name"]{text-wrap:balance}
${A} [data-role="library"] [data-part="body"]{font-family:var(--shk-font-sans);line-height:var(--shk-lead-body);color:var(--shk-ink-muted)}
${A} [data-role="library"] [data-part="meta"]{color:var(--shk-ink-subtle)}
${A} .hs-journal-title{text-wrap:balance}
${A} .hs-journal-meta{font-family:var(--shk-font-sans);font-size:var(--shk-type-label);font-weight:600;font-stretch:var(--shk-label-stretch);letter-spacing:.12em;text-transform:uppercase;color:var(--shk-ink-subtle)}
${A} .hs-journal-media{border-radius:var(--shk-radius-lg);box-shadow:var(--shk-shadow-photo)}
${A} .hs-journal-body{font-size:var(--shk-type-body-lg);line-height:var(--shk-lead-body);color:var(--shk-ink)}
${A} .hs-journal-door{background:var(--shk-surface);border-color:var(--shk-line);border-radius:var(--shk-radius-lg);transition:box-shadow var(--shk-dur-calm) var(--shk-ease-breath)}
${A} .hs-journal-door:hover{box-shadow:var(--shk-shadow-lift)}
`
