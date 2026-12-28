import { CONTRACT_THEME_IDS, coreTokensCss, type ContractThemeId } from '@/lib/theme/block-contract-tokens'
import type { WebsiteTheme } from '@/lib/sites/editor/state'

// THE ROLE BLOCKS' SHEET (docs/THEME-COHESION.md section 2, ADR-1923, LIVE-1858).
//
// Structural CSS for the seventeen role blocks (Hero, Steps, Offerings, Gatherings, Membership, Proof, FAQ, CTA, then
// Statement, Letter, Contact, Stats, Shop, Library, People, Gallery, Chapters: LIVE-1859). It reads
// ONLY the core token contract (lib/theme/block-contract-tokens.ts): no `--color-*`, no `--mn-`, no `--nk-`, and no
// literal colour or font. Markup is theme-independent: a role block emits `data-role`, `data-variant` and `data-part`,
// and this sheet targets those hooks, never a class, so a theme's presentation layer can arch a photo or set a quote in
// its voice face with `[data-theme] [data-role="proof"] [data-part="quote"]` and no new block.
//
// Layout is driven by CONTAINER width, not the viewport, so the same block reads right in the editor canvas, a phone
// preview and a published page. The sheet is emitted only on a page that carries a role block (docHasRoleBlocks), with
// the active theme's contract mapping beside it, so every other site renders byte for byte as before.

const BASE = `
[data-role]{position:relative;container-type:inline-size;background:var(--c-canvas);color:var(--c-text);font-family:var(--f-body);padding-block:var(--sp-section);line-height:1.55;-webkit-font-smoothing:antialiased}
[data-role][data-tone="surface"]{background:var(--c-surface)}
[data-role][data-tone="band"]{background:var(--c-band);color:var(--c-on-band)}
[data-role] *,[data-role] *::before,[data-role] *::after{box-sizing:border-box}
[data-role] [data-part="inner"]{width:100%;max-width:72rem;margin-inline:auto;padding-inline:var(--sp-gutter);display:grid;gap:calc(var(--sp-gap) * 2.5)}
[data-role] [data-part="heading"]{display:grid;gap:var(--sp-gap);max-width:var(--measure)}
[data-role][data-align="center"] [data-part="heading"],[data-role][data-variant="center"] [data-part="heading"]{margin-inline:auto;text-align:center;justify-items:center}
[data-role] [data-part="eyebrow"]{margin:0;font-family:var(--f-label);font-size:.75rem;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--c-accent-text)}
[data-role][data-tone="band"] [data-part="eyebrow"]{color:var(--c-on-band);opacity:.8}
[data-role] [data-part="title"]{margin:0;font-family:var(--f-display);font-weight:var(--w-display);letter-spacing:var(--track-display);text-transform:var(--case-heading);line-height:var(--lead-display);font-size:clamp(1.85rem,1.2rem + 3.2cqi,3.25rem);text-wrap:balance;color:inherit}
[data-role] [data-part="title"] em{font-family:var(--f-voice);font-style:italic;font-weight:400;color:var(--c-accent-text);text-transform:none}
[data-role][data-tone="band"] [data-part="title"] em{color:inherit}
[data-role] [data-part="lead"]{margin:0;font-size:1.0625rem;color:var(--c-text-muted);max-width:var(--measure);text-wrap:pretty}
[data-role][data-tone="band"] [data-part="lead"]{color:inherit;opacity:.82}
[data-role] [data-part="actions"]{display:flex;flex-wrap:wrap;gap:calc(var(--sp-gap) * .75);align-items:center}
[data-role][data-align="center"] [data-part="actions"],[data-role][data-variant="center"] [data-part="actions"]{justify-content:center}
[data-role] [data-part="cta"]{display:inline-flex;align-items:center;justify-content:center;gap:.5rem;min-height:2.75rem;padding:.7rem 1.35rem;border:1px solid var(--c-accent);border-radius:var(--r-control);background:var(--c-accent);color:var(--c-on-accent);font-family:var(--f-label);font-size:.9375rem;font-weight:600;line-height:1.2;text-decoration:none;cursor:pointer;transition:background var(--dur-fast) var(--ease),border-color var(--dur-fast) var(--ease),transform var(--dur-fast) var(--ease)}
[data-role] [data-part="cta"]:hover{background:var(--c-accent-hover);border-color:var(--c-accent-hover)}
[data-role] [data-part="cta"]:focus-visible,[data-role] summary:focus-visible,[data-role] a:focus-visible{outline:2px solid var(--c-focus);outline-offset:3px}
[data-role] [data-part="cta"][data-kind="secondary"]{background:transparent;color:inherit;border-color:var(--c-line-strong)}
[data-role] [data-part="cta"][data-kind="secondary"]:hover{background:var(--c-accent-bg);border-color:var(--c-accent)}
[data-role][data-tone="band"] [data-part="cta"]{background:var(--c-on-band);border-color:var(--c-on-band);color:var(--c-band)}
[data-role][data-tone="band"] [data-part="cta"][data-kind="secondary"]{background:transparent;color:var(--c-on-band);border-color:var(--c-on-band)}
[data-role] [data-part="media"]{margin:0;overflow:hidden;border-radius:var(--r-media);clip-path:var(--frame);background:var(--c-sunken);min-width:0}
[data-role] [data-part="media"] img{display:block;width:100%;height:100%;object-fit:cover;aspect-ratio:var(--rb-ratio,4/3)}
[data-role] [data-part="item"]{min-width:0}
[data-role] [data-part="name"]{margin:0;color:inherit;font-family:var(--f-display);font-weight:var(--w-display);letter-spacing:var(--track-display);line-height:1.2;font-size:1.25rem;text-transform:var(--case-heading)}
[data-role] [data-part="body"]{margin:0;color:var(--c-text-muted);text-wrap:pretty}
[data-role][data-tone="band"] [data-part="body"]{color:inherit;opacity:.85}
[data-role] [data-part="meta"]{margin:0;font-family:var(--f-label);font-size:.8125rem;color:var(--c-text-subtle)}
[data-role] [data-part="price"]{font-family:var(--f-display);font-weight:var(--w-display);font-size:1.25rem;color:var(--c-text);white-space:nowrap}
[data-role] [data-part="index"]{font-family:var(--f-voice);font-style:italic;font-size:1.5rem;line-height:1;color:var(--c-accent-text)}
[data-role] [data-card]{background:var(--c-surface);border:1px solid var(--c-line);border-radius:var(--r-card);box-shadow:var(--shadow-card)}
[data-role][data-tone="surface"] [data-card]{background:var(--c-raised)}
[data-role] [data-part="item"]{position:relative}
[data-role] [data-part="name"] a{color:inherit;text-decoration:none}
[data-role] [data-part="name"] a::after{content:"";position:absolute;inset:0}
[data-role] [data-part="name"] a:hover{color:var(--c-accent-text)}
[data-role][data-space-top="none"]{padding-block-start:0}[data-role][data-space-top="xs"]{padding-block-start:calc(var(--sp-section) * .35)}[data-role][data-space-top="sm"]{padding-block-start:calc(var(--sp-section) * .65)}[data-role][data-space-top="md"]{padding-block-start:var(--sp-section)}[data-role][data-space-top="lg"]{padding-block-start:calc(var(--sp-section) * 1.5)}[data-role][data-space-top="xl"]{padding-block-start:calc(var(--sp-section) * 2)}
[data-role][data-space-bottom="none"]{padding-block-end:0}[data-role][data-space-bottom="xs"]{padding-block-end:calc(var(--sp-section) * .35)}[data-role][data-space-bottom="sm"]{padding-block-end:calc(var(--sp-section) * .65)}[data-role][data-space-bottom="md"]{padding-block-end:var(--sp-section)}[data-role][data-space-bottom="lg"]{padding-block-end:calc(var(--sp-section) * 1.5)}[data-role][data-space-bottom="xl"]{padding-block-end:calc(var(--sp-section) * 2)}
@media (max-width:47.99rem){[data-role][data-vis="desktop"]{display:none!important}}
@media (min-width:48rem){[data-role][data-vis="mobile"]{display:none!important}}
@media (prefers-reduced-motion:reduce){[data-role] *{transition:none!important}}
/* A dropdown is the shared Select (a span.mu-select around the select and a chevron svg). Hosted sites never load the member sheet that
   sizes that svg, so without these rules the chevron draws at the width of its box. Size and pin it here for every theme. */
[data-role] .mu-select{position:relative;display:block;min-width:0}
[data-role] .mu-select>svg{position:absolute;inset-inline-end:1rem;top:50%;width:1rem;height:1rem;transform:translateY(-50%);pointer-events:none;color:currentColor;opacity:.7}
[data-role] select[data-part="input"]{appearance:none;-webkit-appearance:none;padding-inline-end:2.75rem;cursor:pointer}
[data-role] [data-part="sorter"] .mu-select{display:inline-block}
/* A gallery photo with a background video (LIVE-2520): the silent loop lies over the photo, which stays as the still under it and
   is all that shows when motion is turned off. */
[data-role] [data-part="media"][data-video]{position:relative}
[data-role] [data-part="media"] [data-part="video"]{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none}
@media (prefers-reduced-motion:reduce){[data-role] [data-part="media"] [data-part="video"]{display:none}}
`

