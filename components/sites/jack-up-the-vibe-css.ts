import { JUV_ACCENT_CSS, JUV_DIALS_CSS, JUV_TOKENS_CSS } from '@/lib/theme/jack-up-the-vibe'

// THE JACK UP THE VIBE SKIN (design: the Claude Design handoff "Jack Up the Vibe Design System", tokens/components.css, readme.md §4
// and ui_kits/website). PRIVATE to the Space `jack-up-the-vibe` (PRIVATE_THEME_SITES). Scoped under
// [data-house-theme="jack-up-the-vibe"], so every house section and role block keeps its markup and content; values come only from the
// token block (lib/theme/jack-up-the-vibe.ts), never raw. It layers after the house sheets (components/sites/site-chrome.tsx): the
// site's own colour names (--color-*) re-pointed at paper, ink and the fork, then the page chrome, then the role blocks.
//
// The look, in the design's words: a tuner's field notes. Warm paper with grain on every surface; a sturdy serif (Young Serif) for
// headlines in sentence case, one soft phrase in Source Serif 4 italic; Questrial for the interface; Source Serif 4 for reading; Orbitron
// 700 uppercase for labels, buttons, eyebrows and readouts. LINES, NOT BOXES: sections are numbered notes, a narrow ruled rail (the
// number and the eyebrow under an ink rule) beside a wide column held to a reading measure; earth hairlines between rows. Pills for
// buttons and tags, 24px for cards and sheets (the business card's corner), square fields on a single ruled line. Depth in three levels:
// recessed bands (hero, page intro, grounded and night sections, footer) take the inset shadow; resting paper takes the small shadow;
// raised sheets (lists, questions, steps, forms, the picker, the header bar) the medium one. Shadows are brown, never grey.
//
// Surfaces run page → grounded (alternate) → night (once per page, the quote or the steps) → earth (hero and footer). The emblem is the
// hero: shown large with fine amber ripples and one slow amber ring. Primary buttons are ink and turn blue on hover; the accent button is
// the fork yellow with the strike dot that rings on hover (one per view). Focus is a 2px blue outline with the amber glow (amber on
// dark). Motion: 120ms hover and press, 220ms toggles, everything off under reduced motion.
//
// Theme fence: this sheet only reaches the stand-alone render (ADR-1906).

const A = '[data-house-theme="jack-up-the-vibe"]'
const NIGHT = '[data-house-theme="jack-up-the-vibe"][data-th="night"]'
const LABEL = 'font-family:var(--juv-font-display);font-weight:700;font-size:var(--juv-type-xs);letter-spacing:var(--juv-tracking-label);text-transform:uppercase'
const READOUT = 'font-family:var(--juv-font-display);font-weight:500;font-size:var(--juv-type-xs);letter-spacing:var(--juv-tracking-label);font-variant-numeric:tabular-nums'
const HEADING = 'font-family:var(--juv-font-heading);font-weight:400;font-style:normal;letter-spacing:var(--juv-tracking-heading);text-transform:none;text-wrap:balance'
const EASE = 'var(--juv-ease)'
/** Fine concentric lines leaving a point (the design's ripple), `step` px apart, reaching `reach` of the box. */
const ripple = (at: string, step: number, _reach?: string) => `repeating-radial-gradient(circle at ${at},transparent 0 ${step - 1.5}px,currentColor ${step - 1.5}px ${step}px)`
const rippleMask = (at: string, reach: string) => `-webkit-mask:radial-gradient(circle ${reach} at ${at},currentColor 0,transparent 100%);mask:radial-gradient(circle ${reach} at ${at},currentColor 0,transparent 100%)`

/** A recessed band on dark: the earth (hero, footer) or the night teal; the ground and ink names flip inside it. */
const ON_DARK = `--juv-text:var(--juv-on-dark);--juv-text-2:var(--juv-on-dark-soft);--juv-text-muted:var(--juv-on-dark-muted);--juv-text-earth:var(--juv-on-dark-muted);--juv-line:color-mix(in srgb,var(--juv-paper-50) 20%,transparent);--juv-line-faint:color-mix(in srgb,var(--juv-paper-50) 16%,transparent);--juv-line-strong:color-mix(in srgb,var(--juv-paper-50) 45%,transparent);--juv-link:var(--juv-glow-soft);--juv-link-hover:var(--juv-on-dark);--juv-accent-text:var(--juv-glow-soft);--juv-focus:var(--juv-focus-on-dark);--juv-field-line:color-mix(in srgb,var(--juv-paper-50) 40%,transparent);--juv-paper-grain:var(--juv-grain-light);--juv-action:var(--juv-on-dark);--juv-action-hover:var(--juv-amber-100);--juv-on-action:var(--juv-ink-900);color:var(--juv-on-dark)`
const EARTH_BAND = `${ON_DARK};background-color:var(--juv-earth);background-image:var(--juv-grain-light);box-shadow:var(--juv-shadow-inset-dark)`
const NIGHT_BAND = `${ON_DARK};background-color:var(--juv-night);background-image:var(--juv-grain-light);box-shadow:var(--juv-shadow-inset-dark)`
const GROUNDED = 'background-color:var(--juv-grounded);background-image:var(--juv-paper-grain);box-shadow:var(--juv-shadow-inset)'
const SHEET = 'background-color:var(--juv-surface);background-image:var(--juv-paper-grain);border:1px solid var(--juv-line);border-radius:var(--juv-r-lg);box-shadow:var(--juv-depth-md)'
const PAPER = 'background-color:var(--juv-surface);background-image:var(--juv-paper-grain);border:1px solid var(--juv-line);border-radius:var(--juv-r-lg);box-shadow:var(--juv-depth-sm)'

/** One selector per role for its items, each starting at the theme root (no :is(), so the fence test reads every selector). */
const each = (roles: string[], tail: string) => roles.map((r) => `${A} [data-role="${r}"]${tail}`).join(',')
/** The roles drawn as numbered notes: a ruled rail beside the column. Hero, CTA and the statement band open or close a page instead. */
const RAILED = ['steps', 'offerings', 'gatherings', 'membership', 'proof', 'faq', 'story', 'people', 'gallery', 'library', 'chapters', 'stats', 'firstvisit', 'booking', 'locations', 'business', 'contact', 'shop', 'statement', 'letter']
/** The roles whose content wants the whole container (session cards, photo sets, product grids): the rail runs across the top. */
const WIDE = ['offerings', 'gallery', 'shop', 'membership', 'chapters', 'library']

/* The section number. Each role block is its own size container, and a size container scopes CSS counters, so the counter alone would
 * read 01 in every section. On a website page the sections are siblings (.site-doc-section): the n-th one that carries a numbered
 * eyebrow (the hero and the closing call are not numbered) sets --juv-n, and the counter stays as the fallback elsewhere. */
const NUMBERED = '.site-doc-section:has([data-role]:not([data-role="hero"]):not([data-role="cta"]) [data-part="eyebrow"])'
const SECTION_NUMBERS = Array.from({ length: 24 }, (_, i) => `${A} .site-doc-section:nth-child(${i + 1} of ${NUMBERED}){--juv-n:"${String(i + 1).padStart(2, '0')}"}`).join('\n')