const HERO = `
[data-role="hero"] [data-part="inner"]{align-items:center}
[data-role="hero"] [data-part="copy"]{display:grid;gap:calc(var(--sp-gap) * 1.25);align-content:center;min-width:0}
[data-role="hero"] [data-part="title"]{font-size:clamp(2.25rem,1.3rem + 5cqi,4.5rem)}
[data-role="hero"][data-variant="split"] [data-part="inner"]{grid-template-columns:1fr}
@container (min-width:56rem){[data-role="hero"][data-variant="split"][data-media] [data-part="inner"]{grid-template-columns:1.05fr .95fr;gap:calc(var(--sp-gap) * 4)}[data-role="hero"][data-variant="split"][data-flip] [data-part="copy"]{order:2}}
[data-role="hero"][data-variant="full"]{display:grid;min-height:clamp(26rem,60vw,44rem);align-items:end;overflow:hidden;background:var(--c-band);color:var(--c-on-band)}
/* The full hero's photograph fills the whole section. The page editor sets position:relative inline on a block's inner box for its
   overlays, which would shrink the photograph to a band inside the padding; the inner box steps aside so the section stays its frame. */
[data-role="hero"][data-variant="full"]>[data-part="inner"]{position:static!important}
[data-role="hero"][data-variant="full"] [data-part="media"]{position:absolute;inset:0;border-radius:0;clip-path:none;background:var(--c-band)}
[data-role="hero"][data-variant="full"] [data-part="media"] img{height:100%;aspect-ratio:auto;opacity:.55}
[data-role="hero"][data-variant="full"] [data-part="copy"]{position:relative}
[data-role="hero"][data-variant="full"] [data-part="eyebrow"],[data-role="hero"][data-variant="full"] [data-part="title"] em{color:inherit}
[data-role="hero"][data-variant="full"] [data-part="lead"]{color:inherit;opacity:.88}
[data-role="hero"][data-variant="full"] [data-part="cta"]{background:var(--c-on-band);border-color:var(--c-on-band);color:var(--c-band)}
[data-role="hero"][data-variant="full"] [data-part="cta"][data-kind="secondary"]{background:transparent;color:var(--c-on-band);border-color:var(--c-on-band)}
/* The stage (LIVE-2517): a photo that holds a small pinned print at its foot and a seal of words at its corner. */
[data-role="hero"] [data-part="stage"]{position:relative;min-width:0;padding:0 0 2.5rem 2.5rem}
[data-role="hero"] [data-part="pin"]{position:absolute;left:0;bottom:0;z-index:2;width:38%;display:grid;gap:.4rem;padding:.375rem;background:var(--c-raised);color:var(--c-text);border-radius:var(--r-control);box-shadow:0 18px 36px -14px color-mix(in srgb,var(--c-text) 45%,transparent);transform:rotate(-5deg);text-decoration:none}
[data-role="hero"] [data-part="pin"] img{display:block;width:100%;aspect-ratio:1;object-fit:cover}
[data-role="hero"] [data-part="pin-text"]{display:flex;justify-content:space-between;gap:.5rem;padding:0 .25rem .125rem;font-family:var(--f-label);font-size:.6875rem;font-weight:600;letter-spacing:.1em;text-transform:uppercase}
[data-role="hero"] [data-part="seal"]{position:absolute;top:-1.75rem;right:-.75rem;z-index:2;width:clamp(5.5rem,9vw,7.75rem);aspect-ratio:1;border-radius:50%;background:var(--c-accent);color:var(--c-on-accent)}
[data-role="hero"] [data-part="seal"] svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
[data-role="hero"] [data-part="seal"] text{fill:currentColor;font-family:var(--f-label);font-size:8.6px;font-weight:600;letter-spacing:.16em}
@media (prefers-reduced-motion:no-preference){[data-role="hero"] [data-part="seal"] svg{animation:rb-seal 36s linear infinite}}
@keyframes rb-seal{to{transform:rotate(360deg)}}
[data-role="hero"][data-variant="center"] [data-part="copy"]{justify-items:center;text-align:center;margin-inline:auto;max-width:48rem}
[data-role="hero"][data-variant="center"] [data-part="media"]{max-width:56rem;width:100%;margin-inline:auto}
[data-role="hero"][data-variant="glow"]{background:radial-gradient(60rem 28rem at 50% 0%,color-mix(in srgb,var(--c-accent) 24%,transparent),transparent 70%),var(--c-canvas)}
[data-role="hero"][data-variant="glow"] [data-part="copy"],[data-role="hero"][data-variant="minimal"] [data-part="copy"]{justify-items:center;text-align:center;margin-inline:auto;max-width:48rem}
[data-role="hero"][data-variant="glow"] [data-part="actions"],[data-role="hero"][data-variant="minimal"] [data-part="actions"]{justify-content:center}
[data-role="hero"][data-variant="minimal"] [data-part="title"]{font-size:clamp(2rem,1.2rem + 4cqi,3.5rem)}
/* The facts row (LIVE-3164): a short line of true figures under the buttons, each figure in the heading face. */
[data-role="hero"] [data-part="facts"]{display:flex;flex-wrap:wrap;gap:calc(var(--sp-gap) * .5) calc(var(--sp-gap) * 2);margin:0;padding:var(--sp-gap) 0 0;list-style:none;border-block-start:1px solid var(--c-line);color:var(--c-text-muted)}
[data-role="hero"] [data-part="facts"] b{font-family:var(--f-display);font-weight:var(--w-display);color:var(--c-text)}
[data-role="hero"][data-variant="center"] [data-part="facts"],[data-role="hero"][data-variant="glow"] [data-part="facts"],[data-role="hero"][data-variant="minimal"] [data-part="facts"]{justify-content:center}
[data-role="hero"][data-variant="full"] [data-part="facts"],[data-role="hero"][data-variant="full"] [data-part="facts"] b{color:inherit;border-color:currentColor}
`

const STEPS = `
[data-role="steps"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-gap)}
[data-role="steps"] [data-part="item"]{display:grid;gap:calc(var(--sp-gap) * .6);align-content:start}
[data-role="steps"][data-variant="grid"] [data-part="item"]{padding:calc(var(--sp-gap) * 1.5)}
@container (min-width:44rem){[data-role="steps"][data-variant="grid"] [data-part="list"]{grid-template-columns:repeat(3,minmax(0,1fr))}[data-role="steps"][data-variant="grid"] [data-part="list"]:has(> :nth-child(2):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}[data-role="steps"][data-variant="grid"] [data-part="list"]:has(> :nth-child(4):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}}
[data-role="steps"][data-variant="timeline"] [data-part="list"]{gap:0;border-inline-start:2px solid var(--c-line-strong);margin-inline-start:.75rem}
[data-role="steps"][data-variant="timeline"] [data-part="item"]{position:relative;padding:0 0 calc(var(--sp-gap) * 2) calc(var(--sp-gap) * 2.25)}
[data-role="steps"][data-variant="timeline"] [data-part="item"]:last-child{padding-bottom:0}
[data-role="steps"][data-variant="timeline"] [data-part="index"]{position:absolute;inset-inline-start:0;inset-block-start:0;translate:calc(-50% - 1px) 0;display:grid;place-items:center;width:2rem;height:2rem;border-radius:var(--r-control);background:var(--c-accent);color:var(--c-on-accent);font-family:var(--f-label);font-style:normal;font-size:.875rem;font-weight:700}
[data-role="steps"][data-variant="strip"] [data-part="list"]{border-block:1px solid var(--c-line-strong);gap:0}
[data-role="steps"][data-variant="strip"] [data-part="item"]{padding:calc(var(--sp-gap) * 1.5) 0;border-block-end:1px solid var(--c-line)}
[data-role="steps"][data-variant="strip"] [data-part="item"]:last-child{border-block-end:0}
[data-role="steps"][data-variant="strip"] [data-part="index"]{font-size:2.5rem}
@container (min-width:44rem){[data-role="steps"][data-variant="strip"] [data-part="list"]{grid-auto-flow:column;grid-auto-columns:1fr}[data-role="steps"][data-variant="strip"] [data-part="item"]{padding:calc(var(--sp-gap) * 1.5);border-block-end:0;border-inline-end:1px solid var(--c-line)}[data-role="steps"][data-variant="strip"] [data-part="item"]:last-child{border-inline-end:0}}
`

const OFFERINGS = `
[data-role="offerings"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-gap)}
[data-role="offerings"] [data-part="item"]{display:grid;gap:calc(var(--sp-gap) * .5)}
[data-role="offerings"] [data-part="text"]{display:grid;gap:calc(var(--sp-gap) * .4);min-width:0}
[data-role="offerings"] [data-part="item"] [data-part="media"]{--rb-ratio:3/2}
[data-role="offerings"][data-variant="list"] [data-part="list"]{gap:0;border-block-start:1px solid var(--c-line-strong)}
[data-role="offerings"][data-variant="list"] [data-part="item"]{padding:calc(var(--sp-gap) * 1.25) 0;border-block-end:1px solid var(--c-line);align-items:baseline}
[data-role="offerings"][data-variant="list"] [data-part="media"]{display:none}
@container (min-width:40rem){[data-role="offerings"][data-variant="list"] [data-part="item"]{grid-template-columns:1fr auto;column-gap:calc(var(--sp-gap) * 2)}}
[data-role="offerings"][data-variant="cards"] [data-part="item"]{display:flex;flex-direction:column;overflow:hidden;gap:0}
[data-role="offerings"][data-variant="cards"] [data-part="text"]{flex:1;padding:calc(var(--sp-gap) * 1.25)}
[data-role="offerings"][data-variant="cards"] [data-part="price"]{padding:0 calc(var(--sp-gap) * 1.25) calc(var(--sp-gap) * 1.25)}
[data-role="offerings"][data-variant="cards"] [data-part="media"]{border-radius:0;clip-path:none}
@container (min-width:40rem){[data-role="offerings"][data-variant="cards"] [data-part="list"]{grid-template-columns:repeat(auto-fit,minmax(15rem,1fr))}}
[data-role="offerings"][data-variant="split"] [data-part="media"]{display:none}
[data-role="offerings"][data-variant="split"] [data-part="item"]{padding:calc(var(--sp-gap) * 1.25);grid-template-columns:1fr auto;align-items:baseline;gap:calc(var(--sp-gap) * 1.5)}
/* The fuller offering (LIVE-3164): a picture or ring plate, who it is for, the points it includes, a note, the details row and its own button. */
[data-role="offerings"] [data-part="art"]{position:relative;display:grid;place-items:center;min-height:6rem;background:var(--c-sunken)}
[data-role="offerings"] [data-part="art"] [data-part="media"]{width:100%;align-self:stretch}
[data-role="offerings"] [data-part="plate"]{display:grid;place-items:center;width:3.5rem;height:3.5rem;border-radius:50%;background:var(--c-accent-bg);color:var(--c-accent-text)}
[data-role="offerings"] [data-part="plate"] svg{width:1.5rem;height:1.5rem}
[data-role="offerings"] [data-part="badge"]{position:absolute;inset-block-start:.75rem;inset-inline-start:.75rem;z-index:1;padding:.2rem .6rem;border-radius:var(--r-control);background:var(--c-accent);color:var(--c-on-accent);font-family:var(--f-label);font-size:.6875rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
[data-role="offerings"] [data-part="kicker"]{margin:0;font-family:var(--f-label);font-size:.75rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--c-accent-text)}
[data-role="offerings"] [data-part="points"]{margin:0;padding-inline-start:1.1rem;display:grid;gap:.35rem}
[data-role="offerings"] [data-part="note"]{margin:0;padding-block-start:calc(var(--sp-gap) * .6);border-block-start:1px dashed var(--c-line);font-size:.9375rem;color:var(--c-text-muted)}
[data-role="offerings"] [data-part="note"] b{display:block;font-family:var(--f-label);font-size:.6875rem;letter-spacing:.08em;text-transform:uppercase;color:var(--c-text)}
[data-role="offerings"] [data-part="meta"]{display:flex;flex-wrap:wrap;gap:.35rem 1rem;margin:0 calc(var(--sp-gap) * 1.25);padding-block-start:var(--sp-gap);border-block-start:1px solid var(--c-line);font-size:.875rem;color:var(--c-text-muted)}
[data-role="offerings"] [data-part="sample"]{padding:0 .5rem;border:1px dashed var(--c-line-strong);border-radius:var(--r-control);font-family:var(--f-label);font-size:.6875rem;letter-spacing:.08em;text-transform:uppercase}
[data-role="offerings"] [data-part="foot"]{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--sp-gap);padding:var(--sp-gap) calc(var(--sp-gap) * 1.25) calc(var(--sp-gap) * 1.25)}
[data-role="offerings"] [data-part="foot"] [data-part="price"]{padding:0}
@container (min-width:56rem){[data-role="offerings"][data-variant="split"] [data-part="inner"]{grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);align-items:start}[data-role="offerings"][data-variant="split"] [data-part="heading"]{position:sticky;inset-block-start:calc(var(--sp-gap) * 2)}}
/* The Service menu (LIVE-3856): a row of chips that jump to each section (not sticky: a site's own header is fixed there; the sections
   keep room for it), then ruled rows (name and line, price over the details, the row's
   own button). Two sections or more sit side by side on a wide page. */
[data-role="offerings"][data-variant="menu"] [data-part="jump"]{display:flex;flex-wrap:wrap;gap:.5rem}
[data-role="offerings"][data-variant="menu"] [data-part="jump"] a{flex:none;display:inline-flex;align-items:center;min-height:2.5rem;padding:.4rem 1rem;border:1px solid var(--c-line-strong);border-radius:var(--r-control);background:var(--c-canvas);color:inherit;font-family:var(--f-label);font-size:.8125rem;font-weight:600;letter-spacing:.02em;text-decoration:none;white-space:nowrap;transition:background var(--dur-fast) var(--ease),border-color var(--dur-fast) var(--ease)}
[data-role="offerings"][data-variant="menu"][data-tone="surface"] [data-part="jump"] a{background:var(--c-surface)}
[data-role="offerings"][data-variant="menu"][data-tone="band"] [data-part="jump"] a{background:transparent;border-color:currentColor}
[data-role="offerings"][data-variant="menu"] [data-part="jump"] a:hover{background:var(--c-accent-bg);border-color:var(--c-accent)}
[data-role="offerings"][data-variant="menu"] [data-part="groups"]{display:grid;gap:calc(var(--sp-gap) * 3) calc(var(--sp-gap) * 3.5);align-items:start}
@container (min-width:62rem){[data-role="offerings"][data-variant="menu"] [data-part="groups"]:has(> [data-part="group"]:nth-child(2)){grid-template-columns:repeat(2,minmax(0,1fr))}}
[data-role="offerings"][data-variant="menu"] [data-part="group"]{display:grid;gap:calc(var(--sp-gap) * .75);scroll-margin-block-start:8rem;min-width:0}
[data-role="offerings"][data-variant="menu"] [data-part="group-title"]{margin:0;padding-block-end:calc(var(--sp-gap) * .6);border-block-end:1px solid var(--c-line-strong);font-family:var(--f-display);font-weight:var(--w-display);letter-spacing:var(--track-display);text-transform:var(--case-heading);line-height:1.15;font-size:clamp(1.3rem,1.1rem + .8cqi,1.65rem)}
[data-role="offerings"][data-variant="menu"] [data-part="list"]{gap:0}
[data-role="offerings"][data-variant="menu"] [data-part="item"]{position:relative;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"text aside" "cta cta";column-gap:calc(var(--sp-gap) * 1.25);row-gap:calc(var(--sp-gap) * .6);align-items:start;padding-block:calc(var(--sp-gap) * 1.1);border-block-end:1px solid var(--c-line)}
[data-role="offerings"][data-variant="menu"] [data-part="item"][data-photo]{grid-template-columns:4.5rem minmax(0,1fr) auto;grid-template-areas:"media text aside" "media cta cta"}
[data-role="offerings"][data-variant="menu"] [data-part="media"]{grid-area:media;--rb-ratio:1/1;width:4.5rem;border-radius:var(--r-media);overflow:hidden}
[data-role="offerings"][data-variant="menu"] [data-part="text"]{grid-area:text;gap:.3rem}
[data-role="offerings"][data-variant="menu"] [data-part="name"]{font-size:1.125rem}
[data-role="offerings"][data-variant="menu"] [data-part="body"]{margin:0;font-size:.9375rem;color:var(--c-text-muted);text-wrap:pretty}
[data-role="offerings"][data-variant="menu"][data-tone="band"] [data-part="body"]{color:inherit;opacity:.8}
[data-role="offerings"][data-variant="menu"] [data-part="badge"]{position:static;justify-self:start;margin-block-end:.15rem}
[data-role="offerings"][data-variant="menu"] [data-part="aside"]{grid-area:aside;margin:0;display:grid;justify-items:end;gap:.25rem;text-align:end}
[data-role="offerings"][data-variant="menu"] [data-part="price"]{padding:0;font-family:var(--f-display);font-size:1.125rem;line-height:1.2;white-space:nowrap;font-variant-numeric:tabular-nums}
[data-role="offerings"][data-variant="menu"] [data-part="meta"]{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:.15rem .6rem;margin:0;padding:0;border:0;font-family:var(--f-label);font-size:.6875rem;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--c-text-subtle)}
[data-role="offerings"][data-variant="menu"][data-tone="band"] [data-part="meta"]{color:inherit;opacity:.7}
[data-role="offerings"][data-variant="menu"] [data-part="item"] > [data-part="cta"]{grid-area:cta;justify-self:start;position:relative;z-index:1;min-height:2.25rem;padding:.4rem .95rem;font-size:.8125rem}
@container (min-width:40rem){[data-role="offerings"][data-variant="menu"] [data-part="item"]:has(> [data-part="cta"]){grid-template-columns:minmax(0,1fr) auto auto;grid-template-areas:"text aside cta";align-items:center}[data-role="offerings"][data-variant="menu"] [data-part="item"][data-photo]:has(> [data-part="cta"]){grid-template-columns:4.5rem minmax(0,1fr) auto auto;grid-template-areas:"media text aside cta"}[data-role="offerings"][data-variant="menu"] [data-part="item"] > [data-part="cta"]{justify-self:end}}
@container (min-width:62rem){[data-role="offerings"][data-variant="menu"] [data-part="groups"]:has(> [data-part="group"]:nth-child(2)) [data-part="item"]:has(> [data-part="cta"]){grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"text aside" "text cta";align-items:start}[data-role="offerings"][data-variant="menu"] [data-part="groups"]:has(> [data-part="group"]:nth-child(2)) [data-part="item"][data-photo]:has(> [data-part="cta"]){grid-template-columns:4.5rem minmax(0,1fr) auto;grid-template-areas:"media text aside" "media text cta"}}
`

const GATHERINGS = `
[data-role="gatherings"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-gap)}
[data-role="gatherings"] [data-part="item"]{display:grid;grid-template-columns:auto 1fr;gap:calc(var(--sp-gap) * 1.25);align-items:center;padding:calc(var(--sp-gap) * 1.1)}
[data-role="gatherings"] [data-part="date"]{display:grid;place-items:center;align-content:center;min-width:3.75rem;padding:.55rem .5rem;border-radius:var(--r-control);background:var(--c-accent-bg);color:var(--c-accent-text);text-align:center;line-height:1.05}
[data-role="gatherings"] [data-part="date"] b{font-family:var(--f-label);font-size:.6875rem;letter-spacing:.14em;text-transform:uppercase}
[data-role="gatherings"] [data-part="date"] span{font-family:var(--f-display);font-weight:var(--w-display);font-size:1.75rem}
[data-role="gatherings"] [data-part="text"]{display:grid;gap:.2rem;min-width:0}
[data-role="gatherings"] [data-part="empty"]{margin:0;color:var(--c-text-muted)}
[data-role="gatherings"] [data-part="item"]:has([data-part="name"] a):hover{border-color:var(--c-accent);box-shadow:var(--shadow-lift)}
[data-role="gatherings"][data-variant="rows"] [data-part="list"]{gap:0;border-block-start:1px solid var(--c-line-strong)}
[data-role="gatherings"][data-variant="rows"] [data-part="item"]{background:transparent;border:0;border-radius:0;box-shadow:none;border-block-end:1px solid var(--c-line)}
[data-role="gatherings"][data-variant="cards"] [data-part="item"]{grid-template-columns:1fr;align-content:start;justify-items:start}
@container (min-width:40rem){[data-role="gatherings"][data-variant="cards"] [data-part="list"]{grid-template-columns:repeat(auto-fit,minmax(15rem,1fr))}}
[data-role="gatherings"][data-variant="agenda"] [data-part="side"]{display:grid;gap:calc(var(--sp-gap) * 1.25);min-width:0}
[data-role="gatherings"][data-variant="agenda"] [data-part="ribbon"]{list-style:none;margin:0;padding:0 0 calc(var(--sp-gap) * .6);display:flex;gap:calc(var(--sp-gap) * .6);overflow-x:auto;border-block-end:1px solid var(--c-line-strong)}
[data-role="gatherings"][data-variant="agenda"] [data-part="chip"]{flex:0 0 auto;display:grid;place-items:center;min-width:3.5rem;padding:.45rem .6rem;border-radius:var(--r-control);background:var(--c-accent-bg);color:var(--c-accent-text);line-height:1.05}
[data-role="gatherings"][data-variant="agenda"] [data-part="chip"] b{font-family:var(--f-label);font-size:.625rem;letter-spacing:.14em;text-transform:uppercase}
[data-role="gatherings"][data-variant="agenda"] [data-part="chip"] span{font-family:var(--f-display);font-weight:var(--w-display);font-size:1.25rem}
[data-role="gatherings"][data-variant="agenda"] [data-part="list"]{gap:0}
[data-role="gatherings"][data-variant="agenda"] [data-part="item"]{background:transparent;border:0;border-radius:0;box-shadow:none;border-block-end:1px solid var(--c-line)}
[data-role="gatherings"][data-variant="split"] [data-part="side"]{display:grid;gap:calc(var(--sp-gap) * 1.5);align-content:start;min-width:0}
@container (min-width:56rem){[data-role="gatherings"][data-variant="split"][data-media] [data-part="inner"]{grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);align-items:start}}
[data-role="gatherings"][data-variant="rows"] [data-part="item"]:has([data-part="name"] a){grid-template-columns:auto minmax(0,1fr) auto}
[data-role="gatherings"][data-variant="rows"] [data-part="item"]:has([data-part="name"] a)::after{content:"\\2192";font-size:1.25rem;line-height:1;color:var(--c-text-subtle);transition:transform .2s ease,color .2s ease}
[data-role="gatherings"][data-variant="rows"] [data-part="item"]:has([data-part="name"] a):hover::after{color:var(--c-accent-text);transform:translateX(3px)}
`