export const JUV_CSS = `${JUV_TOKENS_CSS}${JUV_DIALS_CSS}${JUV_ACCENT_CSS}
${A}{color-scheme:light;--color-canvas:var(--juv-canvas);--color-surface:var(--juv-surface);--color-surface-post:var(--juv-surface);--color-surface-elevated:var(--juv-raised);--color-surface-hover:var(--juv-sunken);--color-border:var(--juv-line);--color-border-strong:var(--juv-line-strong);--color-text:var(--juv-text);--color-text-muted:var(--juv-text-2);--color-text-subtle:var(--juv-text-muted);--color-focus-ring:var(--juv-focus);--color-success:var(--juv-success);--color-warning:var(--juv-warning);--color-danger:var(--juv-danger);--color-info:var(--juv-info);--color-ink:var(--juv-earth);--color-on-ink:var(--juv-on-dark);--color-on-ink-muted:var(--juv-on-dark-muted);--font-display:var(--juv-font-heading);--font-body:var(--juv-font-body);--font-label:var(--juv-font-display);--radius-control:var(--juv-r-pill);--radius-card:var(--juv-r-lg);--radius-cover:var(--juv-r-md);--radius-media:var(--juv-r-md);--space-section:var(--juv-section-y);--space-gutter:var(--juv-gutter);--motion-fast:var(--juv-dur-fast);--motion-base:var(--juv-dur);--ease-out:var(--juv-ease);--hs-serif:var(--juv-font-heading)}
${NIGHT}{color-scheme:dark}
${A}{position:relative;font-family:var(--juv-font-body);font-size:var(--juv-type-md);line-height:var(--juv-leading-body);background-color:var(--juv-canvas);background-image:var(--juv-paper-grain);color:var(--juv-text);-webkit-font-smoothing:antialiased;counter-reset:juv-section}
${A} .hs-root{background:transparent;color:var(--juv-text)}
${A} ::selection{background:var(--juv-accent);color:var(--juv-on-accent)}
${A} a{color:var(--juv-link);text-decoration-color:var(--juv-glow);text-decoration-thickness:2px;text-underline-offset:3px;transition:color var(--juv-dur-fast) ${EASE}}
${A} a:hover{color:var(--juv-link-hover)}
${A} :focus-visible{outline:2px solid var(--juv-focus);outline-offset:2px;box-shadow:var(--juv-shadow-glow)}
/* Headlines: Young Serif in sentence case; the one soft phrase (em) in Source Serif 4 italic. */
${A} .hs-h1,${A} .hs-h2,${A} h1,${A} h2,${A} h3{${HEADING};color:var(--juv-text)}
${A} .hs-h1 em,${A} .hs-h2 em,${A} h1 em,${A} h2 em,${A} h3 em{font-family:var(--juv-font-serif);font-style:italic;font-weight:400;letter-spacing:0;color:inherit}
${A} .hs-eyebrow,${A} .hs-label,${A} .hs-badge{${LABEL};color:var(--juv-text-earth)}
${A} .hs-btn,${A} .hs-btn-primary,${A} .hs-btn-dark{${LABEL};height:var(--juv-control-md);padding:0 22px;border-radius:var(--juv-r-pill)}
/* THE PAGE. Every section runs edge to edge, as the design's do: the house page column and its gaps step aside, and each role block
 * keeps its words in the design's 1080px container with the gutter. */
${A}[data-house-site] .mw-page{padding-bottom:0}
${A} .mw-wrap.mw-other{max-width:none;padding:0}
${A} .mw-other>div{padding-block:0;margin:0}
${A} .mw-other>div>*{margin-block:0}
${A} [id]{scroll-margin-top:96px}
/* THE HEADER (components/content/SiteHeader): a sticky full-width bar on paper with grain, an earth hairline and the bar shadow; the
 * emblem and the wordmark on the left, the page links on the right (each underlined in amber from the left on hover and on the current
 * page), then one yellow Book button. Under 760px the links fold behind the Menu button. */
${A} .hs-header{position:sticky;top:0;padding:0;animation:none;opacity:1;transform:none;z-index:50}
${A} .hs-header[data-hidden]{opacity:1;transform:none;pointer-events:auto}
${A} .hs-pill{max-width:none;margin:0;padding:14px var(--juv-gutter-wide);column-gap:24px;border-radius:0;background-color:var(--juv-surface);background-image:var(--juv-paper-grain);-webkit-backdrop-filter:none;backdrop-filter:none;border-bottom:1px solid var(--juv-line);box-shadow:var(--juv-shadow-bar);animation:none;overflow:visible}
${A} .hs-header .hs-brand{padding-left:0;gap:10px;color:var(--juv-text);text-decoration:none}
${A} .hs-nav{-webkit-mask-image:none;mask-image:none;justify-self:end}
${A} .hs-nav-track{gap:4px 30px;margin:0;padding:0;font-family:var(--juv-font-body);font-size:var(--juv-type-ui);font-weight:400}
${A} .hs-nav a,${A} .hs-nav-mega{position:relative;padding:10px 0;border-radius:0;background:linear-gradient(var(--juv-glow),var(--juv-glow)) 0 100%/0 3px no-repeat;color:var(--juv-text-2);text-decoration:none;transition:color var(--juv-dur-fast) ${EASE},background-size var(--juv-dur) ${EASE}}
${A} .hs-nav a:hover,${A} .hs-nav-mega:hover,${A} .hs-nav-mega[aria-expanded="true"]{background-color:transparent;background-size:100% 3px;color:var(--juv-text)}
${A} .hs-nav a[aria-current="page"]{background-size:100% 3px;color:var(--juv-text)}
${A} .hs-nav a:focus-visible{outline-offset:4px;border-radius:2px;box-shadow:none}
${A} .hs-header .hs-btn-dark{margin-left:10px;padding:0 24px 0 20px;gap:10px;background:var(--juv-accent);color:var(--juv-on-accent);border:var(--juv-border-w) solid var(--juv-accent-deep);box-shadow:var(--juv-depth-sm);transition:transform var(--juv-dur-fast) ${EASE},background var(--juv-dur) ${EASE},box-shadow var(--juv-dur) ${EASE}}
${A} .hs-header .hs-btn-dark::before{content:"";flex:none;width:8px;height:8px;border-radius:50%;background:currentColor}
${A} .hs-header .hs-btn-dark:hover{background:var(--juv-accent-hover);color:var(--juv-on-accent);transform:translateY(-1px);box-shadow:var(--juv-depth-md)}
${A} .hs-header .hs-btn-dark:hover::before{animation:juv-strike .9s ${EASE} infinite}
${A} .hs-header .hs-btn-dark:active{transform:scale(.98);box-shadow:none}
${A} .hs-menu-button{background:transparent;border:var(--juv-border-w) solid var(--juv-line-strong);color:var(--juv-text)}
${A} .hs-menu-panel,${A} .hs-mega-panel{left:0;right:0;top:100%;max-width:none;border-radius:0 0 var(--juv-r-lg) var(--juv-r-lg);padding:4px var(--juv-gutter-wide) 12px;background-color:var(--juv-surface);background-image:var(--juv-paper-grain);-webkit-backdrop-filter:none;backdrop-filter:none;border:1px solid var(--juv-line);border-top:0;box-shadow:var(--juv-depth-md)}
${A} .hs-menu-panel a{padding:12px 0;border-radius:0;border-bottom:1px solid var(--juv-line);font-family:var(--juv-font-body);font-weight:400;font-size:var(--juv-type-md);color:var(--juv-text)}
${A} .hs-menu-panel a[aria-current="page"]{border-bottom-color:var(--juv-glow)}
@media (min-width:761px){${A} .hs-pill{grid-template-columns:auto minmax(0,1fr) auto;grid-template-areas:"logo nav cta";border-radius:0}${A} .hs-menu{display:none}}
@media (max-width:760px){${A} .hs-pill{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"logo cta"}${A} .hs-nav{display:none}${A} .hs-header .hs-btn-dark{margin-left:0;padding:0 16px 0 14px}}
@media (max-width:1000px){${A} .hs-nav-track{gap:4px 18px;font-size:var(--juv-type-sm)}}
/* The lockup: the round emblem (38px) and the name in Orbitron small caps. */
${A} .juv-logo{display:inline-flex;align-items:center;gap:10px;min-width:0;color:inherit}
${A} .juv-mark{flex:none;display:block;width:38px;height:38px;border-radius:50%;object-fit:cover}
${A} .juv-logo-name{font-family:var(--juv-font-display);font-weight:700;font-variant-caps:small-caps;letter-spacing:var(--juv-tracking-display);font-size:var(--juv-type-lg);line-height:var(--juv-leading-tight);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media (max-width:1000px){${A} .hs-header .juv-logo-name{font-size:var(--juv-type-md)}}
@media (max-width:420px){${A} .hs-header .juv-mark{width:32px;height:32px}${A} .hs-header .juv-logo-name{font-size:var(--juv-type-sm)}}
/* THE FOOTER (components/content/SiteFooter): the earth band with light grain and the inset shadow; the emblem (56px) and the wordmark,
 * the tagline in earth, the links on the right, then the scope note under a faint rule. */
${A} .juv-footer-ground{${EARTH_BAND};padding:56px 0 40px;font-family:var(--juv-font-body)}
${A} .juv-footer-ground .hs-footer-top{max-width:calc(var(--juv-container) + 2 * var(--juv-gutter));margin:0 auto;padding:0 var(--juv-gutter);border:0;background:none;display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:32px 64px;box-sizing:border-box}
${A} .juv-footer-ground .hs-footer-brand{display:flex;flex-direction:column;gap:14px;max-width:320px}
${A} .juv-footer-ground .hs-brand{color:var(--juv-on-dark);text-decoration:none}
${A} .juv-footer-ground .juv-logo{gap:14px}
${A} .juv-footer-ground .juv-mark{width:56px;height:56px}
${A} .juv-footer-ground .juv-logo-name{font-size:var(--juv-type-lg);color:var(--juv-on-dark)}
${A} .juv-footer-ground .hs-footer-brand p{margin:0;font-size:var(--juv-type-ui);line-height:var(--juv-leading-body);color:var(--juv-on-dark-muted)}
${A} .juv-footer-ground .hs-footer-col,${A} .juv-footer-ground .hs-footer-links{display:flex;gap:10px;flex-direction:column;align-items:flex-start}
${A} .juv-footer-ground .hs-footer-links{flex-direction:row;flex-wrap:wrap;gap:8px 20px;max-width:620px}
${A} .juv-footer-ground .hs-footer-col-title{${LABEL};color:var(--juv-glow-soft);margin-bottom:4px}
${A} .juv-footer-ground .hs-footer-col a,${A} .juv-footer-ground .hs-footer-links a{font-size:var(--juv-type-ui);line-height:1.6;color:var(--juv-on-dark-soft);text-decoration:none}
${A} .juv-footer-ground .hs-footer-col a:hover,${A} .juv-footer-ground .hs-footer-links a:hover{color:var(--juv-glow-soft)}
${A} .juv-footer-ground .hs-footer{max-width:calc(var(--juv-container) + 2 * var(--juv-gutter));margin:36px auto 0;padding:20px var(--juv-gutter) 0;box-sizing:border-box;border-top:0;background:linear-gradient(color-mix(in srgb,var(--juv-paper-50) 18%,transparent),color-mix(in srgb,var(--juv-paper-50) 18%,transparent)) var(--juv-gutter) 0/calc(100% - 2 * var(--juv-gutter)) 1px no-repeat;display:flex;flex-direction:column;gap:10px;align-items:flex-start;font-size:var(--juv-type-sm);line-height:var(--juv-leading-body);color:var(--juv-on-dark-muted)}
${A} .juv-footer-ground .hs-footer a{color:var(--juv-on-dark-muted)}
${A} .juv-footer-ground .hs-footer-note{order:-1;max-width:70ch;color:var(--juv-on-dark-muted)}
${A} .juv-footer-ground .hs-footer-line{color:var(--juv-on-dark-muted)}
${A} .juv-footer-ground .hs-partner{display:none}

/* THE ROLE BLOCKS (lib/blocks/roles) in the design's hand. */
${A} [data-role]{background-color:var(--juv-canvas);background-image:var(--juv-paper-grain);color:var(--juv-text);font-family:var(--juv-font-body);padding-block:var(--juv-section-y);line-height:var(--juv-leading-body)}
${A} [data-role] [data-part="inner"]{max-width:calc(var(--juv-container) + 2 * var(--juv-gutter));padding-inline:var(--juv-gutter);gap:24px}
/* Grounded: the alternate band, earth paper with the inset shadow. */
${A} [data-role][data-tone="surface"]{${GROUNDED}}
/* Night: the warm deep teal, once per page, with a fan of amber ripples from the bottom-right corner and a glow under it. */
${A} [data-role][data-tone="band"]{${NIGHT_BAND};isolation:isolate;overflow:hidden}
${A} [data-role][data-tone="band"]::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;color:var(--juv-glow-soft);background:${ripple('100% 100%', 18, '')};${rippleMask('100% 100%', 'min(260px,34vw)')}}
${A} [data-role][data-tone="band"]::after{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;opacity:.32;background:radial-gradient(circle min(230px,30vw) at 100% 100%,var(--juv-glow) 0,transparent 100%)}
/* Two night or two grounded sections back to back (steps then a flush gallery; a gallery then its reading) read as one band: the pair
 * drops the inset edge between them, and the first night one leaves its ripples and glow to the second. */
${['band', 'surface'].map((t) => `${A} .site-doc-section:has([data-role][data-tone="${t}"])+.site-doc-section [data-role][data-tone="${t}"]{box-shadow:none;padding-top:0}
${A} .site-doc-section:has(+.site-doc-section [data-role][data-tone="${t}"]) [data-role][data-tone="${t}"]{box-shadow:none;padding-bottom:clamp(24px,3vw,40px)}`).join('\n')}
${A} .site-doc-section:has(+.site-doc-section [data-role][data-tone="band"]) [data-role][data-tone="band"]::before,${A} .site-doc-section:has(+.site-doc-section [data-role][data-tone="band"]) [data-role][data-tone="band"]::after{display:none}
/* The type every block shares. */
${A} [data-role] [data-part="heading"]{gap:16px;max-width:none}
${A} [data-role] [data-part="eyebrow"]{margin:0;${LABEL};color:var(--juv-text-earth);opacity:1}
${A} [data-role][data-tone="band"] [data-part="eyebrow"]{color:var(--juv-glow-soft)}
${A} [data-role] [data-part="title"]{margin:0;${HEADING};font-size:clamp(30px,3.8vw,var(--juv-type-3xl));line-height:var(--juv-leading-heading);color:var(--juv-text)}
${A} [data-role] [data-part="title"] em{font-family:var(--juv-font-serif);font-style:italic;font-weight:400;letter-spacing:0;color:inherit}
${A} [data-role] [data-part="lead"]{margin:0;font-family:var(--juv-font-serif);font-style:italic;font-size:var(--juv-type-lg);line-height:var(--juv-leading-quote);color:var(--juv-text-earth);max-width:34em;opacity:1;text-wrap:pretty}
${A} [data-role][data-tone="band"] [data-part="lead"]{color:var(--juv-glow-soft)}
${A} [data-role] [data-part="name"]{${HEADING};font-size:var(--juv-type-lg);line-height:var(--juv-leading-snug);color:var(--juv-text)}
${A} [data-role] [data-part="name"] a:hover{color:var(--juv-link)}
${A} [data-role] [data-part="body"]{font-size:var(--juv-type-md);line-height:var(--juv-leading-body);color:var(--juv-text-2);opacity:1}
${A} [data-role] [data-part="meta"]{font-family:var(--juv-font-body);font-size:var(--juv-type-sm);color:var(--juv-text-2)}
${A} [data-role] [data-part="price"]{${HEADING};font-size:var(--juv-type-md);line-height:var(--juv-leading-snug);color:var(--juv-text)}
${A} [data-role] [data-part="index"]{${READOUT};font-style:normal;line-height:inherit;color:var(--juv-text-muted)}
${A} [data-role] [data-part="label"],${A} [data-role] [data-part="kind"]{${LABEL};color:var(--juv-text-earth)}
${A} [data-role] [data-card]{${PAPER}}
${A} [data-role][data-tone="band"] [data-card]{background-color:color-mix(in srgb,var(--juv-paper-50) 6%,transparent);background-image:none;border-color:color-mix(in srgb,var(--juv-paper-50) 16%,transparent);box-shadow:0 18px 40px -18px color-mix(in srgb,var(--juv-shade-ink) 60%,transparent)}
${A} [data-role] [data-part="media"]{position:relative;border-radius:var(--juv-r-md);clip-path:none;background:var(--juv-sunken);border:1px solid var(--juv-line);box-shadow:var(--juv-depth-sm)}
${A} [data-role] [data-part="media"] img{object-position:50% 22%}
/* BUTTONS. The first is the accent (the fork yellow with an ink label, a yellow-700 edge and the strike dot); the second is an ink
 * outline. Both are pills with an Orbitron label, lift 1px on hover and press to 98%. The role sheet comes after this skin, so a rule
 * that must beat one of its own names the role twice. */
${A} [data-role][data-role] [data-part="cta"]{gap:10px;height:var(--juv-control-md);min-height:var(--juv-control-md);padding:0 22px;border:var(--juv-border-w) solid var(--juv-accent-deep);border-radius:var(--juv-r-pill);background:var(--juv-accent);color:var(--juv-on-accent);${LABEL};line-height:1;white-space:nowrap;box-shadow:var(--juv-depth-sm);transition:transform var(--juv-dur-fast) ${EASE},background var(--juv-dur) ${EASE},color var(--juv-dur) ${EASE},border-color var(--juv-dur) ${EASE},box-shadow var(--juv-dur) ${EASE}}
${A} [data-role][data-role] [data-part="cta"]::before{content:"";flex:none;width:8px;height:8px;border-radius:50%;background:currentColor}
${A} [data-role][data-role] [data-part="cta"]:hover{background:var(--juv-accent-hover);border-color:var(--juv-accent-deep);color:var(--juv-on-accent);transform:translateY(-1px);box-shadow:var(--juv-depth-md)}
${A} [data-role][data-role] [data-part="cta"]:hover::before{animation:juv-strike .9s ${EASE} infinite}
${A} [data-role][data-role] [data-part="cta"]:active{transform:scale(.98);box-shadow:none}
${A} [data-role][data-role] [data-part="cta"][data-kind="secondary"]{background:transparent;color:var(--juv-text);border-color:var(--juv-line-strong);box-shadow:none}
${A} [data-role][data-role] [data-part="cta"][data-kind="secondary"]::before{display:none}
${A} [data-role][data-role] [data-part="cta"][data-kind="secondary"]:hover{background:var(--juv-sunken);color:var(--juv-text);box-shadow:none}
${A} [data-role][data-tone="band"][data-role] [data-part="cta"][data-kind="secondary"]{color:var(--juv-on-dark);border-color:color-mix(in srgb,var(--juv-paper-50) 55%,transparent)}
${A} [data-role][data-tone="band"][data-role] [data-part="cta"][data-kind="secondary"]:hover{background:color-mix(in srgb,var(--juv-paper-50) 12%,transparent)}
/* A link beside a heading ("See all", "Ask me") is a text link with the amber underline, as the design's inline links are. */
${A} [data-role][data-role] [data-part="heading"] [data-part="actions"] [data-part="cta"][data-kind="secondary"]:only-child{height:auto;min-height:0;padding:0;border:0;border-radius:0;background:none;box-shadow:none;font-family:var(--juv-font-body);font-weight:400;font-size:var(--juv-type-ui);letter-spacing:0;text-transform:none;color:var(--juv-link);text-decoration:underline;text-decoration-color:var(--juv-glow);text-decoration-thickness:2px;text-underline-offset:3px;transform:none}

/* THE NUMBERED RAIL (components/content/Section). A section with an eyebrow reads as a numbered note: the number (01, 02, ...) and the
 * eyebrow sit in a 200px rail under an ink rule, beside the column (heading, words, list) held to 720px. One column under 760px. */
${each(RAILED, ' [data-part="heading"]>[data-part="eyebrow"]')}{counter-increment:juv-section;display:flex;flex-direction:column;gap:8px;padding-top:12px;border-top:1px solid var(--juv-line-strong)}
${each(RAILED, ' [data-part="heading"]>[data-part="eyebrow"]::before')}{content:var(--juv-n,counter(juv-section,decimal-leading-zero));${READOUT};color:var(--juv-text-muted)}
${each(RAILED, '[data-tone="band"] [data-part="heading"]>[data-part="eyebrow"]::before')}{color:var(--juv-on-dark-muted)}
@container (min-width:760px){
${each(RAILED, ':has([data-part="heading"]>[data-part="eyebrow"]) [data-part="inner"]')}{grid-template-columns:minmax(0,var(--juv-rail)) minmax(0,1fr);gap:24px 56px;align-items:start}
${each(RAILED, ':has([data-part="heading"]>[data-part="eyebrow"]) [data-part="inner"]>*')}{grid-column:2;max-width:720px;min-width:0}
${each(RAILED, ':has([data-part="heading"]>[data-part="eyebrow"]) [data-part="inner"]>[data-part="heading"]')}{display:contents}
${each(RAILED, ':has([data-part="heading"]>[data-part="eyebrow"]) [data-part="inner"]>[data-part="heading"]>*')}{grid-column:2;max-width:720px}
${each(RAILED, ':has([data-part="heading"]>[data-part="eyebrow"]) [data-part="inner"]>[data-part="heading"]>[data-part="eyebrow"]')}{grid-column:1;grid-row:1/span 4;max-width:none}
${each(RAILED, ':has([data-part="heading"]>[data-part="eyebrow"]) [data-part="inner"]>[data-part="copy"]>[data-part="heading"]')}{display:grid;gap:16px}
}
/* A heading inside a copy group (Story, Statement, Contact with its form, Letter) keeps its eyebrow in the rail by lifting the copy
 * group into the grid: the copy's own heading becomes the grid's rows. */
@container (min-width:760px){
${each(['story', 'contact', 'statement', 'letter', 'locations'], ':has([data-part="copy"] [data-part="eyebrow"]) [data-part="inner"]')}{grid-template-columns:minmax(0,var(--juv-rail)) minmax(0,1fr);gap:24px 56px;align-items:start}
${each(['story', 'contact', 'statement', 'letter', 'locations'], ':has([data-part="copy"] [data-part="eyebrow"]) [data-part="copy"]')}{display:contents}
${each(['story', 'contact', 'statement', 'letter', 'locations'], ':has([data-part="copy"] [data-part="eyebrow"]) [data-part="copy"]>*')}{grid-column:2;max-width:720px;min-width:0}
${each(['story', 'contact', 'statement', 'letter', 'locations'], ':has([data-part="copy"] [data-part="eyebrow"]) [data-part="inner"]>[data-part="copy"]>[data-part="heading"]')}{display:contents}
${each(['story', 'contact', 'statement', 'letter', 'locations'], ':has([data-part="copy"] [data-part="eyebrow"]) [data-part="inner"]>[data-part="copy"]>[data-part="heading"]>*')}{grid-column:2;max-width:720px}
${each(['story', 'contact', 'statement', 'letter', 'locations'], ':has([data-part="copy"] [data-part="eyebrow"]) [data-part="inner"]>[data-part="copy"]>[data-part="heading"]>[data-part="eyebrow"]')}{grid-column:1;grid-row:1/span 6;max-width:none}
${each(['story', 'statement', 'letter', 'locations'], ' [data-part="copy"] [data-part="eyebrow"]')}{counter-increment:juv-section;display:flex;flex-direction:column;gap:8px;padding-top:12px;border-top:1px solid var(--juv-line-strong)}
${each(['story', 'statement', 'letter', 'locations'], ' [data-part="copy"] [data-part="eyebrow"]::before')}{content:var(--juv-n,counter(juv-section,decimal-leading-zero));${READOUT};color:var(--juv-text-muted)}
}
${SECTION_NUMBERS}
/* WIDE SECTIONS (components/content/Section, wide): the rail runs across the top as one ruled row (number, then eyebrow), and the content
 * takes the whole container. */
@container (min-width:760px){
${each(WIDE, ':has([data-part="heading"]>[data-part="eyebrow"]) [data-part="inner"]')}{grid-template-columns:minmax(0,1fr)}
${each(WIDE, ':has([data-part="heading"]>[data-part="eyebrow"]) [data-part="inner"]>*')}{grid-column:1;max-width:none}
${each(WIDE, ':has([data-part="heading"]>[data-part="eyebrow"]) [data-part="inner"]>[data-part="heading"]>*')}{grid-column:1}
${each(WIDE, ':has([data-part="heading"]>[data-part="eyebrow"]) [data-part="inner"]>[data-part="heading"]>[data-part="eyebrow"]')}{grid-column:1;grid-row:auto}
}
${each(WIDE, ' [data-part="heading"]>[data-part="eyebrow"]')}{flex-direction:row;align-items:baseline;gap:14px}
${each(WIDE, ' [data-part="heading"]>[data-part="title"]')}{margin-top:18px}
/* A section set to sit flush under the one before it continues that note (a photo after the steps, a note after the dishes). */
${A} [data-role][data-space-top="none"]{padding-block-start:0}
${A} [data-role][data-space-bottom="none"]{padding-block-end:0}
${A} [data-role][data-space-top="none"]{box-shadow:none}
@container (min-width:760px){${A} [data-role]:not(:has([data-part="eyebrow"]))[data-space-top="none"] [data-part="inner"]{grid-template-columns:minmax(0,var(--juv-rail)) minmax(0,1fr);gap:24px 56px}${A} [data-role]:not(:has([data-part="eyebrow"]))[data-space-top="none"] [data-part="inner"]>*{grid-column:2;max-width:720px}}

/* HERO, split (components/content/Hero): the full-bleed earth band with light grain and the inset shadow; two columns (1.15fr / .85fr,
 * 1440px wide, the wide gutter). The words on the left: amber eyebrow, the cream headline, an italic lede in earth, the buttons, then the
 * facts under a faint rule. The emblem on the right at 72% of a 480px square with the deep shadow, fine amber ripples leaving it and one
 * slow amber ring. A soft light falls from the top-left. */
${A} [data-role="hero"]{isolation:isolate;overflow:hidden}
${A} [data-role="hero"][data-variant="split"],${A} [data-role="hero"][data-variant="center"],${A} [data-role="hero"][data-variant="glow"]{${EARTH_BAND};padding-block:0}
${A} [data-role="hero"][data-variant="split"]::before,${A} [data-role="hero"][data-variant="center"]::before,${A} [data-role="hero"][data-variant="glow"]::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background:radial-gradient(ellipse 55% 75% at 18% 28%,color-mix(in srgb,var(--juv-paper-50) 8%,transparent),transparent 70%)}
${A} [data-role="hero"] [data-part="inner"]{max-width:var(--juv-container-wide);padding:clamp(48px,7vw,112px) var(--juv-gutter-wide);gap:32px 56px}
@container (min-width:761px){${A} [data-role="hero"][data-variant="split"][data-media] [data-part="inner"]{grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);gap:32px 56px}}
${A} [data-role="hero"] [data-part="copy"]{display:flex;flex-direction:column;align-items:flex-start;gap:24px;max-width:640px;min-width:0}
${A} [data-role="hero"] [data-part="eyebrow"]{color:var(--juv-glow-soft)}
${A} [data-role="hero"][data-role] [data-part="title"]{font-size:clamp(40px,6vw,var(--juv-type-5xl));line-height:var(--juv-leading-tight);max-width:11em;color:inherit}
${A} [data-role="hero"] [data-part="lead"]{font-family:var(--juv-font-serif);font-style:italic;font-size:clamp(var(--juv-type-lg),2.3vw,var(--juv-type-xl));line-height:var(--juv-leading-quote);color:var(--juv-on-dark-muted);max-width:26em}
${A} [data-role="hero"] [data-part="actions"]{gap:12px;margin-top:8px}
${A} [data-role="hero"][data-role] [data-part="cta"][data-kind="secondary"]{color:var(--juv-on-dark);border-color:color-mix(in srgb,var(--juv-paper-50) 55%,transparent)}
${A} [data-role="hero"][data-role] [data-part="cta"][data-kind="secondary"]:hover{background:color-mix(in srgb,var(--juv-paper-50) 12%,transparent);color:var(--juv-on-dark)}
/* The facts (components/trust/Credential, the hero's two lines): a faint rule, then each value in the serif beside its label. */
${A} [data-role="hero"] [data-part="facts"]{display:flex;flex-wrap:wrap;gap:10px 36px;align-self:stretch;margin:0;padding:20px 0 0;list-style:none;border-top:1px solid color-mix(in srgb,var(--juv-paper-50) 20%,transparent);font-family:var(--juv-font-body);font-size:var(--juv-type-sm);line-height:var(--juv-leading-body);color:var(--juv-on-dark-soft)}
${A} [data-role="hero"] [data-part="facts"] b{${HEADING};font-size:var(--juv-type-md);color:var(--juv-glow-soft);margin-right:6px}
/* The art: the photo (the emblem by default) drawn round at 72% of its square, with ripples and the slow ring. */
${A} [data-role="hero"][data-variant="split"] [data-part="media"]{position:relative;isolation:isolate;display:grid;place-items:center;width:100%;max-width:480px;aspect-ratio:1;justify-self:center;overflow:visible;border:0;border-radius:50%;background:none;box-shadow:none}
${A} [data-role="hero"][data-variant="split"] [data-part="media"]::before{content:"";position:absolute;inset:-34%;z-index:-1;border-radius:50%;color:var(--juv-glow-soft);opacity:.5;background:repeating-radial-gradient(circle,transparent 0 19px,currentColor 19px 20px);-webkit-mask:radial-gradient(circle closest-side,currentColor 38%,transparent 100%);mask:radial-gradient(circle closest-side,currentColor 38%,transparent 100%)}
${A} [data-role="hero"][data-variant="split"] [data-part="media"]::after{content:"";position:absolute;inset:15%;z-index:-1;border-radius:50%;border:1.5px solid var(--juv-glow);animation:juv-emanate 5s ${EASE} infinite}
${A} [data-role="hero"][data-variant="split"] [data-part="media"] img{width:72%;height:auto;aspect-ratio:1;border-radius:50%;object-fit:cover;object-position:50% 50%;box-shadow:var(--juv-shadow-emblem)}
@container (max-width:760px){${A} [data-role="hero"][data-variant="split"] [data-part="media"]{max-width:240px;order:-1}}
/* HERO, minimal and no photo (components/content/PageIntro): the grounded band with the inset shadow and an earth hairline under it;
 * the eyebrow, the serif title to 68px and the italic lede in earth, left, 1440px wide. */
${A} [data-role="hero"][data-variant="minimal"],${A} [data-role="hero"]:not([data-media]):not([data-variant="center"]):not([data-variant="glow"]){${GROUNDED};border-bottom:1px solid var(--juv-line);padding-block:0;color:var(--juv-text)}
${A} [data-role="hero"][data-variant="minimal"]::before,${A} [data-role="hero"]:not([data-media]):not([data-variant="center"]):not([data-variant="glow"])::before{display:none}
${A} [data-role="hero"][data-variant="minimal"] [data-part="inner"],${A} [data-role="hero"]:not([data-media]):not([data-variant="center"]):not([data-variant="glow"]) [data-part="inner"]{grid-template-columns:minmax(0,1fr);padding:clamp(44px,6vw,88px) var(--juv-gutter-wide)}
${A} [data-role="hero"][data-variant="minimal"] [data-part="copy"],${A} [data-role="hero"]:not([data-media]):not([data-variant="center"]):not([data-variant="glow"]) [data-part="copy"]{align-items:flex-start;text-align:start;margin:0;max-width:none;gap:20px}
${A} [data-role="hero"][data-variant="minimal"] [data-part="eyebrow"],${A} [data-role="hero"]:not([data-media]):not([data-variant="center"]):not([data-variant="glow"]) [data-part="eyebrow"]{color:var(--juv-text-earth)}
${A} [data-role="hero"][data-variant="minimal"][data-role] [data-part="title"],${A} [data-role="hero"]:not([data-media]):not([data-variant="center"]):not([data-variant="glow"])[data-role] [data-part="title"]{font-size:clamp(36px,5vw,var(--juv-type-4xl));max-width:14em;color:var(--juv-text)}
${A} [data-role="hero"][data-variant="minimal"] [data-part="lead"],${A} [data-role="hero"]:not([data-media]):not([data-variant="center"]):not([data-variant="glow"]) [data-part="lead"]{color:var(--juv-text-earth);max-width:34em}
${A} [data-role="hero"][data-variant="minimal"][data-role] [data-part="cta"][data-kind="secondary"],${A} [data-role="hero"]:not([data-media]):not([data-variant="center"]):not([data-variant="glow"])[data-role] [data-part="cta"][data-kind="secondary"]{color:var(--juv-text);border-color:var(--juv-line-strong)}
${A} [data-role="hero"][data-variant="minimal"] [data-part="facts"],${A} [data-role="hero"]:not([data-media]):not([data-variant="center"]):not([data-variant="glow"]) [data-part="facts"]{border-top-color:var(--juv-line);color:var(--juv-text-2)}
${A} [data-role="hero"][data-variant="minimal"] [data-part="facts"] b,${A} [data-role="hero"]:not([data-media]):not([data-variant="center"]):not([data-variant="glow"]) [data-part="facts"] b{color:var(--juv-text-earth)}
/* HERO, centre and glow: the earth band, the words centred, the emblem field (soft rings) behind the glow version. */
${A} [data-role="hero"][data-variant="center"] [data-part="copy"],${A} [data-role="hero"][data-variant="glow"] [data-part="copy"]{align-items:center;text-align:center;margin-inline:auto}
${A} [data-role="hero"][data-variant="center"] [data-part="media"]{max-width:880px;border-radius:var(--juv-r-lg);border:0;box-shadow:var(--juv-depth-lg)}
${A} [data-role="hero"][data-variant="glow"]::after{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;color:var(--juv-glow-soft);opacity:.35;background:${ripple('50% 0%', 20, '')};${rippleMask('50% 0%', '70%')}}
/* HERO, full: the photo edge to edge under a warm fall, the words low on the left in cream. */
${A} [data-role="hero"][data-variant="full"]{${EARTH_BAND}}
${A} [data-role="hero"][data-variant="full"] [data-part="media"]{border:0;border-radius:0;box-shadow:none}
${A} [data-role="hero"][data-variant="full"] [data-part="media"]::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,transparent 35%,color-mix(in srgb,var(--juv-night-bg) 78%,transparent) 100%)}

/* STEPS (components/content/Steps): numbered ruled rows on a raised sheet; each number a small readout, the words beside it. On the
 * night band the sheet is a faint veil and the numbers turn amber. The grid version is three raised cards (.juv-trio). */
${A} [data-role="steps"] [data-part="list"]{list-style:none;margin:0;padding:6px clamp(18px,3vw,32px);display:block;${SHEET}}
${A} [data-role="steps"][data-tone="band"] [data-part="list"]{background-color:color-mix(in srgb,var(--juv-paper-50) 6%,transparent);background-image:none;border-color:color-mix(in srgb,var(--juv-paper-50) 16%,transparent);box-shadow:0 18px 40px -18px color-mix(in srgb,var(--juv-shade-ink) 60%,transparent)}
${A} [data-role="steps"][data-role] [data-part="item"]{display:grid;grid-template-columns:40px minmax(0,1fr);gap:4px 16px;align-items:baseline;padding:14px 0;border:0;border-top:1px solid var(--juv-line);background:none;box-shadow:none}
${A} [data-role="steps"][data-role] [data-part="item"]:first-child{border-top:0}
${A} [data-role="steps"][data-role] [data-part="index"]{position:static;width:auto;height:auto;display:block;translate:none;background:none;border-radius:0;grid-row:1/span 2;${READOUT};color:var(--juv-text-muted)}
${A} [data-role="steps"][data-tone="band"][data-role] [data-part="index"]{color:var(--juv-glow-soft)}
${A} [data-role="steps"] [data-part="name"],${A} [data-role="steps"] [data-part="body"]{grid-column:2}
${A} [data-role="steps"] [data-part="name"]{font-size:var(--juv-type-md)}
${A} [data-role="steps"] [data-part="body"]{color:inherit;font-size:var(--juv-type-md);line-height:var(--juv-leading-body);text-wrap:pretty}
${A} [data-role="steps"][data-tone="band"] [data-part="body"]{color:var(--juv-on-dark)}
${A} [data-role="steps"][data-variant="grid"] [data-part="list"]{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:20px;padding:0;background:none;border:0;box-shadow:none}
${A} [data-role="steps"][data-variant="grid"][data-role] [data-part="item"]{display:flex;flex-direction:column;gap:10px;padding:24px;border-top:1px solid var(--juv-line);${PAPER}}
${A} [data-role="steps"][data-variant="grid"][data-role] [data-part="item"]:first-child{border-top:1px solid var(--juv-line)}
${A} [data-role="steps"][data-variant="grid"] [data-part="name"]{font-size:var(--juv-type-lg)}
/* The strip version without a heading reads as the design's procedure list: ruled rows straight on the page, no sheet. */
${A} [data-role="steps"][data-variant="strip"] [data-part="list"]{padding:0;background:none;border:0;border-top:1px solid var(--juv-line);border-bottom:1px solid var(--juv-line);border-radius:0;box-shadow:none}
${A} [data-role="steps"][data-variant="strip"][data-role] [data-part="item"]{border-inline-end:0;padding:14px 0}

/* FIRST VISIT (thread): the same ruled steps on a sheet; the grid version is three raised cards. */
${A} [data-role="firstvisit"] [data-part="list"]{list-style:none;margin:0;padding:6px clamp(18px,3vw,32px);${SHEET}}
${A} [data-role="firstvisit"][data-role] [data-part="item"]{display:grid;grid-template-columns:40px minmax(0,1fr);gap:16px;align-items:baseline;padding:14px 0;border:0;border-top:1px solid var(--juv-line);background:none;box-shadow:none}
${A} [data-role="firstvisit"][data-role] [data-part="item"]:first-child{border-top:0}
${A} [data-role="firstvisit"][data-role] [data-part="item"]::before{display:none}
${A} [data-role="firstvisit"][data-role] [data-part="index"]{position:static;width:auto;height:auto;background:none;border:0;${READOUT};color:var(--juv-text-muted)}
${A} [data-role="firstvisit"][data-variant="grid"] [data-part="list"]{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:20px;padding:0;background:none;border:0;box-shadow:none}
${A} [data-role="firstvisit"][data-variant="grid"][data-role] [data-part="item"]{display:flex;flex-direction:column;gap:10px;padding:24px;${PAPER}}

/* OFFERINGS. Cards without photos are the design's trio (.juv-trio): three raised paper cards, an amber dash at the top, the serif name
 * and a line. Cards with a photo or points are the session cards (components/space/SessionCard): a 16:9 picture (or the ripple field),
 * the line it is for, the serif name, points with a green check, an exploratory note, the meta row under a hairline, then the price and
 * one Book button. The list version is the ruled Offering row (components/content/Offering). */
${A} [data-role="offerings"] [data-part="list"]{gap:20px}
@container (min-width:640px){${A} [data-role="offerings"][data-variant="cards"] [data-part="list"]{grid-template-columns:repeat(3,minmax(0,1fr))}}
${A} [data-role="offerings"][data-variant="cards"][data-role] [data-part="item"]{position:relative;display:flex;flex-direction:column;gap:10px;padding:24px;overflow:visible;${PAPER};transition:transform var(--juv-dur) ${EASE},box-shadow var(--juv-dur) ${EASE}}
${A} [data-role="offerings"][data-variant="cards"][data-role] [data-part="item"]:hover{transform:translateY(-2px);box-shadow:var(--juv-depth-md)}
${A} [data-role="offerings"][data-variant="cards"][data-role] [data-part="item"]::before{content:"";width:28px;height:3px;border-radius:2px;background:var(--juv-glow);margin-bottom:6px}
${A} [data-role="offerings"][data-variant="cards"] [data-part="text"]{padding:0;display:flex;flex-direction:column;gap:10px}
${A} [data-role="offerings"][data-variant="cards"] [data-part="price"]{padding:0}
${A} [data-role="offerings"][data-variant="cards"] [data-part="name"]{font-size:var(--juv-type-lg);line-height:var(--juv-leading-snug)}
/* The session card. */
${A} [data-role="offerings"][data-variant="cards"][data-role] [data-part="item"]:has([data-part="points"]),${A} [data-role="offerings"][data-variant="cards"][data-role] [data-part="item"]:has([data-part="media"]){padding:0;gap:0;overflow:hidden;box-shadow:var(--juv-depth-md)}
${A} [data-role="offerings"][data-variant="cards"][data-role] [data-part="item"]:has([data-part="points"]):hover,${A} [data-role="offerings"][data-variant="cards"][data-role] [data-part="item"]:has([data-part="media"]):hover{transform:translateY(-3px);box-shadow:var(--juv-depth-lg)}
${A} [data-role="offerings"][data-variant="cards"][data-role] [data-part="item"]:has([data-part="points"])::before,${A} [data-role="offerings"][data-variant="cards"][data-role] [data-part="item"]:has([data-part="media"])::before{display:none}
${A} [data-role="offerings"] [data-part="art"]{position:relative;aspect-ratio:16/9;flex:none;display:grid;place-items:center;overflow:hidden;background:var(--juv-grounded);border-bottom:1px solid var(--juv-line);color:var(--juv-line)}
${A} [data-role="offerings"] [data-part="art"]::before{content:"";position:absolute;inset:-20%;color:var(--juv-line);background:repeating-radial-gradient(circle,transparent 0 15px,currentColor 15px 16px);-webkit-mask:radial-gradient(circle closest-side,currentColor 20%,transparent 100%);mask:radial-gradient(circle closest-side,currentColor 20%,transparent 100%)}
${A} [data-role="offerings"] [data-part="art"] [data-part="media"]{position:absolute;inset:0;border:0;border-radius:0;box-shadow:none}
${A} [data-role="offerings"] [data-part="art"] [data-part="media"] img{width:100%;height:100%;aspect-ratio:auto;object-position:50% 50%;transition:transform 600ms ${EASE}}
${A} [data-role="offerings"] [data-part="item"]:hover [data-part="art"] [data-part="media"] img{transform:scale(1.04)}
${A} [data-role="offerings"] [data-part="plate"]{position:relative;display:inline-flex;align-items:center;justify-content:center;width:64px;height:64px;border-radius:50%;background:var(--juv-earth-100);color:var(--juv-earth-700);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--juv-earth-900) 7%,transparent),var(--juv-depth-sm)}
${A} [data-role="offerings"] [data-part="plate"] svg{width:24px;height:24px}
${A} [data-role="offerings"] [data-part="item"]:nth-child(3n+2) [data-part="plate"]{background:var(--juv-amber-100);color:var(--juv-amber-700)}
${A} [data-role="offerings"] [data-part="item"]:nth-child(3n) [data-part="plate"]{background:var(--juv-blue-100);color:var(--juv-blue-700)}
${A} [data-role="offerings"][data-role] [data-part="badge"]{position:absolute;top:12px;left:12px;z-index:1;display:inline-flex;align-items:center;height:22px;padding:0 10px;border-radius:var(--juv-r-pill);background:var(--juv-accent);color:var(--juv-on-accent);font-family:var(--juv-font-display);font-weight:700;font-size:var(--juv-type-micro);letter-spacing:var(--juv-tracking-label);text-transform:uppercase}
${A} [data-role="offerings"] [data-part="item"]:has([data-part="points"]) [data-part="text"],${A} [data-role="offerings"] [data-part="item"]:has([data-part="media"]) [data-part="text"]{flex:1;display:flex;flex-direction:column;gap:12px;padding:22px 22px 0}
${A} [data-role="offerings"] [data-part="kicker"]{margin:0;${LABEL};color:var(--juv-text-earth)}
${A} [data-role="offerings"] [data-part="points"]{list-style:none;margin:2px 0 0;padding:0;display:flex;flex-direction:column;gap:9px;font-size:var(--juv-type-ui);line-height:var(--juv-leading-snug);color:var(--juv-text)}
${A} [data-role="offerings"] [data-part="points"] li{position:relative;padding-left:28px}
${A} [data-role="offerings"] [data-part="points"] li::before{content:"";position:absolute;left:2px;top:3px;width:14px;height:8px;border-left:1.75px solid var(--juv-green-700);border-bottom:1.75px solid var(--juv-green-700);transform:rotate(-45deg)}
${A} [data-role="offerings"] [data-part="note"]{margin:0;padding-top:12px;border-top:1px dashed var(--juv-blue-300);font-size:var(--juv-type-sm);line-height:var(--juv-leading-body);color:var(--juv-text-2)}
${A} [data-role="offerings"] [data-part="note"] b{display:block;margin-bottom:4px;${LABEL};font-size:var(--juv-type-micro);color:var(--juv-blue-700)}
${A} [data-role="offerings"] [data-part="item"]:has([data-part="points"]) [data-part="meta"],${A} [data-role="offerings"] [data-part="item"]:has([data-part="media"]) [data-part="meta"]{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;margin:auto 22px 0;padding-top:16px;border-top:1px solid var(--juv-line);font-size:var(--juv-type-sm);color:var(--juv-text-2)}
${A} [data-role="offerings"] [data-part="meta"] span{display:inline-flex;align-items:center;gap:6px}
${A} [data-role="offerings"] [data-part="sample"]{display:inline-flex;align-items:center;height:22px;padding:0 9px;border:1px dashed var(--juv-earth-500);border-radius:var(--juv-r-pill);font-family:var(--juv-font-display);font-weight:700;font-size:var(--juv-type-micro);letter-spacing:var(--juv-tracking-label);text-transform:uppercase;color:var(--juv-text-earth);white-space:nowrap}
${A} [data-role="offerings"] [data-part="foot"]{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;padding:16px 22px 24px}
${A} [data-role="offerings"] [data-part="foot"] [data-part="price"]{padding:0}
${A} [data-role="offerings"][data-role] [data-part="foot"] [data-part="cta"]{padding:0 18px;background:var(--juv-action);color:var(--juv-on-action);border-color:transparent}
${A} [data-role="offerings"][data-role] [data-part="foot"] [data-part="cta"]::before{display:none}
${A} [data-role="offerings"][data-role] [data-part="foot"] [data-part="cta"]:hover{background:var(--juv-action-hover);color:var(--juv-on-action)}
@container (max-width:1099px){${A} [data-role="offerings"][data-variant="cards"] [data-part="list"]:has([data-part="points"]){grid-template-columns:minmax(0,1fr);max-width:560px}}
${A} [data-role="offerings"][data-variant="list"] [data-part="list"],${A} [data-role="offerings"][data-variant="split"] [data-part="list"]{gap:0;border-top:1px solid var(--juv-line)}
${A} [data-role="offerings"][data-variant="list"][data-role] [data-part="item"],${A} [data-role="offerings"][data-variant="split"][data-role] [data-part="item"]{padding:28px 0;border:0;border-bottom:1px solid var(--juv-line);border-radius:0;background:none;box-shadow:none}
${A} [data-role="offerings"][data-variant="list"] [data-part="name"],${A} [data-role="offerings"][data-variant="split"] [data-part="name"]{font-size:clamp(var(--juv-type-lg),2.2vw,var(--juv-type-xl))}

/* PROOF. The wall (components/space/ReviewCard): raised paper cards in columns, the client's words in the italic serif, the name in the
 * serif under them. The quote version (components/trust/Quote): one large serif quote with a labelled source pill, so a client's words
 * are never confused with Jack's own. */
${A} [data-role="proof"][data-variant="wall"] [data-part="list"]{display:block;columns:3 260px;column-gap:22px}
${A} [data-role="proof"][data-variant="wall"][data-role] [data-part="item"]{break-inside:avoid;margin:0 0 22px;padding:24px}
${A} [data-role="proof"] [data-part="quote"]{margin:0;display:flex;flex-direction:column;gap:14px}
${A} [data-role="proof"][data-role] blockquote{margin:0;font-family:var(--juv-font-serif);font-style:italic;font-size:var(--juv-type-lg);line-height:var(--juv-leading-quote);color:var(--juv-text);text-wrap:pretty}
${A} [data-role="proof"][data-variant="quote"][data-role] blockquote{font-size:clamp(32px,4.6vw,var(--juv-type-3xl));line-height:var(--juv-leading-heading);letter-spacing:var(--juv-tracking-heading);text-wrap:balance}
${A} [data-role="proof"] [data-part="person"]{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:var(--juv-type-sm);color:var(--juv-text-2)}
${A} [data-role="proof"] [data-part="who"]{display:flex;flex-direction:column;gap:4px}
${A} [data-role="proof"] [data-part="who"] b{${HEADING};font-size:var(--juv-type-md);color:var(--juv-text)}
${A} [data-role="proof"][data-variant="quote"] [data-part="who"] b{display:inline-flex;padding:4px 10px;border-radius:var(--juv-r-pill);background:var(--juv-green-100);color:var(--juv-green-900);${LABEL};font-size:var(--juv-type-micro)}
${A} [data-role="proof"] [data-part="rating"]{color:var(--juv-glow);letter-spacing:2px;font-size:var(--juv-type-sm)}
${A} [data-role="proof"] [data-part="photo"]{width:40px;height:40px;border-radius:50%;object-fit:cover}
${A} [data-role="proof"] [data-part="stats"] b{${HEADING};font-size:var(--juv-type-2xl);color:var(--juv-text-earth)}

/* FAQ (components/space/Faq): ruled questions on a raised sheet; each question in the serif turns blue on hover, a "+" readout that
 * becomes "−", the answer at a reading measure. The heading-beside version keeps the rail; the grid version is two columns of cards. */
${A} [data-role="faq"] [data-part="list"]{display:block;margin:0;padding:6px clamp(18px,3vw,32px);gap:0;${SHEET}}
${A} [data-role="faq"][data-role] [data-part="item"]{border:0;border-bottom:1px solid var(--juv-line);border-radius:0;background:none;box-shadow:none;padding:0}
${A} [data-role="faq"][data-role] [data-part="item"]:last-child{border-bottom:0}
${A} [data-role="faq"][data-role] summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;align-items:baseline;gap:16px;min-height:0;padding:18px 0;${HEADING};font-size:var(--juv-type-lg);line-height:var(--juv-leading-snug);color:var(--juv-text);transition:color var(--juv-dur-fast) ${EASE}}
${A} [data-role="faq"] summary::-webkit-details-marker{display:none}
${A} [data-role="faq"] summary:hover{color:var(--juv-link)}
${A} [data-role="faq"][data-role] summary::after{content:"+";position:static;width:auto;height:auto;border:0;background:none;transform:none;${READOUT};color:var(--juv-text-earth);flex:none}
${A} [data-role="faq"][data-role] details[open] summary::after{content:"\\2212";transform:none}
${A} [data-role="faq"][data-role] [data-part="answer"]{margin:0;padding:0 0 20px;max-width:62ch;font-size:var(--juv-type-md);line-height:var(--juv-leading-body);color:var(--juv-text-2);text-wrap:pretty}
${A} [data-role="faq"][data-variant="grid"] [data-part="list"]{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:20px;padding:0;background:none;border:0;box-shadow:none}
${A} [data-role="faq"][data-variant="grid"][data-role] [data-part="item"]{padding:4px 22px;${PAPER}}
${A} [data-role="faq"] [data-part="heading"] [data-part="actions"]{order:99}
@container (min-width:760px){${A} [data-role="faq"]:has([data-part="eyebrow"]) [data-part="inner"]>[data-part="heading"]>[data-part="actions"]{grid-row:auto}}
${A} [data-role="faq"] [data-part="list"]~[data-part="actions"]{margin-top:4px}

/* CTA (components/content/CallToAction): the closing band on the page, an earth hairline above, a fan of ripples from the bottom-right;
 * the words on the left (the second half of the line on its own, in the italic), the buttons on the right. */
${A} [data-role="cta"]{isolation:isolate;overflow:hidden;border-top:1px solid var(--juv-line)}
${A} [data-role="cta"]::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;color:var(--juv-line);background:${ripple('100% 100%', 18, '')};${rippleMask('100% 100%', 'min(320px,42vw)')}}
${A} [data-role="cta"][data-role] [data-part="inner"]{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:24px 48px;text-align:start}
${A} [data-role="cta"] [data-part="copy"]{display:flex;flex-direction:column;gap:10px;max-width:560px;min-width:0;justify-items:start;text-align:start;margin:0}
${A} [data-role="cta"] [data-part="title"] em{display:block}
${A} [data-role="cta"] [data-part="lead"]{font-family:var(--juv-font-body);font-style:normal;font-size:var(--juv-type-md);line-height:var(--juv-leading-body);color:var(--juv-text-2)}
${A} [data-role="cta"] [data-part="actions"]{gap:12px;justify-content:flex-start}
${A} [data-role="cta"][data-variant="center"][data-role] [data-part="inner"]{flex-direction:column;text-align:center}
${A} [data-role="cta"][data-variant="center"] [data-part="copy"]{align-items:center;text-align:center;margin-inline:auto}
${A} [data-role="cta"][data-variant="band"]{${GROUNDED}}

/* STATEMENT. Band: one belief set very large in the serif on the night band, centred. Pull: the line in the large italic serif with its
 * source as a small line under it (components/trust/Quote, large). Ticker: short phrases in a row between hairlines. */
${A} [data-role="statement"][data-variant="band"]{${NIGHT_BAND};isolation:isolate;overflow:hidden}
${A} [data-role="statement"][data-variant="band"]::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;color:var(--juv-glow-soft);background:${ripple('100% 100%', 18, '')};${rippleMask('100% 100%', 'min(260px,34vw)')}}
${A} [data-role="statement"][data-variant="band"] [data-part="copy"]{display:flex;flex-direction:column;gap:18px;max-width:900px}
${A} [data-role="statement"][data-variant="band"][data-role] [data-part="title"]{font-size:clamp(36px,5.2vw,var(--juv-type-4xl));line-height:var(--juv-leading-tight);color:var(--juv-on-dark)}
${A} [data-role="statement"][data-variant="pull"] [data-part="copy"]{display:flex;flex-direction:column;gap:16px;padding:0;border:0;max-width:none}
${A} [data-role="statement"][data-variant="pull"][data-role] [data-part="title"]{font-family:var(--juv-font-serif);font-style:italic;font-size:clamp(32px,4.6vw,var(--juv-type-3xl));line-height:var(--juv-leading-heading);letter-spacing:var(--juv-tracking-heading)}
${A} [data-role="statement"][data-variant="pull"][data-role] [data-part="title"] em{display:block}
${A} [data-role="statement"][data-variant="pull"] [data-part="lead"]{font-family:var(--juv-font-body);font-style:normal;font-size:var(--juv-type-sm);color:var(--juv-text-earth)}
${A} [data-role="statement"][data-variant="pull"][data-tone="band"] [data-part="lead"]{color:var(--juv-glow-soft)}
${A} [data-role="statement"][data-variant="ticker"] [data-part="list"]{display:flex;flex-wrap:wrap;gap:10px 28px;margin:0;padding:18px 0;list-style:none;border-top:1px solid var(--juv-line);border-bottom:1px solid var(--juv-line);${HEADING};font-size:var(--juv-type-xl);color:var(--juv-text-earth);animation:none;transform:none}

/* STORY (.juv-story with Figure): the words in the reading serif beside a 3:4 framed photo with its caption (stacks under 1100px);
 * the centre version is the prose alone. With a portrait it is the byline pill (components/content .juv-byline): a round 64px portrait,
 * the line in Questrial and a text link. A note under the words is the ruled margin note (components/trust/Note). */
${A} [data-role="story"] [data-part="copy"]{display:flex;flex-direction:column;gap:24px;max-width:720px}
${A} [data-role="story"] [data-part="lines"]{display:flex;flex-direction:column;gap:1em;max-width:62ch}
${A} [data-role="story"] [data-part="lines"] [data-part="body"]{margin:0;font-family:var(--juv-font-serif);font-size:var(--juv-type-lg);line-height:var(--juv-leading-prose);color:var(--juv-text);text-wrap:pretty}
${A} [data-role="story"][data-tone="band"] [data-part="lines"] [data-part="body"]{color:var(--juv-on-dark)}
${A} [data-role="story"] [data-part="quote"]{margin:0;font-family:var(--juv-font-serif);font-style:italic;font-size:var(--juv-type-lg);line-height:var(--juv-leading-quote);color:var(--juv-text-earth);max-width:34em}
${A} [data-role="story"][data-variant="split"] [data-part="media"]{--rb-ratio:3/4;align-self:start;margin:0}
${A} [data-role="story"][data-variant="split"] [data-part="media"] img{aspect-ratio:3/4}
/* Story, centre, reads as a note in the rail like every other section: the design never centres running prose. */
${A} [data-role="story"][data-variant="center"] [data-part="copy"]{justify-items:start;align-items:stretch;text-align:start;margin-inline:0}
${A} [data-role="story"][data-variant="center"] [data-part="inner"]{align-items:start}
${A} [data-role="story"][data-variant="center"] [data-part="heading"]{justify-items:start;text-align:start}
${A} [data-role="story"] [data-part="figure"]{display:flex;flex-direction:column;gap:10px;margin:0;min-width:0;align-self:start}
${A} [data-role="story"] [data-part="caption"]{margin:0;font-family:var(--juv-font-body);font-size:var(--juv-type-sm);line-height:var(--juv-leading-body);color:var(--juv-text-muted)}
@container (min-width:1100px){${A} [data-role="story"][data-variant="split"][data-media] [data-part="inner"]{grid-template-columns:minmax(0,var(--juv-rail)) minmax(0,1fr) minmax(0,.62fr)}${A} [data-role="story"][data-variant="split"][data-media] [data-part="copy"]>*{grid-column:2}${A} [data-role="story"][data-variant="split"][data-media] [data-part="inner"]>[data-part="figure"],${A} [data-role="story"][data-variant="split"][data-media] [data-part="inner"]>[data-part="media"]{grid-column:3;grid-row:2/span 4;max-width:none}}
@container (max-width:1099px){${A} [data-role="story"][data-variant="split"][data-media] [data-part="inner"]>[data-part="figure"],${A} [data-role="story"][data-variant="split"][data-media] [data-part="inner"]>[data-part="media"]{max-width:420px}}
${A} [data-role="story"][data-role] [data-part="actions"] [data-part="cta"][data-kind="secondary"]:only-child{height:auto;min-height:0;padding:0;border:0;background:none;box-shadow:none;font-family:var(--juv-font-body);font-weight:400;font-size:var(--juv-type-md);letter-spacing:0;text-transform:none;color:var(--juv-link);text-decoration:underline;text-decoration-color:var(--juv-glow);text-decoration-thickness:2px;text-underline-offset:3px;transform:none}
/* The note (components/trust/Note): a short earth bar on a hairline, a small label, the words. Exploratory notes take the blue bar. */
${A} [data-role] [data-part="note"]{position:relative;display:flex;flex-direction:column;gap:8px;margin:0;padding-top:14px;border-top:1px solid var(--juv-line);font-family:var(--juv-font-body);font-size:var(--juv-type-ui);line-height:var(--juv-leading-body);color:var(--juv-text-2);max-width:60ch;text-wrap:pretty}
${A} [data-role] [data-part="note"]::before{content:"";position:absolute;top:-2px;left:0;width:36px;height:3px;background:var(--juv-earth-500)}
${A} [data-role] [data-part="note"] b{${LABEL};font-size:var(--juv-type-micro);color:var(--juv-text-earth)}
${A} [data-role] [data-part="note"][data-tone="exploratory"]::before{background:var(--juv-blue-500)}
${A} [data-role] [data-part="note"][data-tone="exploratory"] b{color:var(--juv-blue-700)}
${A} [data-role][data-tone="band"] [data-part="note"]{color:var(--juv-on-dark-soft)}
/* The byline. */
${A} [data-role="story"][data-variant="center"]:has([data-part="portrait"]) [data-part="copy"]{flex-direction:row;align-items:center;gap:16px;padding:18px 22px;border:1px solid var(--juv-line);border-radius:var(--juv-r-pill);background-color:var(--juv-surface);background-image:var(--juv-paper-grain);box-shadow:var(--juv-depth-sm);max-width:none;align-self:flex-start}
${A} [data-role="story"] [data-part="portrait"]{flex:none;width:64px;height:64px;border-radius:50%;object-fit:cover;box-shadow:var(--juv-depth-sm)}
${A} [data-role="story"][data-variant="center"]:has([data-part="portrait"]) [data-part="lines"]{display:block;max-width:none}
${A} [data-role="story"][data-variant="center"]:has([data-part="portrait"]) [data-part="lines"] [data-part="body"]{display:inline;font-family:var(--juv-font-body);font-size:var(--juv-type-md);line-height:var(--juv-leading-body);color:var(--juv-text-2)}
${A} [data-role="story"][data-variant="center"]:has([data-part="portrait"]) [data-part="actions"]{display:inline-flex;margin-left:6px}
${A} [data-role="story"][data-variant="center"]:has([data-part="portrait"]) [data-part="copy"]>[data-part="text"]{display:block}
@container (max-width:600px){${A} [data-role="story"][data-variant="center"]:has([data-part="portrait"]) [data-part="copy"]{flex-wrap:wrap;border-radius:var(--juv-r-lg);align-items:flex-start}${A} [data-role="story"][data-variant="center"]:has([data-part="portrait"]) [data-part="lines"]{flex:1 1 180px}${A} [data-role="story"][data-variant="center"]:has([data-part="portrait"]) [data-part="actions"]{flex-basis:100%;margin-left:0}}

/* PEOPLE (components/space/Person): a round photo (84px) with a fine earth ring, the serif name, the role as a label, one line. The
 * founder version sets the one person in full beside a larger round portrait. */
${A} [data-role="people"] [data-part="list"]{gap:24px}
${A} [data-role="people"][data-role] [data-part="item"]{display:grid;grid-template-columns:auto minmax(0,1fr);gap:18px;align-items:start;padding:0;background:none;border:0;box-shadow:none}
${A} [data-role="people"][data-role] [data-part="media"]{width:84px;height:84px;border-radius:50%;--rb-ratio:1/1;border:1px solid var(--juv-line);box-shadow:var(--juv-depth-sm)}
${A} [data-role="people"][data-role] [data-part="media"] img{aspect-ratio:1;border-radius:50%;object-position:50% 22%}
${A} [data-role="people"] [data-part="text"]{display:flex;flex-direction:column;gap:6px;min-width:0}
${A} [data-role="people"] [data-part="role"]{margin:0;${LABEL};font-size:var(--juv-type-micro);color:var(--juv-text-earth)}
${A} [data-role="people"] [data-part="body"]{font-size:var(--juv-type-md)}
${A} [data-role="people"][data-variant="founder"][data-role] [data-part="media"]{width:140px;height:140px}
${A} [data-role="people"][data-variant="grid"][data-role] [data-part="item"]{padding:22px;${PAPER}}

/* GALLERY. Mosaic and grid (.juv-mosaic, .juv-figure-grid): 4:3 photos in hairline frames with a resting shadow, each with its label
 * under it. One photo (the forks after the steps) runs 16:5 across the column. The strip is a sideways row of the same frames. */
${A} [data-role="gallery"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:24px}
@container (max-width:1099px){${A} [data-role="gallery"] [data-part="list"]{grid-template-columns:repeat(2,minmax(0,1fr))}}
${A} [data-role="gallery"][data-role] [data-part="item"]{display:flex;flex-direction:column;gap:10px;margin:0;min-width:0}
${A} [data-role="gallery"][data-role] [data-part="media"]{--rb-ratio:4/3;width:100%;height:auto}
${A} [data-role="gallery"][data-role] [data-part="media"] img{aspect-ratio:4/3;object-position:50% 50%}
${A} [data-role="gallery"] [data-part="caption"]{margin:0;font-family:var(--juv-font-body);font-size:var(--juv-type-sm);line-height:var(--juv-leading-body);color:var(--juv-text-muted)}
${A} [data-role="gallery"][data-tone="band"] [data-part="caption"]{color:var(--juv-on-dark-muted)}
${A} [data-role="gallery"] [data-part="list"]:has([data-part="item"]:only-child){grid-template-columns:minmax(0,1fr)}
${A} [data-role="gallery"][data-role] [data-part="item"]:only-child [data-part="media"]{--rb-ratio:16/9}
${A} [data-role="gallery"][data-role] [data-part="item"]:only-child [data-part="media"] img{aspect-ratio:16/9}
@container (min-width:760px){${A} [data-role="gallery"][data-role] [data-part="item"]:only-child [data-part="media"]{--rb-ratio:16/5}${A} [data-role="gallery"][data-role] [data-part="item"]:only-child [data-part="media"] img{aspect-ratio:16/5}}
${A} [data-role="gallery"][data-tone="band"][data-role] [data-part="media"]{border-color:color-mix(in srgb,var(--juv-paper-50) 16%,transparent)}
${A} [data-role="gallery"][data-variant="mosaic"] [data-part="list"]{grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-flow:dense}
${A} [data-role="gallery"][data-variant="mosaic"][data-role] [data-part="item"]:first-child{grid-column:span 2;grid-row:span 2}
${A} [data-role="gallery"][data-variant="mosaic"][data-role] [data-part="item"]:first-child [data-part="media"] img{aspect-ratio:auto;height:100%}
${A} [data-role="gallery"][data-variant="carousel"] [data-part="list"]{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;gap:24px;padding-bottom:8px}
${A} [data-role="gallery"][data-variant="carousel"][data-role] [data-part="item"]{flex:0 0 min(320px,80%);scroll-snap-align:start}

/* STATS (components/space/Stats): two to four true figures in the headline serif, each under an ink rule with its label. Cards put each
 * on resting paper; on the night band the figures turn amber. */
${A} [data-role="stats"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr));gap:20px 36px}
${A} [data-role="stats"][data-role] [data-part="item"]{display:flex;flex-direction:column;gap:4px;padding:14px 0 0;border:0;border-top:1px solid var(--juv-line-strong);background:none;box-shadow:none;text-align:start}
${A} [data-role="stats"][data-role] [data-part="value"]{${HEADING};font-size:var(--juv-type-2xl);line-height:var(--juv-leading-tight);color:var(--juv-text-earth)}
${A} [data-role="stats"][data-role] [data-part="label"]{font-family:var(--juv-font-body);font-weight:400;font-size:var(--juv-type-ui);letter-spacing:0;text-transform:none;line-height:var(--juv-leading-snug);color:var(--juv-text-2)}
${A} [data-role="stats"][data-variant="cards"][data-role] [data-part="item"]{padding:20px;${PAPER}}
${A} [data-role="stats"][data-tone="band"][data-role] [data-part="item"]{border-top-color:color-mix(in srgb,var(--juv-paper-50) 40%,transparent)}
${A} [data-role="stats"][data-tone="band"][data-role] [data-part="value"]{color:var(--juv-glow-soft)}
${A} [data-role="stats"][data-tone="band"][data-role] [data-part="label"]{color:var(--juv-on-dark-soft)}

/* GATHERINGS (components/space/EventRow): ruled rows on a sheet, a date chip (month as a label over the day in the serif), the serif
 * title and the time and place. With none, the honest empty line. */
${A} [data-role="gatherings"] [data-part="list"]{list-style:none;margin:0;padding:6px clamp(18px,3vw,32px);display:flex;flex-direction:column;${SHEET}}
${A} [data-role="gatherings"][data-role] [data-part="item"]{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px 22px;align-items:center;padding:16px 0;border:0;border-top:1px solid var(--juv-line);background:none;box-shadow:none}
${A} [data-role="gatherings"][data-role] [data-part="item"]:first-child{border-top:0}
${A} [data-role="gatherings"] [data-part="date"]{display:flex;flex-direction:column;align-items:center;justify-content:center;width:60px;height:64px;border-radius:var(--juv-r-md);background:var(--juv-earth-100);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--juv-earth-900) 7%,transparent);flex:none}
${A} [data-role="gatherings"] [data-part="date"] b{${LABEL};font-size:var(--juv-type-micro);color:var(--juv-text-earth)}
${A} [data-role="gatherings"] [data-part="date"] span{${HEADING};font-size:var(--juv-type-xl);line-height:1;color:var(--juv-text)}
${A} [data-role="gatherings"] [data-part="text"]{display:flex;flex-direction:column;gap:4px;min-width:0}
${A} [data-role="gatherings"] [data-part="empty"]{display:flex;align-items:center;gap:16px;margin:0;padding:22px 24px;border:1px solid var(--juv-line);border-radius:var(--juv-r-lg);background:color-mix(in srgb,var(--juv-paper-0) 55%,transparent);font-size:var(--juv-type-md);color:var(--juv-text-2)}
${A} [data-role="gatherings"][data-variant="cards"] [data-part="list"]{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:22px;padding:0;background:none;border:0;box-shadow:none}
${A} [data-role="gatherings"][data-variant="cards"][data-role] [data-part="item"]{display:flex;flex-direction:column;align-items:flex-start;padding:22px;${PAPER}}
${A} [data-role="gatherings"] [data-part="ribbon"]{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 16px;padding:0;list-style:none}
${A} [data-role="gatherings"] [data-part="chip"]{display:inline-flex;align-items:baseline;gap:6px;height:30px;padding:0 12px;border:1px solid var(--juv-line-strong);border-radius:var(--juv-r-pill);font-size:var(--juv-type-sm)}

/* MEMBERSHIP (components/space/PlanCard): plan cards on resting paper; the lead plan carries the amber ring and its badge on the edge;
 * the price in the serif with its period small; included lines with green checks; the lead plan's button is the accent. */
${A} [data-role="membership"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:22px;align-items:stretch}
${A} [data-role="membership"][data-role] [data-part="item"]{position:relative;display:flex;flex-direction:column;gap:14px;padding:26px 24px}
${A} [data-role="membership"][data-role] [data-part="item"][data-featured]{border-color:var(--juv-glow);box-shadow:0 0 0 3px color-mix(in srgb,var(--juv-amber-500) 30%,transparent),var(--juv-depth-md)}
${A} [data-role="membership"][data-role] [data-part="badge"]{position:absolute;top:-11px;left:22px;display:inline-flex;align-items:center;height:22px;padding:0 10px;border-radius:var(--juv-r-pill);background:var(--juv-accent);color:var(--juv-on-accent);${LABEL};font-size:var(--juv-type-micro)}
${A} [data-role="membership"] [data-part="price"]{${HEADING};font-size:var(--juv-type-2xl);line-height:var(--juv-leading-tight)}
${A} [data-role="membership"] [data-part="per"]{font-family:var(--juv-font-body);font-size:var(--juv-type-sm);color:var(--juv-text-muted)}
${A} [data-role="membership"] [data-part="features"]{list-style:none;margin:0;padding:0;flex:1;display:flex;flex-direction:column;gap:9px;font-size:var(--juv-type-ui);line-height:var(--juv-leading-snug)}
${A} [data-role="membership"] [data-part="features"] li{position:relative;padding-left:28px}
${A} [data-role="membership"] [data-part="features"] li::before{content:"";position:absolute;left:2px;top:3px;width:14px;height:8px;border-left:1.75px solid var(--juv-green-700);border-bottom:1.75px solid var(--juv-green-700);transform:rotate(-45deg)}
${A} [data-role="membership"][data-variant="table"][data-role] [data-part="item"]{border:0;border-bottom:1px solid var(--juv-line);border-radius:0;box-shadow:none;background:none;padding:22px 0}

/* CHAPTERS (components/space/GroupCard): one group per raised card, the serif name, what it is and the time and place under a hairline. */
${A} [data-role="chapters"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:22px}
${A} [data-role="chapters"][data-role] [data-part="item"]{display:flex;flex-direction:column;gap:10px;padding:22px}
${A} [data-role="chapters"][data-role] [data-part="item"] [data-part="meta"]{order:3;margin-top:auto;padding-top:12px;border-top:1px solid var(--juv-line)}
${A} [data-role="chapters"][data-variant="list"][data-role] [data-part="item"]{border:0;border-top:1px solid var(--juv-line);border-radius:0;box-shadow:none;background:none;padding:18px 0}

/* LIBRARY (components/content/Teaser): ruled link blocks, an ink rule on top, the kind as a label, the serif title that turns blue on
 * hover, a line, and the arrow. */
${A} [data-role="library"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:32px}
${A} [data-role="library"][data-role] [data-part="item"]{display:flex;flex-direction:column;gap:12px;padding:18px 0 0;border:0;border-top:1px solid var(--juv-line-strong);border-radius:0;background:none;box-shadow:none}
${A} [data-role="library"] [data-part="item"]:hover [data-part="name"]{color:var(--juv-link)}
${A} [data-role="library"] [data-part="text"]{display:flex;flex-direction:column;gap:12px}
${A} [data-role="library"] [data-part="text"]::after{content:"Read \\2192";${LABEL};color:var(--juv-text)}
${A} [data-role="library"][data-variant="list"] [data-part="list"]{grid-template-columns:minmax(0,1fr);gap:0}
${A} [data-role="library"][data-variant="list"][data-role] [data-part="item"]{border-top:1px solid var(--juv-line);padding:18px 0}

/* SHOP (components/space/ProductCard): 4:3 photos in hairline frames with the ripple field behind; the serif name turns blue on hover,
 * the line and price under it. Prices the owner has not set read "Contact for price". */
${A} [data-role="shop"] [data-part="list"]{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,180px),1fr));gap:32px 24px}
${A} [data-role="shop"][data-role] [data-part="item"]{display:flex;flex-direction:column;gap:12px;padding:0;background:none;border:0;box-shadow:none}
${A} [data-role="shop"][data-role] [data-part="media"]{--rb-ratio:4/3;transition:box-shadow var(--juv-dur) ${EASE},transform var(--juv-dur) ${EASE}}
${A} [data-role="shop"] [data-part="item"]:hover [data-part="media"]{box-shadow:var(--juv-depth-md);transform:translateY(-2px)}
${A} [data-role="shop"] [data-part="item"]:hover [data-part="name"]{color:var(--juv-link)}
${A} [data-role="shop"] [data-part="text"]{display:flex;flex-direction:column;gap:6px;padding:0}
${A} [data-role="shop"][data-role] [data-part="badge"]{align-self:flex-start;display:inline-flex;align-items:center;height:22px;padding:0 10px;border-radius:var(--juv-r-pill);background:var(--juv-paper200,var(--juv-paper-200));color:var(--juv-text);${LABEL};font-size:var(--juv-type-micro)}
${A} [data-role="shop"][data-role] [data-part="price"]{padding:0;font-family:var(--juv-font-body);font-size:var(--juv-type-md);color:var(--juv-text)}
${A} [data-role="shop"] [data-part="tabs"]{display:inline-flex;gap:26px;border-bottom:1px solid var(--juv-line)}
${A} [data-role="shop"][data-role] [data-part="tab"]{padding:10px 0;border:0;border-bottom:3px solid transparent;background:none;font-family:var(--juv-font-body);font-size:var(--juv-type-ui);color:var(--juv-text-2)}
${A} [data-role="shop"][data-role] [data-part="tab"][aria-pressed="true"]{border-bottom-color:var(--juv-glow);color:var(--juv-text)}

/* BOOKING (components/space/BookingPicker, the board): the open times as ruled rows on a raised sheet, the day as a label over the time
 * in the serif, the session name and an arrow; the cards version sets each time on resting paper. The picker itself is the Space's own
 * booking page, which every Book button opens. */
${A} [data-role="booking"] [data-part="list"]{list-style:none;margin:0;padding:6px clamp(18px,3vw,32px);display:flex;flex-direction:column;${SHEET}}
${A} [data-role="booking"][data-role] [data-part="item"]{display:grid;grid-template-columns:minmax(0,10em) minmax(0,1fr) auto;gap:8px 22px;align-items:center;padding:16px 0;border:0;border-top:1px solid var(--juv-line);background:none;box-shadow:none}
${A} [data-role="booking"][data-role] [data-part="item"]:first-child{border-top:0}
${A} [data-role="booking"] [data-part="when"]{display:flex;flex-direction:column;gap:2px}
${A} [data-role="booking"] [data-part="day"]{${LABEL};font-size:var(--juv-type-micro);color:var(--juv-text-earth)}
${A} [data-role="booking"] [data-part="time"]{${HEADING};font-size:var(--juv-type-lg);color:var(--juv-text)}
@container (max-width:560px){${A} [data-role="booking"][data-role] [data-part="item"]{grid-template-columns:minmax(0,1fr) auto}${A} [data-role="booking"] [data-part="when"],${A} [data-role="booking"] [data-part="text"]{grid-column:1}${A} [data-role="booking"] [data-part="go"]{grid-column:2;grid-row:1/span 2}}
${A} [data-role="booking"] [data-part="go"]{display:inline-grid;place-items:center;width:40px;height:40px;border:1px solid var(--juv-line-strong);border-radius:var(--juv-r-pill);color:var(--juv-text)}
${A} [data-role="booking"][data-variant="cards"] [data-part="list"]{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:20px;padding:0;background:none;border:0;box-shadow:none}
${A} [data-role="booking"][data-variant="cards"][data-role] [data-part="item"]{display:flex;flex-direction:column;align-items:flex-start;padding:22px;${PAPER}}

/* CONTACT (the message form on a sheet, .juv-sheet--form): the details as label and value rows, the form fields on single ruled lines
 * like a paper form, labels as small Orbitron caps, a blue line with an amber underline on focus, and the send button in ink. */
${A} [data-role="contact"] [data-part="copy"]{display:flex;flex-direction:column;gap:24px}
${A} [data-role="contact"] [data-part="list"]{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:0;border-top:1px solid var(--juv-line)}
${A} [data-role="contact"][data-role] [data-part="item"]{display:grid;grid-template-columns:minmax(0,120px) minmax(0,1fr);gap:6px 24px;align-items:baseline;padding:16px 0;border:0;border-bottom:1px solid var(--juv-line)}
${A} [data-role="contact"] [data-part="item"] [data-part="meta"]{${LABEL};font-size:var(--juv-type-micro);color:var(--juv-text-earth)}
${A} [data-role="contact"] [data-part="item"] [data-part="value"]{font-family:var(--juv-font-body);font-size:var(--juv-type-md);color:var(--juv-text)}
${A} [data-role="contact"][data-role] [data-part="side"][data-card]{padding:clamp(22px,3vw,36px);${SHEET}}
${A} [data-role] [data-part="form"]{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:22px 28px}
${A} [data-role] [data-part="field"]{display:flex;flex-direction:column;gap:4px;min-width:0}
${A} [data-role] [data-part="field"]:has(textarea),${A} [data-role] [data-part="form"]>[data-part="cta"],${A} [data-role] [data-part="form"]>p{grid-column:1/-1}
${A} [data-role] [data-part="field"] [data-part="label"]{${LABEL};font-size:var(--juv-type-micro);color:var(--juv-text-earth)}
${A} [data-role][data-role] [data-part="input"]{width:100%;height:var(--juv-control-md);min-height:var(--juv-control-md);margin:0;padding:0 2px;border:0;border-bottom:var(--juv-border-w) solid var(--juv-field-line);border-radius:0;background:transparent;font-family:var(--juv-font-body);font-size:var(--juv-type-md);color:var(--juv-text);box-shadow:none;outline:0;transition:border-color var(--juv-dur-fast) ${EASE},box-shadow var(--juv-dur-fast) ${EASE}}
${A} [data-role][data-role] [data-part="input"]::placeholder{color:var(--juv-text-muted)}
${A} [data-role][data-role] [data-part="input"]:hover{border-bottom-color:var(--juv-line-strong)}
${A} [data-role][data-role] [data-part="input"]:focus-visible{outline:none;border-bottom-color:var(--juv-focus);box-shadow:0 2px 0 var(--juv-glow)}
${A} [data-role][data-role] textarea[data-part="input"]{height:auto;min-height:96px;padding:10px 2px;resize:vertical;line-height:var(--juv-leading-body)}
${A} [data-role][data-role] [data-part="form"] [data-part="cta"]{justify-self:start;background:var(--juv-action);color:var(--juv-on-action);border-color:transparent}
${A} [data-role][data-role] [data-part="form"] [data-part="cta"]::before{display:none}
${A} [data-role][data-role] [data-part="form"] [data-part="cta"]:hover{background:var(--juv-action-hover);color:var(--juv-on-action)}
${A} [data-role] [data-part="sent"],${A} [data-role] [data-part="status"]{font-family:var(--juv-font-body);font-size:var(--juv-type-md);color:var(--juv-text)}

/* LETTER (components/space/LetterSignup): a sign-up card on raised paper, the serif heading and a line on the left, the email on a
 * ruled line and the ink button on the right. */
${A} [data-role="letter"][data-variant="card"] [data-part="copy"],${A} [data-role="letter"][data-variant="inline"] [data-part="copy"]{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:20px 48px;align-items:end;padding:clamp(24px,3.4vw,40px);max-width:none;text-align:start;${SHEET}}
${A} [data-role="letter"] [data-part="text"]{display:flex;flex-direction:column;gap:10px;min-width:0}
${A} [data-role="letter"] [data-part="title"]{font-size:clamp(26px,3vw,var(--juv-type-2xl))}
${A} [data-role="letter"] [data-part="lead"]{font-family:var(--juv-font-body);font-style:normal;font-size:var(--juv-type-md);color:var(--juv-text-2)}
${A} [data-role="letter"][data-variant="band"]{${GROUNDED}}
${A} [data-role="letter"] [data-part="form"][data-form="letter"]{grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:16px}
${A} [data-role="letter"] [data-part="form"][data-form="letter"]>[data-part="cta"]{grid-column:auto}

/* LOCATIONS (components/space/LocationCard): the address in the serif with label rows (hours, phone, email), beside a framed photo. */
${A} [data-role="locations"] [data-part="address"]{font-style:normal;${HEADING};font-size:var(--juv-type-lg);line-height:var(--juv-leading-snug);color:var(--juv-text)}
${A} [data-role="locations"] [data-part="list"]{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;border-top:1px solid var(--juv-line)}
${A} [data-role="locations"][data-role] [data-part="item"]{display:grid;grid-template-columns:minmax(0,100px) minmax(0,1fr);gap:6px 20px;padding:12px 0;border-bottom:1px solid var(--juv-line)}
${A} [data-role="locations"] [data-part="item"] [data-part="meta"]{${LABEL};font-size:var(--juv-type-micro);color:var(--juv-text-earth)}
${A} [data-role="locations"][data-variant="card"] [data-part="copy"]{padding:clamp(22px,3vw,36px);${SHEET}}

/* BUSINESS (components/content/TermList): ruled rows, the name in the serif, the line beside it. */
${A} [data-role="business"] [data-part="list"]{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;border-top:1px solid var(--juv-line)}
${A} [data-role="business"][data-role] [data-part="item"]{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.6fr);gap:6px 24px;align-items:baseline;padding:18px 0;border:0;border-bottom:1px solid var(--juv-line);background:none;box-shadow:none}
@container (max-width:760px){${A} [data-role="business"][data-role] [data-part="item"]{grid-template-columns:minmax(0,1fr)}}
${A} [data-role="business"][data-variant="grid"] [data-part="list"]{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:20px;border:0}
${A} [data-role="business"][data-variant="grid"][data-role] [data-part="item"]{display:flex;flex-direction:column;padding:22px;${PAPER}}

/* MOTION (tokens/effects.css): the strike, the emanating ring; everything stops under reduced motion or the Motion dial off. */
@keyframes juv-strike{from{box-shadow:0 0 0 0 color-mix(in srgb,var(--juv-ink-900) 45%,transparent)}to{box-shadow:0 0 0 12px transparent}}
@keyframes juv-emanate{0%{transform:scale(1);opacity:.7}100%{transform:scale(1.75);opacity:0}}
${A}[data-motion="off"] *{animation:none!important;transition:none!important}
@media (prefers-reduced-motion:reduce){${A} *{transition:none!important;animation:none!important}}
/* NIGHT (kit/tokens.json night): the page goes deep brown with cream ink; the earth and night bands keep their own dark grounds. */
${NIGHT} [data-role][data-card],${NIGHT} [data-role] [data-card]{box-shadow:var(--juv-depth-sm)}
${NIGHT} .hs-pill{border-bottom-color:var(--juv-line)}
`