const MEMBERSHIP = `
[data-role="membership"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-gap)}
[data-role="membership"] [data-part="item"]{display:grid;gap:calc(var(--sp-gap) * .9);align-content:start;padding:calc(var(--sp-gap) * 1.6)}
[data-role="membership"] [data-part="item"][data-featured]{border-color:var(--c-accent);box-shadow:var(--shadow-lift)}
[data-role="membership"] [data-part="text"]{display:grid;gap:calc(var(--sp-gap) * .6);align-content:start;justify-items:start;min-width:0}
[data-role="membership"] [data-part="badge"]{justify-self:start;padding:.2rem .65rem;border-radius:var(--r-control);background:var(--c-accent);color:var(--c-on-accent);font-family:var(--f-label);font-size:.6875rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase}
[data-role="membership"] [data-part="price"]{font-size:2.25rem;line-height:1}
[data-role="membership"] [data-part="per"]{font-family:var(--f-label);font-size:.875rem;color:var(--c-text-subtle)}
[data-role="membership"] [data-part="features"]{list-style:none;margin:0;padding:0;display:grid;gap:.45rem;color:var(--c-text-muted);font-size:.9375rem}
[data-role="membership"] [data-part="features"] li{display:grid;grid-template-columns:auto 1fr;gap:.6rem}
[data-role="membership"] [data-part="features"] li::before{content:"";width:.5rem;height:.5rem;margin-block-start:.5rem;border-radius:var(--r-control);background:var(--c-accent)}
@container (min-width:44rem){[data-role="membership"][data-variant="tiers"] [data-part="list"]{grid-template-columns:repeat(auto-fit,minmax(15rem,1fr));align-items:stretch}}
[data-role="membership"][data-variant="table"] [data-part="list"]{gap:0;border-block-start:1px solid var(--c-line-strong)}
[data-role="membership"][data-variant="table"] [data-part="item"]{background:transparent;border:0;border-radius:0;box-shadow:none;border-block-end:1px solid var(--c-line)}
[data-role="membership"][data-variant="table"] [data-part="item"][data-featured]{background:var(--c-accent-bg)}
@container (min-width:48rem){[data-role="membership"][data-variant="table"] [data-part="item"]{grid-template-columns:minmax(0,1fr) minmax(0,1.3fr) auto;align-items:center;column-gap:calc(var(--sp-gap) * 2)}}
[data-role="membership"][data-variant="spotlight"] [data-part="item"][data-featured]{background:var(--c-band);color:var(--c-on-band);border-color:var(--c-band)}
[data-role="membership"][data-variant="spotlight"] [data-part="item"][data-featured] :is([data-part="body"],[data-part="features"],[data-part="per"],[data-part="price"]){color:inherit}
[data-role="membership"][data-variant="spotlight"] [data-part="item"][data-featured] [data-part="badge"]{background:var(--c-on-band);color:var(--c-band)}
[data-role="membership"][data-variant="spotlight"] [data-part="item"][data-featured] [data-part="cta"]{background:var(--c-on-band);border-color:var(--c-on-band);color:var(--c-band)}
@container (min-width:56rem){[data-role="membership"][data-variant="spotlight"] [data-part="list"]{grid-template-columns:minmax(0,1.3fr) minmax(0,.9fr);align-items:stretch}[data-role="membership"][data-variant="spotlight"] [data-part="item"][data-featured]{grid-row:span 3}}
[data-role="membership"] [data-part="item"]:has(> [data-part="features"]){grid-template-rows:auto 1fr auto}
[data-role="membership"] [data-part="item"] > [data-part="features"]{align-self:start}
[data-role="membership"][data-variant="spotlight"] [data-part="list"]:has(> [data-part="item"]:only-child){grid-template-columns:minmax(0,1fr)}
@container (min-width:48rem){[data-role="membership"][data-variant="spotlight"] [data-part="item"]:only-child:has(> [data-part="features"]){grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);grid-template-rows:auto 1fr;column-gap:calc(var(--sp-gap) * 3);align-items:start;padding:calc(var(--sp-gap) * 2.2)}[data-role="membership"][data-variant="spotlight"] [data-part="item"]:only-child:has(> [data-part="features"]) > [data-part="text"]:first-child{grid-column:1;grid-row:1}[data-role="membership"][data-variant="spotlight"] [data-part="item"]:only-child:has(> [data-part="features"]) > [data-part="features"]{grid-column:1;grid-row:2}[data-role="membership"][data-variant="spotlight"] [data-part="item"]:only-child:has(> [data-part="features"]) > [data-part="text"]:last-child{grid-column:2;grid-row:1 / span 2;align-self:end;justify-items:end;text-align:end}[data-role="membership"][data-variant="spotlight"] [data-part="item"]:only-child [data-part="name"]{font-size:clamp(1.5rem,1.1rem + 1.2cqi,2rem)}[data-role="membership"][data-variant="spotlight"] [data-part="item"]:only-child [data-part="price"]{font-size:2.75rem}}
`

const PROOF = `
[data-role="proof"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-gap)}
[data-role="proof"] [data-part="quote"]{margin:0;display:grid;gap:calc(var(--sp-gap) * 1.1);align-content:start}
[data-role="proof"] [data-part="quote"] blockquote{margin:0;font-family:var(--f-voice);font-style:italic;font-size:1.1875rem;line-height:1.45;text-wrap:pretty}
[data-role="proof"] [data-part="person"]{display:flex;align-items:center;gap:.75rem;min-width:0}
[data-role="proof"] [data-part="photo"]{width:2.75rem;height:2.75rem;flex:none;border-radius:var(--r-media);object-fit:cover;background:var(--c-sunken)}
[data-role="proof"] [data-part="who"]{display:grid;line-height:1.25}
[data-role="proof"] [data-part="who"] b{font-family:var(--f-label);font-weight:600}
[data-role="proof"] [data-part="rating"]{color:var(--c-accent-text);letter-spacing:.1em;font-size:.9375rem}
[data-role="proof"][data-variant="quote"] [data-part="list"]{gap:calc(var(--sp-gap) * 3)}
[data-role="proof"][data-variant="quote"] [data-part="item"]{max-width:52rem;margin-inline:auto;text-align:center}
[data-role="proof"][data-variant="quote"] [data-part="quote"]{justify-items:center}
[data-role="proof"][data-variant="quote"] blockquote{font-size:clamp(1.4rem,1rem + 2.2cqi,2.25rem);line-height:1.3}
[data-role="proof"][data-variant="wall"] [data-part="item"]{padding:calc(var(--sp-gap) * 1.5)}
@container (min-width:44rem){[data-role="proof"][data-variant="wall"] [data-part="list"]{display:block;columns:3 15rem;column-gap:var(--sp-gap)}[data-role="proof"][data-variant="wall"] [data-part="item"]{break-inside:avoid;margin-block-end:var(--sp-gap)}}
[data-role="proof"][data-variant="stats"] blockquote{font-size:clamp(1.25rem,1rem + 1.4cqi,1.75rem)}
[data-role="proof"] [data-part="stats"]{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-gap);align-content:start}
[data-role="proof"] [data-part="stat"]{display:grid;gap:.15rem;padding:calc(var(--sp-gap) * 1.1) 0;border-block-end:1px solid var(--c-line)}
[data-role="proof"] [data-part="stat"] b{font-family:var(--f-display);font-weight:var(--w-display);font-size:clamp(2rem,1.4rem + 2.5cqi,3rem);line-height:1;color:var(--c-accent-text)}
[data-role="proof"] [data-part="stat"] span{font-family:var(--f-label);font-size:.8125rem;color:var(--c-text-muted)}
@container (min-width:48rem){[data-role="proof"][data-variant="stats"] [data-part="inner"]{grid-template-columns:minmax(0,1.2fr) minmax(0,.8fr);align-items:start}[data-role="proof"][data-variant="stats"] [data-part="heading"]{grid-column:1/-1}}
`

const FAQ = `
[data-role="faq"] [data-part="list"]{display:grid;gap:0;border-block-start:1px solid var(--c-line-strong);min-width:0}
[data-role="faq"] [data-part="item"]{border-block-end:1px solid var(--c-line)}
[data-role="faq"] summary{display:flex;align-items:center;justify-content:space-between;gap:var(--sp-gap);padding:calc(var(--sp-gap) * 1.1) 0;cursor:pointer;list-style:none;font-family:var(--f-display);font-weight:var(--w-display);letter-spacing:var(--track-display);font-size:1.125rem;line-height:1.3}
[data-role="faq"] [data-part="question"]{min-width:0;text-wrap:pretty}
[data-role="faq"] summary::-webkit-details-marker{display:none}
[data-role="faq"] summary::after{content:"+";flex:none;display:grid;place-items:center;width:1.75rem;height:1.75rem;border:1px solid var(--c-line-strong);border-radius:var(--r-control);font-family:var(--f-label);font-weight:400;color:var(--c-accent-text);transition:transform var(--dur) var(--ease),background var(--dur-fast) var(--ease)}
[data-role="faq"] summary:hover::after{background:var(--c-accent-bg)}
[data-role="faq"] details[open] summary::after{transform:rotate(45deg)}
[data-role="faq"] [data-part="answer"]{margin:0;padding:0 0 calc(var(--sp-gap) * 1.25);color:var(--c-text-muted);max-width:var(--measure)}
@container (min-width:56rem){[data-role="faq"][data-variant="split"] [data-part="inner"]{grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);align-items:start}[data-role="faq"][data-variant="split"] [data-part="heading"]{position:sticky;inset-block-start:calc(var(--sp-gap) * 2)}}
[data-role="faq"][data-variant="stack"] [data-part="inner"]{max-width:48rem}
[data-role="faq"][data-variant="grid"] [data-part="list"]{border:0;gap:var(--sp-gap)}
[data-role="faq"][data-variant="grid"] [data-part="item"]{padding-inline:calc(var(--sp-gap) * 1.25);background:var(--c-surface);border:1px solid var(--c-line);border-radius:var(--r-card);box-shadow:var(--shadow-card)}
@container (min-width:48rem){[data-role="faq"][data-variant="grid"] [data-part="list"]{grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}}
`

const CTA = `
[data-role="cta"] [data-part="copy"]{display:grid;gap:calc(var(--sp-gap) * 1.1);min-width:0}
[data-role="cta"] [data-part="title"]{font-size:clamp(2rem,1.2rem + 3.8cqi,3.75rem)}
[data-role="cta"][data-variant="center"] [data-part="copy"]{justify-items:center;text-align:center;margin-inline:auto;max-width:44rem}
[data-role="cta"][data-variant="split"] [data-part="inner"]{align-items:center}
@container (min-width:48rem){[data-role="cta"][data-variant="split"] [data-part="inner"]{grid-template-columns:minmax(0,1.3fr) auto}}
[data-role="cta"][data-variant="band"]{background:var(--c-band);color:var(--c-on-band)}
[data-role="cta"][data-variant="band"] [data-part="inner"]{text-align:center;justify-items:center}
[data-role="cta"][data-variant="band"] [data-part="copy"]{justify-items:center}
[data-role="cta"][data-variant="band"] [data-part="eyebrow"],[data-role="cta"][data-variant="band"] [data-part="title"] em{color:inherit}
[data-role="cta"][data-variant="band"] [data-part="lead"]{color:inherit;opacity:.85}
[data-role="cta"][data-variant="band"] [data-part="cta"]{background:var(--c-on-band);border-color:var(--c-on-band);color:var(--c-band)}
[data-role="cta"][data-variant="band"] [data-part="cta"][data-kind="secondary"]{background:transparent;color:var(--c-on-band);border-color:var(--c-on-band)}
`

const STATEMENT = `
[data-role="statement"] [data-part="copy"]{display:grid;gap:calc(var(--sp-gap) * 1.1);min-width:0}
[data-role="statement"] [data-part="title"]{font-size:clamp(2rem,1.2rem + 4.4cqi,4.25rem)}
[data-role="statement"][data-variant="band"]{background:var(--c-band);color:var(--c-on-band)}
[data-role="statement"][data-variant="band"] [data-part="copy"]{justify-items:center;text-align:center;margin-inline:auto;max-width:52rem}
[data-role="statement"][data-variant="band"] [data-part="eyebrow"],[data-role="statement"][data-variant="band"] [data-part="title"] em{color:inherit}
[data-role="statement"][data-variant="band"] [data-part="lead"]{color:inherit;opacity:.85}
[data-role="statement"][data-variant="band"] [data-part="cta"]{background:var(--c-on-band);border-color:var(--c-on-band);color:var(--c-band)}
[data-role="statement"][data-variant="band"] [data-part="cta"][data-kind="secondary"]{background:transparent;color:var(--c-on-band);border-color:var(--c-on-band)}
[data-role="statement"][data-variant="pull"] [data-part="copy"]{max-width:56rem;padding-inline-start:calc(var(--sp-gap) * 2);border-inline-start:3px solid var(--c-accent)}
[data-role="statement"][data-variant="pull"] [data-part="title"]{font-family:var(--f-voice);font-style:italic;font-weight:400;text-transform:none;letter-spacing:0}
[data-role="statement"][data-variant="ticker"] [data-part="title"]{font-size:clamp(1.5rem,1.1rem + 2.4cqi,2.5rem)}
[data-role="statement"][data-variant="ticker"] [data-part="copy"]{justify-items:center;text-align:center;margin-inline:auto;max-width:44rem}
[data-role="statement"] [data-part="list"]{list-style:none;margin:0;padding:calc(var(--sp-gap) * 1.25) 0;display:flex;flex-wrap:wrap;justify-content:center;gap:calc(var(--sp-gap) * .75) calc(var(--sp-gap) * 1.5);border-block:1px solid var(--c-line-strong)}
[data-role="statement"] [data-part="list"] [data-part="item"]{display:inline-flex;align-items:center;gap:calc(var(--sp-gap) * 1.5);font-family:var(--f-label);font-size:.9375rem;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--c-text-muted)}
[data-role="statement"] [data-part="list"] [data-part="item"]:not(:last-child)::after{content:"";width:.4rem;height:.4rem;border-radius:var(--r-control);background:var(--c-accent)}
`

const LETTER = `
[data-role="letter"] [data-part="copy"]{display:grid;gap:calc(var(--sp-gap) * 1.5);min-width:0;align-items:center}
[data-role="letter"] [data-part="text"],[data-role="letter"] [data-part="side"]{display:grid;gap:calc(var(--sp-gap) * .9);min-width:0;align-content:center}
[data-role="letter"] [data-part="title"]{font-size:clamp(1.75rem,1.1rem + 3cqi,3rem)}
[data-role="letter"] [data-part="note"]{margin:0;font-family:var(--f-label);font-size:.8125rem;color:var(--c-text-subtle)}
[data-role="letter"][data-variant="card"] [data-part="copy"]{padding:calc(var(--sp-gap) * 2);text-align:center;justify-items:center;max-width:44rem;margin-inline:auto;width:100%}
[data-role="letter"][data-variant="card"] [data-part="text"],[data-role="letter"][data-variant="card"] [data-part="side"]{justify-items:center}
[data-role="letter"][data-variant="band"]{background:var(--c-band);color:var(--c-on-band)}
[data-role="letter"][data-variant="band"] [data-part="copy"]{text-align:center;justify-items:center;margin-inline:auto;max-width:44rem}
[data-role="letter"][data-variant="band"] [data-part="text"],[data-role="letter"][data-variant="band"] [data-part="side"]{justify-items:center}
[data-role="letter"][data-variant="band"] [data-part="eyebrow"],[data-role="letter"][data-variant="band"] [data-part="title"] em,[data-role="letter"][data-variant="band"] [data-part="note"]{color:inherit}
[data-role="letter"][data-variant="band"] [data-part="lead"]{color:inherit;opacity:.85}
[data-role="letter"][data-variant="band"] [data-part="cta"]{background:var(--c-on-band);border-color:var(--c-on-band);color:var(--c-band)}
@container (min-width:48rem){[data-role="letter"][data-variant="inline"] [data-part="copy"]{grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);column-gap:calc(var(--sp-gap) * 4)}[data-role="letter"][data-variant="inline"] [data-part="side"]{justify-items:start}}
[data-role="letter"][data-variant="inline"] [data-part="copy"]{border-block:1px solid var(--c-line-strong);padding-block:calc(var(--sp-gap) * 2)}
`

const CONTACT = `
[data-role="contact"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;gap:0;border-block-start:1px solid var(--c-line-strong)}
[data-role="contact"] [data-part="item"]{display:grid;gap:.2rem;padding:calc(var(--sp-gap) * 1.1) 0;border-block-end:1px solid var(--c-line)}
[data-role="contact"] [data-part="value"]{font-family:var(--f-display);font-weight:var(--w-display);font-size:1.25rem;line-height:1.3;overflow-wrap:anywhere}
[data-role="contact"] [data-part="value"] a{color:inherit;text-decoration:none;border-block-end:1px solid var(--c-line-strong)}
[data-role="contact"] [data-part="value"] a:hover{color:var(--c-accent-text);border-color:var(--c-accent)}
[data-role="contact"] [data-part="side"]{display:grid;gap:var(--sp-gap);align-content:start;min-width:0}
[data-role="contact"] [data-part="note"]{margin:0;font-family:var(--f-label);font-size:.8125rem;color:var(--c-text-subtle)}
@container (min-width:56rem){[data-role="contact"][data-variant="split"] [data-part="inner"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}}
[data-role="contact"][data-variant="card"] [data-part="side"]{padding:calc(var(--sp-gap) * 1.75)}
@container (min-width:56rem){[data-role="contact"][data-variant="card"] [data-part="inner"]{grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);align-items:center}}
[data-role="contact"][data-variant="center"] [data-part="side"]{max-width:36rem;width:100%;margin-inline:auto;text-align:center}
/* The forms (LIVE-2517): the Letter and Contact roles with their form switch on. */
[data-role] [data-part="form"]{display:grid;gap:var(--sp-gap);min-width:0;width:100%}
[data-role] [data-part="form"][data-form="letter"]{grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr));align-items:end}
@container (min-width:36rem){[data-role] [data-part="form"][data-form="contact"]{grid-template-columns:repeat(2,minmax(0,1fr))}}
[data-role] [data-part="form"] [data-wide]{grid-column:1/-1}
[data-role] [data-part="field"]{display:grid;gap:.5rem;min-width:0;text-align:start}
[data-role] [data-part="field"] [data-part="label"]{font-family:var(--f-label);font-size:.75rem;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:inherit}
[data-role] [data-part="input"]{width:100%;min-height:3rem;padding:.75rem 1rem;border:1px solid var(--c-line-strong);border-radius:var(--r-control);background:var(--c-raised);color:var(--c-text);font:inherit;font-size:1rem}
[data-role] textarea[data-part="input"]{resize:vertical;min-height:7rem}
[data-role] [data-part="input"]:focus-visible{outline:2px solid var(--c-focus);outline-offset:2px}
[data-role] [data-part="hp"]{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}
[data-role] button[data-part="cta"]:disabled{opacity:.7;cursor:default}
[data-role] [data-part="error"]{margin:0;color:var(--c-accent-text)}
[data-role] [data-part="done"]{margin:0;font-family:var(--f-label);font-weight:600}
[data-role="contact"] [data-part="copy"]{display:grid;gap:calc(var(--sp-gap) * 1.25);align-content:start;min-width:0}
[data-role="contact"] [data-part="side"][data-card]{padding:calc(var(--sp-gap) * 1.25)}
`

const STATS = `
[data-role="stats"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-gap)}
[data-role="stats"] [data-part="item"]{display:grid;gap:.2rem;align-content:start}
[data-role="stats"] [data-part="value"]{font-family:var(--f-display);font-weight:var(--w-display);letter-spacing:var(--track-display);font-size:clamp(2.25rem,1.5rem + 3.4cqi,3.75rem);line-height:1;color:var(--c-accent-text)}
[data-role="stats"] [data-part="label"]{font-family:var(--f-label);font-size:.9375rem;color:var(--c-text)}
@container (min-width:36rem){[data-role="stats"] [data-part="list"]{grid-template-columns:repeat(auto-fit,minmax(10rem,1fr))}}
[data-role="stats"][data-variant="row"] [data-part="item"]{padding-block-start:var(--sp-gap);border-block-start:2px solid var(--c-line-strong)}
[data-role="stats"][data-variant="cards"] [data-part="item"]{padding:calc(var(--sp-gap) * 1.5)}
[data-role="stats"][data-variant="band"]{background:var(--c-band);color:var(--c-on-band)}
[data-role="stats"][data-variant="band"] [data-part="item"]{text-align:center;justify-items:center}
[data-role="stats"][data-variant="band"] [data-part="value"],[data-role="stats"][data-variant="band"] [data-part="eyebrow"],[data-role="stats"][data-variant="band"] [data-part="title"] em{color:inherit}
[data-role="stats"][data-variant="band"] [data-part="label"]{color:inherit;opacity:.85}
[data-role="stats"][data-variant="band"] [data-part="meta"]{color:inherit;opacity:.7}
[data-role="stats"][data-variant="band"] [data-part="lead"]{color:inherit;opacity:.85}
[data-role="stats"][data-variant="bar"] [data-part="list"]{border-block:1px solid var(--c-line-strong);padding-block:calc(var(--sp-gap) * 1.25)}
[data-role="stats"][data-variant="bar"] [data-part="item"]{padding-inline:var(--sp-gap)}
@container (min-width:36rem){[data-role="stats"][data-variant="bar"] [data-part="item"]+[data-part="item"]{border-inline-start:1px solid var(--c-line)}}
`

const SHOP = `
[data-role="shop"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-gap)}
[data-role="shop"] [data-part="item"]{display:grid;gap:calc(var(--sp-gap) * .5);align-content:start}
[data-role="shop"] [data-part="text"]{display:grid;gap:.35rem;min-width:0;justify-items:start}
[data-role="shop"] [data-part="item"] [data-part="media"]{--rb-ratio:1/1}
[data-role="shop"] [data-part="badge"]{padding:.15rem .6rem;border-radius:var(--r-control);background:var(--c-accent);color:var(--c-on-accent);font-family:var(--f-label);font-size:.6875rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase}
[data-role="shop"] [data-part="price"]{color:var(--c-text-muted);font-size:1.0625rem}
[data-role="shop"][data-variant="grid"] [data-part="item"]{overflow:hidden;gap:0}
[data-role="shop"][data-variant="grid"] [data-part="media"],[data-role="shop"][data-variant="rail"] [data-part="media"]{border-radius:0;clip-path:none}
[data-role="shop"][data-variant="grid"] [data-part="text"],[data-role="shop"][data-variant="rail"] [data-part="text"]{padding:calc(var(--sp-gap) * 1.1) calc(var(--sp-gap) * 1.1) .25rem}
[data-role="shop"][data-variant="grid"] [data-part="price"],[data-role="shop"][data-variant="rail"] [data-part="price"]{padding:0 calc(var(--sp-gap) * 1.1) calc(var(--sp-gap) * 1.1)}
@container (min-width:36rem){[data-role="shop"][data-variant="grid"] [data-part="list"]{grid-template-columns:repeat(auto-fill,minmax(13rem,1fr))}}
[data-role="shop"][data-variant="rail"] [data-part="item"]{overflow:hidden;gap:0;flex:0 0 min(16rem,78%);scroll-snap-align:start}
[data-role="shop"][data-variant="rail"] [data-part="list"]{display:flex;overflow-x:auto;scroll-snap-type:x proximity;gap:var(--sp-gap);padding-block-end:calc(var(--sp-gap) * .75)}
/* The sorting list (the filters switch, LIVE-2517): category tabs on the left, the count and the price sort on the right. */
[data-role="shop"] [data-part="toolbar"]{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:end;gap:var(--sp-gap)}
[data-role="shop"] [data-part="tabs"]{display:flex;flex-wrap:wrap;gap:calc(var(--sp-gap) * 1.25)}
[data-role="shop"] [data-part="tab"]{min-height:2.75rem;padding:0;border:0;border-bottom:2px solid transparent;background:none;color:var(--c-text-muted);font-family:var(--f-label);font-size:.75rem;font-weight:600;letter-spacing:.12em;text-transform:uppercase;cursor:pointer}
[data-role="shop"] [data-part="tab"][aria-pressed="true"]{color:var(--c-text);border-bottom-color:var(--c-accent)}
[data-role="shop"] [data-part="sorter"]{display:flex;align-items:center;gap:1rem}
[data-role="shop"] [data-part="count"]{font-size:.8125rem;color:var(--c-text-muted);white-space:nowrap}
[data-role="shop"] [data-part="sorter"] [data-part="input"]{width:13.75rem}
[data-role="shop"] [data-part="meta"]{margin:0;font-size:.875rem;color:var(--c-text-muted)}
[data-role="shop"][data-variant="list"] [data-part="list"]{gap:0;border-block-start:1px solid var(--c-line-strong)}
[data-role="shop"][data-variant="list"] [data-part="item"]{grid-template-columns:1fr auto;align-items:center;gap:calc(var(--sp-gap) * 1.25);padding:calc(var(--sp-gap) * .9) 0;border-block-end:1px solid var(--c-line)}
[data-role="shop"][data-variant="list"] [data-part="item"]:has([data-part="media"]){grid-template-columns:4rem 1fr auto}
[data-role="shop"][data-variant="list"] [data-part="media"]{width:4rem}
[data-role="shop"] [data-part="media"][data-monogram]{display:grid;place-items:center;aspect-ratio:var(--rb-ratio,1/1);background:var(--c-accent-bg)}
[data-role="shop"] [data-part="mark"]{font-family:var(--f-display);font-weight:var(--w-display);font-size:2.75rem;line-height:1;letter-spacing:var(--track-display);color:var(--c-accent-text)}
[data-role="shop"] [data-part="maker"]{margin:0;font-family:var(--f-label);font-size:.75rem;letter-spacing:.08em;text-transform:uppercase;color:var(--c-text-subtle)}
[data-role="shop"] [data-part="go"]{font-family:var(--f-label);font-size:.8125rem;font-weight:600;letter-spacing:.04em;color:var(--c-accent-text)}
[data-role="shop"][data-variant="grid"] [data-part="go"],[data-role="shop"][data-variant="rail"] [data-part="go"]{padding:0 calc(var(--sp-gap) * 1.1) calc(var(--sp-gap) * 1.1)}
[data-role="shop"][data-variant="grid"] [data-part="item"]:has([data-part="go"]) [data-part="price"],[data-role="shop"][data-variant="rail"] [data-part="item"]:has([data-part="go"]) [data-part="price"]{padding-block-end:calc(var(--sp-gap) * .4)}
[data-role="shop"][data-variant="list"] [data-part="go"]{display:none}
[data-role="shop"][data-variant="list"] [data-part="mark"]{font-size:1.125rem}
`

const LIBRARY = `
[data-role="library"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-gap)}
[data-role="library"] [data-part="item"]{display:grid;align-content:start}
[data-role="library"] [data-part="text"]{display:grid;gap:.35rem;min-width:0;padding:calc(var(--sp-gap) * 1.1)}
[data-role="library"] [data-part="item"] [data-part="media"]{--rb-ratio:16/10;border-radius:0;clip-path:none}
[data-role="library"] [data-part="kind"]{font-family:var(--f-label);font-size:.6875rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--c-accent-text)}
[data-role="library"] [data-part="name"]{text-wrap:balance}
[data-role="library"] [data-part="body"]{margin:0;color:var(--c-text-muted);line-height:1.55;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
[data-role="library"][data-variant="grid"] [data-part="item"]{overflow:hidden}
@container (min-width:40rem){[data-role="library"][data-variant="grid"] [data-part="list"]{grid-template-columns:repeat(auto-fill,minmax(15rem,1fr))}}
[data-role="library"][data-variant="list"] [data-part="list"]{gap:0;border-block-start:1px solid var(--c-line-strong)}
[data-role="library"][data-variant="list"] [data-part="item"]{grid-template-columns:1fr;border-block-end:1px solid var(--c-line)}
[data-role="library"][data-variant="list"] [data-part="media"]{display:none}
[data-role="library"][data-variant="list"] [data-part="text"]{padding:calc(var(--sp-gap) * 1.1) 0}
[data-role="library"][data-variant="featured"] [data-part="item"]{overflow:hidden}
@container (min-width:48rem){[data-role="library"][data-variant="featured"] [data-part="list"]{grid-template-columns:minmax(0,1.4fr) minmax(0,1fr)}[data-role="library"][data-variant="featured"] [data-part="item"]:first-child{grid-row:span 3}[data-role="library"][data-variant="featured"] [data-part="item"]:not(:first-child) [data-part="media"]{display:none}}
[data-role="library"][data-variant="featured"] [data-part="item"]:first-child [data-part="name"]{font-size:1.75rem}
`

const PEOPLE = `
[data-role="people"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-gap)}
[data-role="people"] [data-part="item"]{display:grid;gap:calc(var(--sp-gap) * 1.1);align-content:start}
[data-role="people"] [data-part="text"]{display:grid;gap:.3rem;min-width:0;align-content:start}
[data-role="people"] [data-part="role"]{margin:0;font-family:var(--f-label);font-size:.8125rem;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--c-accent-text)}
[data-role="people"][data-variant="grid"] [data-part="item"]{overflow:hidden;gap:0}
[data-role="people"][data-variant="grid"] [data-part="media"]{border-radius:0;clip-path:none}
[data-role="people"][data-variant="grid"] [data-part="item"] [data-part="media"]{--rb-ratio:4/5}
[data-role="people"][data-variant="grid"] [data-part="text"]{padding:calc(var(--sp-gap) * 1.1)}
@container (min-width:36rem){[data-role="people"][data-variant="grid"] [data-part="list"]{grid-template-columns:repeat(auto-fill,minmax(13rem,1fr))}}
[data-role="people"][data-variant="founder"] [data-part="item"] [data-part="media"]{--rb-ratio:4/5}
[data-role="people"][data-variant="founder"] [data-part="name"]{font-size:clamp(1.5rem,1.1rem + 1.8cqi,2.25rem)}
[data-role="people"][data-variant="founder"] [data-part="body"]{font-size:1.0625rem;max-width:var(--measure)}
@container (min-width:48rem){[data-role="people"][data-variant="founder"] [data-part="item"]{grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);column-gap:calc(var(--sp-gap) * 4);align-items:center}}
[data-role="people"][data-variant="list"] [data-part="list"]{gap:0;border-block-start:1px solid var(--c-line-strong)}
[data-role="people"][data-variant="list"] [data-part="item"]{grid-template-columns:1fr;align-items:center;gap:calc(var(--sp-gap) * 1.25);padding:calc(var(--sp-gap) * 1.1) 0;border-block-end:1px solid var(--c-line)}
[data-role="people"][data-variant="list"] [data-part="item"]:has([data-part="media"]){grid-template-columns:4.5rem 1fr}
[data-role="people"][data-variant="list"] [data-part="item"] [data-part="media"]{--rb-ratio:1/1;border-radius:var(--r-media)}
@container (min-width:48rem){[data-role="people"][data-variant="grid"] [data-part="list"]:has(> [data-part="item"]:nth-child(2):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}[data-role="people"][data-variant="grid"] [data-part="list"]:has(> [data-part="item"]:nth-child(2):last-child) [data-part="item"]:has(> [data-part="media"]){grid-template-columns:minmax(0,.85fr) minmax(0,1fr);align-items:stretch;align-content:stretch}[data-role="people"][data-variant="grid"] [data-part="list"]:has(> [data-part="item"]:nth-child(2):last-child) [data-part="item"] > [data-part="media"]{--rb-ratio:auto;height:100%;min-height:16rem}[data-role="people"][data-variant="grid"] [data-part="list"]:has(> [data-part="item"]:nth-child(2):last-child) [data-part="text"]{align-content:center}}
`

const GALLERY = `
[data-role="gallery"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-gap)}
[data-role="gallery"] [data-part="item"]{display:grid;gap:.5rem;align-content:start}
[data-role="gallery"] [data-part="item"] [data-part="media"]{aspect-ratio:var(--rb-ratio,4/3)}
[data-role="gallery"] [data-part="caption"]{margin:0;font-family:var(--f-label);font-size:.8125rem;color:var(--c-text-muted)}
@container (min-width:36rem){[data-role="gallery"][data-variant="grid"] [data-part="list"]{grid-template-columns:repeat(auto-fill,minmax(14rem,1fr))}}
[data-role="gallery"][data-variant="mosaic"] [data-part="list"]{grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-flow:dense}
[data-role="gallery"][data-variant="mosaic"] [data-part="item"] [data-part="media"]{height:100%}
[data-role="gallery"][data-variant="mosaic"] [data-part="item"]:first-child{grid-column:span 2}
/* A mosaic never leaves a hole (LIVE-3908): the lead photo spans the first row, so an even count would strand the last photo
   alone in a half-empty row; it takes the whole row instead. On a wide screen the lead is two by two beside four, so four
   photos would leave a gap after the fourth: it takes the last two columns. */
[data-role="gallery"][data-variant="mosaic"] [data-part="list"]:has(> [data-part="item"]:last-child:nth-child(even)) > [data-part="item"]:last-child{grid-column:span 2}
[data-role="gallery"][data-variant="mosaic"] [data-part="list"]:has(> [data-part="item"]:last-child:nth-child(even)) > [data-part="item"]:last-child [data-part="media"]{--rb-ratio:8/3}
@container (min-width:44rem){[data-role="gallery"][data-variant="mosaic"] [data-part="list"]{grid-template-columns:repeat(4,minmax(0,1fr))}[data-role="gallery"][data-variant="mosaic"] [data-part="item"]:first-child{grid-column:span 2;grid-row:span 2}[data-role="gallery"][data-variant="mosaic"] [data-part="item"]:first-child [data-part="media"]{--rb-ratio:1/1}[data-role="gallery"][data-variant="mosaic"] [data-part="list"]{grid-auto-rows:1fr}[data-role="gallery"][data-variant="mosaic"] [data-part="item"]:not(:first-child){grid-template-rows:minmax(0,1fr) auto}[data-role="gallery"][data-variant="mosaic"] [data-part="item"]:not(:first-child) [data-part="media"]{aspect-ratio:auto;height:100%;min-height:9rem}}
[data-role="gallery"][data-variant="carousel"] [data-part="list"]{display:flex;overflow-x:auto;scroll-snap-type:x proximity;gap:var(--sp-gap);padding-block-end:calc(var(--sp-gap) * .75)}
[data-role="gallery"][data-variant="carousel"] [data-part="item"]{flex:0 0 min(22rem,82%);scroll-snap-align:start}
`

const CHAPTERS = `
[data-role="chapters"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-gap)}
[data-role="chapters"] [data-part="item"]{display:grid;align-content:start}
[data-role="chapters"] [data-part="text"]{display:grid;gap:.3rem;min-width:0}
[data-role="chapters"] [data-part="meta"]{font-weight:600;color:var(--c-accent-text)}
[data-role="chapters"][data-variant="grid"] [data-part="item"]{overflow:hidden}
[data-role="chapters"][data-variant="grid"] [data-part="text"]{padding:calc(var(--sp-gap) * 1.25)}
[data-role="chapters"][data-variant="grid"] [data-part="item"] [data-part="media"]{--rb-ratio:16/9;border-radius:0;clip-path:none}
@container (min-width:40rem){[data-role="chapters"][data-variant="grid"] [data-part="list"]{grid-template-columns:repeat(auto-fill,minmax(15rem,1fr))}}
[data-role="chapters"][data-variant="finder"] [data-part="list"]{display:flex;flex-wrap:wrap;gap:calc(var(--sp-gap) * .6)}
[data-role="chapters"][data-variant="finder"] [data-part="item"]{display:inline-flex;align-items:baseline;gap:.6rem;padding:.6rem 1.1rem;border:1px solid var(--c-line-strong);border-radius:var(--r-control);background:var(--c-surface)}
[data-role="chapters"][data-variant="finder"] [data-part="item"]:has(a):hover{border-color:var(--c-accent);background:var(--c-accent-bg)}
[data-role="chapters"][data-variant="finder"] [data-part="text"]{display:flex;align-items:baseline;flex-wrap:wrap;gap:.2rem .6rem}
[data-role="chapters"][data-variant="finder"] [data-part="name"]{font-size:1rem}
[data-role="chapters"][data-variant="finder"] [data-part="meta"]{font-size:.8125rem}
[data-role="chapters"][data-variant="finder"] [data-part="media"],[data-role="chapters"][data-variant="finder"] [data-part="body"]{display:none}
[data-role="chapters"][data-variant="list"] [data-part="list"]{gap:0;border-block-start:1px solid var(--c-line-strong)}
[data-role="chapters"][data-variant="list"] [data-part="item"]{padding:calc(var(--sp-gap) * 1.1) 0;border-block-end:1px solid var(--c-line)}
[data-role="chapters"][data-variant="list"] [data-part="media"]{display:none}
@container (min-width:44rem){[data-role="chapters"][data-variant="list"] [data-part="text"]{grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);column-gap:calc(var(--sp-gap) * 2);align-items:baseline}[data-role="chapters"][data-variant="list"] [data-part="meta"]{grid-column:1;grid-row:2}[data-role="chapters"][data-variant="list"] [data-part="body"]{grid-column:2;grid-row:1 / span 2}}
[data-role="chapters"][data-variant="timetable"] [data-part="list"]{gap:0;border-block-start:1px solid var(--c-line-strong)}
[data-role="chapters"][data-variant="timetable"] [data-part="item"]{display:grid;grid-template-columns:4rem 1fr;gap:var(--sp-gap);align-items:center;padding:calc(var(--sp-gap) * .9) 0;border-block-end:1px solid var(--c-line)}
[data-role="chapters"][data-variant="timetable"] [data-part="item"] [data-part="media"]{--rb-ratio:1/1;border-radius:var(--r-control);clip-path:none}
[data-role="chapters"][data-variant="timetable"] [data-part="item"]:not(:has([data-part="media"])) [data-part="text"]{grid-column:1 / -1}
@container (min-width:44rem){[data-role="chapters"][data-variant="timetable"] [data-part="text"]{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr) minmax(0,1.6fr);column-gap:calc(var(--sp-gap) * 1.5);align-items:baseline}[data-role="chapters"][data-variant="timetable"] [data-part="meta"]{grid-column:2;grid-row:1}[data-role="chapters"][data-variant="timetable"] [data-part="body"]{grid-column:3;grid-row:1}}
`

/** The shared chunk, then one chunk per role. Split so a test can prove each role reads only its declared tokens. */
const FIRSTVISIT = `
[data-role="firstvisit"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-gap)}
[data-role="firstvisit"] [data-part="item"]{display:grid;grid-template-columns:auto 1fr;gap:calc(var(--sp-gap) * 1.25);align-items:start}
[data-role="firstvisit"] [data-part="text"]{display:grid;gap:.3rem;min-width:0}
[data-role="firstvisit"][data-variant="thread"] [data-part="list"]{gap:0;border-inline-start:2px solid var(--c-line-strong);margin-inline-start:.75rem}
[data-role="firstvisit"][data-variant="thread"] [data-part="item"]{position:relative;padding:0 0 calc(var(--sp-gap) * 2) calc(var(--sp-gap) * 2.25);display:block}
[data-role="firstvisit"][data-variant="thread"] [data-part="item"]:last-child{padding-bottom:0}
[data-role="firstvisit"][data-variant="thread"] [data-part="index"]{position:absolute;inset-inline-start:0;inset-block-start:0;translate:calc(-50% - 1px) 0;display:grid;place-items:center;width:2rem;height:2rem;border-radius:var(--r-control);background:var(--c-accent);color:var(--c-on-accent);font-family:var(--f-label);font-style:normal;font-size:.9375rem;font-weight:700}
[data-role="firstvisit"][data-variant="grid"] [data-part="item"]{padding:calc(var(--sp-gap) * 1.5)}
@container (min-width:44rem){[data-role="firstvisit"][data-variant="grid"] [data-part="list"]{grid-template-columns:repeat(2,minmax(0,1fr))}}
`

const BOOKING = `
[data-role="booking"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-gap)}
[data-role="booking"] [data-part="item"]{display:grid;grid-template-columns:minmax(5rem,auto) 1fr auto;gap:calc(var(--sp-gap) * 1.25);align-items:center;padding:calc(var(--sp-gap) * 1.1) calc(var(--sp-gap) * 1.25)}
[data-role="booking"] [data-part="when"]{display:grid;gap:.1rem}
[data-role="booking"] [data-part="day"]{font-family:var(--f-display);font-weight:var(--w-display);font-size:1.125rem;color:var(--c-accent-text)}
[data-role="booking"] [data-part="time"]{font-family:var(--f-label);font-size:.8125rem;color:var(--c-text-subtle)}
[data-role="booking"] [data-part="text"]{display:grid;gap:.15rem;min-width:0}
[data-role="booking"] [data-part="go"]{font-size:1.25rem;color:var(--c-accent-text)}
[data-role="booking"] [data-part="item"][data-kind="package"]{grid-template-columns:1fr;align-items:start;align-content:start;gap:calc(var(--sp-gap) * .9)}
[data-role="booking"] [data-part="item"][data-kind="package"][data-featured]{border-color:var(--c-accent)}
[data-role="booking"] [data-part="item"][data-kind="package"] [data-part="text"]{gap:.5rem;justify-items:start}
[data-role="booking"] [data-part="badge"]{padding:.2rem .65rem;border-radius:var(--r-control);background:var(--c-accent);color:var(--c-on-accent);font-family:var(--f-label);font-size:.6875rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase}
[data-role="booking"] [data-part="includes"]{list-style:none;margin:0;padding:calc(var(--sp-gap) * .8) 0 0;display:grid;gap:.5rem;border-block-start:1px solid var(--c-line);font-size:.9375rem;color:var(--c-text-muted)}
[data-role="booking"] [data-part="include"]{position:relative;padding-inline-start:1.25rem}
[data-role="booking"] [data-part="include"]::before{content:"";position:absolute;inset-inline-start:0;inset-block-start:.55em;width:.4rem;height:.4rem;border-radius:50%;background:var(--c-accent)}
[data-role="booking"] [data-part="cost"]{display:flex;flex-wrap:wrap;align-items:baseline;gap:.35rem .75rem}
[data-role="booking"] [data-part="pricelabel"]{flex-basis:100%;font-family:var(--f-label);font-size:.6875rem;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--c-text-subtle)}
[data-role="booking"] [data-part="price"]{font-family:var(--f-display);font-weight:var(--w-display);font-size:2rem;line-height:1;color:var(--c-text)}
[data-role="booking"] [data-part="duration"]{font-family:var(--f-label);font-size:.8125rem;color:var(--c-text-subtle)}
[data-role="booking"] [data-part="item"][data-kind="package"] [data-part="go"]{justify-self:start;padding:.6rem 1.1rem;border-radius:var(--r-control);background:var(--c-accent);color:var(--c-on-accent);font-family:var(--f-label);font-size:.8125rem;font-weight:600;letter-spacing:.04em}
[data-role="booking"] [data-part="item"][data-kind="package"]:has([data-part="name"] a:hover) [data-part="go"]{background:var(--c-accent-hover)}
[data-role="booking"][data-variant="board"] [data-part="item"][data-kind="package"]{padding-block:calc(var(--sp-gap) * 1.4)}
[data-role="booking"][data-variant="board"] [data-part="list"]{gap:0;border-block-start:1px solid var(--c-line-strong)}
[data-role="booking"][data-variant="board"] [data-part="item"]{padding-inline:0;border-block-end:1px solid var(--c-line)}
@container (min-width:44rem){[data-role="booking"][data-variant="cards"] [data-part="list"]{grid-template-columns:repeat(auto-fit,minmax(16rem,1fr))}[data-role="booking"][data-variant="cards"] [data-part="item"]:not([data-kind="package"]){grid-template-columns:1fr auto;align-content:start}[data-role="booking"][data-variant="cards"] [data-part="when"]{grid-column:1 / -1}}
[data-role="booking"][data-variant="cards"] [data-part="item"][data-kind="package"]:has(> [data-part="includes"]){grid-template-rows:auto 1fr auto auto}
[data-role="booking"][data-variant="cards"] [data-part="item"][data-kind="package"] > [data-part="includes"]{align-self:start}
[data-role="booking"][data-variant="cards"] [data-part="item"][data-kind="package"]:not(:has(> [data-part="includes"])){grid-template-rows:1fr auto auto}
[data-role="booking"][data-variant="cards"] [data-part="item"][data-kind="package"]:not(:has(> [data-part="includes"])) > [data-part="text"]{align-self:start}
@container (min-width:44rem){[data-role="booking"][data-variant="cards"] [data-part="list"]:has(> [data-part="item"]:nth-child(4):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}}
`

const LOCATIONS = `
[data-role="locations"] [data-part="inner"]{align-items:center}
[data-role="locations"] [data-part="copy"]{display:grid;gap:calc(var(--sp-gap) * 1.25);min-width:0}
[data-role="locations"] [data-part="address"]{font-style:normal;font-family:var(--f-display);font-weight:var(--w-display);font-size:1.375rem;line-height:1.3}
[data-role="locations"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;gap:0;border-block-start:1px solid var(--c-line-strong)}
[data-role="locations"] [data-part="item"]{display:grid;grid-template-columns:minmax(5rem,9rem) 1fr;gap:var(--sp-gap);padding:.7rem 0;border-block-end:1px solid var(--c-line)}
[data-role="locations"] [data-part="value"]{color:var(--c-text);white-space:pre-line}
[data-role="locations"] [data-part="note"]{margin:0;color:var(--c-text-muted)}
[data-role="locations"][data-variant="card"] [data-part="copy"]{padding:calc(var(--sp-gap) * 1.75);background:var(--c-surface);border:1px solid var(--c-line);border-radius:var(--r-card);box-shadow:var(--shadow-card)}
@container (min-width:56rem){[data-role="locations"][data-variant="split"][data-media] [data-part="inner"]{grid-template-columns:1fr 1fr;gap:calc(var(--sp-gap) * 4)}}
`

const BUSINESS = `
[data-role="business"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-gap)}
[data-role="business"] [data-part="item"]{display:grid;gap:.3rem;align-content:start}
[data-role="business"][data-variant="list"] [data-part="list"]{gap:0;border-block-start:1px solid var(--c-line-strong)}
[data-role="business"][data-variant="list"] [data-part="item"]{padding:calc(var(--sp-gap) * 1.1) 0;border-block-end:1px solid var(--c-line)}
@container (min-width:44rem){[data-role="business"][data-variant="list"] [data-part="item"]{grid-template-columns:minmax(0,1fr) minmax(0,1.6fr);column-gap:calc(var(--sp-gap) * 2);align-items:baseline}[data-role="business"][data-variant="grid"] [data-part="list"]{grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))}}
[data-role="business"][data-variant="grid"] [data-part="item"]{padding:calc(var(--sp-gap) * 1.5)}
`

const GIVE = `
[data-role="give"] [data-part="copy"]{display:grid;gap:calc(var(--sp-gap) * 1.1);min-width:0;max-width:var(--measure)}
[data-role="give"] [data-part="title"]{font-size:clamp(2rem,1.2rem + 3.2cqi,3.25rem)}
[data-role="give"] [data-part="actions"]{display:grid;gap:var(--sp-gap);justify-items:start}
[data-role="give"] [data-part="amounts"]{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:calc(var(--sp-gap) * .6)}
[data-role="give"] [data-part="amount"]{display:inline-flex;align-items:center;justify-content:center;min-height:2.75rem;min-width:4.5rem;padding:.6rem 1.1rem;border:1px solid var(--c-line-strong);border-radius:var(--r-control);background:var(--c-surface);color:var(--c-text);font-family:var(--f-label);font-weight:600;text-decoration:none;transition:border-color var(--dur-fast) var(--ease),background var(--dur-fast) var(--ease)}
[data-role="give"] [data-part="amount"]:hover{border-color:var(--c-accent);background:var(--c-accent-bg);color:var(--c-accent-text)}
[data-role="give"] [data-part="amount"]:focus-visible{outline:2px solid var(--c-focus);outline-offset:2px}
[data-role="give"][data-variant="card"] [data-part="inner"]{max-width:48rem;padding:calc(var(--sp-gap) * 2.5);border:1px solid var(--c-line);border-radius:var(--r-card);background:var(--c-raised);box-shadow:var(--shadow-card);justify-items:center;text-align:center}
[data-role="give"][data-variant="card"] [data-part="copy"],[data-role="give"][data-variant="card"] [data-part="actions"]{justify-items:center}
[data-role="give"][data-variant="card"] [data-part="amounts"]{justify-content:center}
[data-role="give"][data-variant="split"] [data-part="inner"]{align-items:center}
@container (min-width:48rem){[data-role="give"][data-variant="split"] [data-part="inner"]{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr)}}
[data-role="give"][data-variant="band"]{background:var(--c-band);color:var(--c-on-band)}
[data-role="give"][data-variant="band"] [data-part="inner"]{text-align:center;justify-items:center}
[data-role="give"][data-variant="band"] [data-part="copy"],[data-role="give"][data-variant="band"] [data-part="actions"]{justify-items:center}
[data-role="give"][data-variant="band"] [data-part="amounts"]{justify-content:center}
[data-role="give"][data-variant="band"] [data-part="eyebrow"],[data-role="give"][data-variant="band"] [data-part="title"] em{color:inherit}
[data-role="give"][data-variant="band"] [data-part="lead"]{color:inherit;opacity:.85}
[data-role="give"][data-variant="band"] [data-part="amount"]{background:transparent;border-color:var(--c-on-band);color:var(--c-on-band)}
[data-role="give"][data-variant="band"] [data-part="cta"]{background:var(--c-on-band);border-color:var(--c-on-band);color:var(--c-band)}
`

const RECORDING = `
[data-role="recording"] [data-part="player"]{min-width:0;width:100%;overflow:hidden;border:1px solid var(--c-line);border-radius:var(--r-card);background:var(--c-surface);color:var(--c-text);box-shadow:var(--shadow-card)}
[data-role="recording"] [data-part="notice"]{margin:0;display:grid;gap:calc(var(--sp-gap) * .4);justify-items:center;text-align:center;padding:calc(var(--sp-gap) * 2);font-family:var(--f-label);color:var(--c-text-muted)}
[data-role="recording"] [data-part="notice"] strong{font-family:var(--f-display);font-weight:var(--w-display);color:var(--c-text)}
[data-role="recording"][data-variant="card"] [data-part="inner"]{max-width:48rem;justify-items:center}
[data-role="recording"][data-variant="card"] [data-part="heading"]{text-align:center;justify-items:center;margin-inline:auto}
[data-role="recording"][data-variant="split"] [data-part="inner"]{align-items:center}
@container (min-width:48rem){[data-role="recording"][data-variant="split"] [data-part="inner"]{grid-template-columns:minmax(0,1fr) minmax(0,1.3fr)}}
[data-role="recording"][data-variant="band"]{background:var(--c-band);color:var(--c-on-band)}
[data-role="recording"][data-variant="band"] [data-part="inner"]{max-width:56rem;justify-items:center}
[data-role="recording"][data-variant="band"] [data-part="heading"]{text-align:center;justify-items:center;margin-inline:auto}
[data-role="recording"][data-variant="band"] [data-part="eyebrow"],[data-role="recording"][data-variant="band"] [data-part="title"] em{color:inherit}
[data-role="recording"][data-variant="band"] [data-part="lead"]{color:inherit;opacity:.85}
[data-role="recording"][data-variant="band"] [data-part="player"]{border-color:var(--c-on-band)}
`

const STORY = `
[data-role="story"] [data-part="inner"]{align-items:center}
[data-role="story"] [data-part="copy"]{display:grid;gap:calc(var(--sp-gap) * 1.5);min-width:0}
[data-role="story"] [data-part="lines"]{display:grid;gap:var(--sp-gap);max-width:var(--measure)}
[data-role="story"] [data-part="quote"]{margin:0;padding-inline-start:calc(var(--sp-gap) * 1.25);border-inline-start:3px solid var(--c-accent);font-family:var(--f-voice);font-style:italic;font-size:1.375rem;line-height:1.35;max-width:var(--measure)}
[data-role="story"][data-variant="center"] [data-part="copy"]{justify-items:center;text-align:center;margin-inline:auto}
[data-role="story"][data-variant="center"] [data-part="quote"]{border-inline-start:0;padding-inline-start:0}
/* LIVE-3164: a round portrait beside the words, a caption under the photo, and a ruled note under the story (exploratory = not a claim). */
[data-role="story"] [data-part="portrait"]{width:4rem;height:4rem;border-radius:50%;object-fit:cover}
[data-role="story"] [data-part="figure"]{display:grid;gap:.6rem;margin:0;min-width:0}
[data-role="story"] [data-part="caption"]{font-size:.875rem;color:var(--c-text-muted)}
[data-role="story"] [data-part="note"]{display:grid;gap:.35rem;margin:0;padding-block-start:var(--sp-gap);border-block-start:1px solid var(--c-line);color:var(--c-text-muted);max-width:var(--measure)}
[data-role="story"] [data-part="note"] b{font-family:var(--f-label);font-size:.6875rem;letter-spacing:.08em;text-transform:uppercase;color:var(--c-text)}
[data-role="story"] [data-part="note"][data-tone="exploratory"]{border-block-start-style:dashed;border-block-start-color:var(--c-info)}
@container (min-width:56rem){[data-role="story"][data-variant="split"][data-media] [data-part="inner"]{grid-template-columns:1.1fr .9fr;gap:calc(var(--sp-gap) * 4)}[data-role="story"][data-variant="split"][data-media][data-flip] [data-part="inner"]{grid-template-columns:.9fr 1.1fr}[data-role="story"][data-variant="split"][data-flip] [data-part="copy"]{order:2}}
`


export const ROLE_CSS_CHUNKS: Readonly<Record<string, string>> = { base: BASE, hero: HERO, steps: STEPS, offerings: OFFERINGS, gatherings: GATHERINGS, membership: MEMBERSHIP, proof: PROOF, faq: FAQ, cta: CTA, statement: STATEMENT, letter: LETTER, contact: CONTACT, stats: STATS, shop: SHOP, library: LIBRARY, people: PEOPLE, gallery: GALLERY, chapters: CHAPTERS, firstvisit: FIRSTVISIT, booking: BOOKING, locations: LOCATIONS, business: BUSINESS, story: STORY, recording: RECORDING, give: GIVE }

/** Editor theme id to the contract theme whose mapping it wears. */
const CONTRACT_OF: Partial<Record<WebsiteTheme, ContractThemeId>> = {
  DAWN: 'frequency', Menswork: 'bold', Wildheart: 'wildheart', Network: 'network', NetworkKit: 'network-kit', Temple: 'temple', TempleKit: 'temple-kit', Midnight: 'midnight', Designer: 'designer', FreeHuman: 'free-human', Services: 'services', NewWorld: 'new-world', CyberWitch: 'cyberwitch', Mindless: 'mindless', AidenTyack: 'aiden-tyack', DanielTyack: 'daniel-tyack', CopperArmory: 'copper-armory', JackUpTheVibe: 'jack-up-the-vibe', Travel: 'travel', Meld: 'meld', CoWork: 'cowork', HeartsOnFire: 'hearts-on-fire', CelestialTable: 'celestial-table', Shear: 'shear', Boutique: 'boutique', Celestial: 'celestial', Craftsman: 'craftsman', Alloy: 'alloy',
}

// Services applies its type voice to shared headings as well as its own blocks.
const SERVICES_ROLE_VOICES = `
[data-house-theme="services"][data-type="quiet"] [data-role] [data-part="title"]{font-weight:600;letter-spacing:-.03em;text-transform:none}
[data-house-theme="services"][data-type="editorial"] [data-role] [data-part="title"]{font-family:var(--sv-font-accent,var(--f-display));font-weight:500;letter-spacing:-.02em;text-transform:none}
`

/** The contract theme an editor theme wears (Frequency's mapping when it has none of its own). The infographic sheet
 *  (components/sites/infographics-css.ts) reads the same mapping. */
export function contractThemeOf(theme: WebsiteTheme): ContractThemeId {
  return CONTRACT_OF[theme] ?? CONTRACT_THEME_IDS[0]
}

/** The sheet for a page that carries role blocks: the active theme's contract mapping, then the structure. */
export function roleBlocksCss(theme: WebsiteTheme): string {
  const id = contractThemeOf(theme)
  return `${coreTokensCss(id)}\n${Object.values(ROLE_CSS_CHUNKS).join('')}${id === 'services' ? SERVICES_ROLE_VOICES : ''}`
}

/** Does a page document carry a role block anywhere (nested slots included)? */
export function docHasRoleBlocks(doc: unknown): boolean {
  return /"type":"Role[A-Z]/.test(JSON.stringify(doc ?? null))
}
