// THE TRAVEL KIT SHEET (LIVE-3231). The design export's ui_kits/site/travel.css then modern.css (two layers, the second wins), ported
// by script and embedded here unedited: every export token `--x` is `--tv-x` (the type sizes `--tv-fs-*`), every selector is scoped
// under [data-house-theme="travel"], and the export's `.tv` root is that marker itself. Class names stay as the export writes them.
// The only lines the port adds are the token-ok notes above a mask image's opaque stop. Never retype a rule here: change the export and port it again. Loads after the token sheet (components/sites/travel-css.ts).

export const TRAVEL_KIT_CSS = `/* Travel kit classes, layer 1 of 2: atoms, cards, forms and the base of every block. Later sections in this file refine earlier ones, and ui_kits/site/modern.css (layer 2) sets the final look. Read both top to bottom; the last rule wins. Tokens only, no raw colours. */
/* layout */
[data-house-theme="travel"]{--tv-ground:var(--tv-bg-canvas)}
[data-house-theme="travel"][data-ground="canvas"],[data-house-theme="travel"] [data-ground="canvas"]{--tv-ground:var(--tv-bg-canvas)}
[data-house-theme="travel"][data-ground="sunken"],[data-house-theme="travel"] [data-ground="sunken"]{--tv-ground:var(--tv-bg-sunken)}
[data-house-theme="travel"][data-ground="card"],[data-house-theme="travel"] [data-ground="card"]{--tv-ground:var(--tv-surface-card)}
[data-house-theme="travel"] .tv-wrap{width:min(100% - 2*var(--tv-gutter),var(--tv-maxw));margin-inline:auto}
[data-house-theme="travel"] .tv-sec{padding-block:var(--tv-section);background:var(--tv-bg-canvas)}
[data-house-theme="travel"] .tv-sec--sunken{background:var(--tv-bg-sunken)}
[data-house-theme="travel"] .tv-sec--tight{padding-block:calc(var(--tv-section)*.55)}
[data-house-theme="travel"] .tv-head{display:grid;gap:var(--tv-space-3);margin-bottom:var(--tv-space-7);max-width:820px}
[data-house-theme="travel"] .tv-head h2{font-size:var(--tv-display-md)}
[data-house-theme="travel"] .tv-head--row{display:flex;flex-wrap:wrap;align-items:end;justify-content:space-between;gap:var(--tv-space-5);max-width:none}
[data-house-theme="travel"] .tv-label{display:inline-flex;align-items:center;gap:8px;font:600 var(--tv-fs-xs)/1.3 var(--tv-font-sans);color:var(--tv-text-muted);letter-spacing:.01em}
[data-house-theme="travel"] .tv-label--accent{color:var(--tv-accent)}
[data-house-theme="travel"] .tv-label--accent::before{content:"";width:22px;height:2px;flex:none;background:radial-gradient(circle,currentColor 1px,transparent 1.4px) 0 50%/6px 2px repeat-x}
[data-house-theme="travel"] .tv-lead{font-size:var(--tv-fs-xl);line-height:1.5;color:var(--tv-text-body)}
[data-house-theme="travel"] .tv-muted{color:var(--tv-text-muted)}[data-house-theme="travel"] .tv-small{font-size:var(--tv-fs-sm)}[data-house-theme="travel"] .tv-xs{font-size:var(--tv-fs-xs)}
[data-house-theme="travel"] .tv-grid{display:grid;gap:var(--tv-space-6);grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))}
[data-house-theme="travel"] .tv-grid--2{grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))}
[data-house-theme="travel"] .tv-grid--plans{grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}
[data-house-theme="travel"] .tv-grid--4{grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr))}
[data-house-theme="travel"] .tv-split{display:grid;gap:clamp(28px,5vw,72px);grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));align-items:start}
[data-house-theme="travel"] .tv-stack{display:grid;gap:var(--tv-space-4)}[data-house-theme="travel"] .tv-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--tv-space-3)}
/* atoms */
[data-house-theme="travel"] .tv-btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:var(--tv-tap);padding:0 22px;border:0;border-radius:var(--tv-radius-control);background:var(--tv-action-primary);color:var(--tv-action-primary-text)!important;font:600 var(--tv-fs-md)/1 var(--tv-font-sans);text-decoration:none;cursor:pointer;transition:background var(--tv-dur) var(--tv-ease),transform var(--tv-dur) var(--tv-ease)}
[data-house-theme="travel"] .tv-btn:hover{background:var(--tv-action-primary-hover)}[data-house-theme="travel"] .tv-btn:active{transform:translateY(1px)}
[data-house-theme="travel"] .tv-btn--quiet{background:transparent;color:var(--tv-text-strong)!important;box-shadow:inset 0 0 0 1.5px var(--tv-border-strong)}
[data-house-theme="travel"] .tv-btn--quiet:hover{background:var(--tv-accent-soft)}
[data-house-theme="travel"] .tv-btn--ghost{background:transparent;color:var(--tv-text-link)!important;padding:0 6px}
[data-house-theme="travel"] .tv-btn--ghost:hover{background:transparent;color:var(--tv-text-strong)!important}
[data-house-theme="travel"] .tv-btn--lg{min-height:52px;padding:0 28px;font-size:var(--tv-fs-lg)}[data-house-theme="travel"] .tv-btn--block{width:100%}
[data-house-theme="travel"] .tv-btn[disabled],[data-house-theme="travel"] .tv-btn[aria-disabled="true"]{background:var(--tv-bg-sunken);color:var(--tv-text-muted)!important;box-shadow:none;cursor:not-allowed}
[data-house-theme="travel"] .tv-chip{display:inline-flex;align-items:center;gap:6px;min-height:26px;padding:0 10px;border-radius:var(--tv-radius-pill);background:var(--tv-accent-soft);color:var(--tv-accent);font:600 var(--tv-fs-xs)/1 var(--tv-font-sans);white-space:nowrap}
[data-house-theme="travel"] .tv-chip--few{background:var(--tv-action-soft);color:var(--tv-action-primary-hover)}
[data-house-theme="travel"][data-time="night"] .tv-chip--few,[data-house-theme="travel"] [data-time="night"] .tv-chip--few{color:var(--tv-action-primary)}
[data-house-theme="travel"] .tv-chip--out,[data-house-theme="travel"] .tv-chip--closed,[data-house-theme="travel"] .tv-chip--past{background:var(--tv-bg-sunken);color:var(--tv-text-muted);box-shadow:inset 0 0 0 1px var(--tv-border-hair)}
[data-house-theme="travel"] .tv-chip--gold{background:var(--tv-accent-2-soft);color:var(--tv-accent-2-text)}
[data-house-theme="travel"] .tv-sample{display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border:1px dashed var(--tv-border-strong);border-radius:var(--tv-radius-pill);font:600 var(--tv-fs-xs)/1.2 var(--tv-font-sans);color:var(--tv-text-muted);background:var(--tv-surface-card);vertical-align:middle;white-space:nowrap}
[data-house-theme="travel"] .tv-samplebar{display:flex;justify-content:center;gap:10px;padding:8px var(--tv-gutter);background:var(--tv-bg-sunken);color:var(--tv-text-muted);font:500 var(--tv-fs-xs)/1.4 var(--tv-font-sans);text-align:center;border-bottom:1px dashed var(--tv-border-strong)}
[data-house-theme="travel"] .tv-ic{width:20px;height:20px;flex:none;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
[data-house-theme="travel"] .tv-mark{flex:none;color:var(--tv-accent)}
[data-house-theme="travel"] .tv-avatar{display:grid;place-items:center;width:56px;aspect-ratio:1;border-radius:50%;flex:none;background:var(--tv-accent-soft);color:var(--tv-accent);font:var(--tv-display-weight) 22px/1 var(--tv-font-display);overflow:hidden}
[data-house-theme="travel"] .tv-avatar img{width:100%;height:100%;object-fit:cover}
[data-house-theme="travel"] .tv-avatar--sm{width:36px;font-size:15px}[data-house-theme="travel"] .tv-avatar--lg{width:88px;font-size:36px}
[data-house-theme="travel"] .tv-avatar--gold{background:var(--tv-accent-2-soft);color:var(--tv-accent-2-text)}
[data-house-theme="travel"] .tv-faces{display:flex}[data-house-theme="travel"] .tv-faces .tv-avatar{box-shadow:0 0 0 3px var(--tv-ground,var(--tv-bg-canvas))}[data-house-theme="travel"] .tv-faces .tv-avatar+.tv-avatar{margin-left:-10px}
/* marks: stamp, route, perforation */
[data-house-theme="travel"] .tv-stamp{display:grid;place-content:center;justify-items:center;width:92px;aspect-ratio:1;border-radius:50%;border:2px solid currentColor;outline:1px dashed currentColor;outline-offset:-7px;color:var(--tv-action-primary);transform:rotate(-9deg);font-family:var(--tv-font-sans);text-align:center;line-height:1;flex:none;opacity:.92}
[data-house-theme="travel"][data-time="day"] .tv-stamp,[data-house-theme="travel"] [data-time="day"] .tv-stamp,[data-house-theme="travel"]:not([data-time="night"]) .tv-stamp{color:var(--tv-coral-600)}
[data-house-theme="travel"] .tv-stamp b{font:var(--tv-display-weight) 28px/1 var(--tv-font-display);margin:2px 0}
[data-house-theme="travel"] .tv-stamp span{font-size:13px;font-weight:700;letter-spacing:.04em}
[data-house-theme="travel"] .tv-stamp--gold{color:var(--tv-accent-2-text)!important}[data-house-theme="travel"] .tv-stamp--teal{color:var(--tv-accent)!important}
[data-house-theme="travel"] .tv-route{display:block;height:2px;border:0;margin:0;background:radial-gradient(circle,currentColor 1px,transparent 1.4px) 0 50%/9px 2px repeat-x;color:var(--tv-border-strong)}
[data-house-theme="travel"] .tv-route--v{width:2px;height:auto;background:radial-gradient(circle,currentColor 1px,transparent 1.4px) 50% 0/2px 9px repeat-y}
@media(prefers-reduced-motion:no-preference){[data-house-theme="travel"] .tv-draw{animation:tv-draw var(--tv-dur-route) var(--tv-ease) both}}
@keyframes tv-draw{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
[data-house-theme="travel"] .tv-perf{position:relative;border-top:2px dotted var(--tv-border-strong)}
[data-house-theme="travel"] .tv-perf::before,[data-house-theme="travel"] .tv-perf::after{content:"";position:absolute;top:-11px;width:20px;height:20px;border-radius:50%;background:var(--tv-ground,var(--tv-bg-canvas))}
[data-house-theme="travel"] .tv-perf::before{left:-10px}[data-house-theme="travel"] .tv-perf::after{right:-10px}
/* photos */
[data-house-theme="travel"] .tv-ph{position:relative;display:block;overflow:hidden;background:var(--tv-bg-sunken);border-radius:var(--tv-radius-photo);aspect-ratio:4/3;margin:0}
[data-house-theme="travel"] .tv-ph img{width:100%;height:100%;object-fit:cover}
[data-house-theme="travel"] .tv-ph--169{aspect-ratio:16/9}[data-house-theme="travel"] .tv-ph--45{aspect-ratio:4/5}[data-house-theme="travel"] .tv-ph--11{aspect-ratio:1}[data-house-theme="travel"] .tv-ph--32{aspect-ratio:3/2}
[data-house-theme="travel"] .tv-ph .tv-sample{position:absolute;left:10px;bottom:10px}
[data-house-theme="travel"] .tv-ph--empty{display:grid;place-content:center;justify-items:center;gap:8px;color:var(--tv-text-muted);font:500 var(--tv-fs-xs)/1.3 var(--tv-font-sans);box-shadow:inset 0 0 0 1px var(--tv-border-hair)}
[data-house-theme="travel"] .tv-postcard{display:block;background:var(--tv-photo-frame);padding:10px 10px 12px;box-shadow:var(--tv-shadow-soft);border-radius:3px;margin:0}
[data-house-theme="travel"] .tv-postcard .tv-ph{border-radius:1px;aspect-ratio:3/2}
[data-house-theme="travel"] .tv-postcard figcaption{padding-top:8px;font:500 var(--tv-fs-xs)/1.3 var(--tv-font-sans);color:var(--tv-ink-500)}
/* card: only for a distinct object */
[data-house-theme="travel"] .tv-card{background:var(--tv-surface-card);border-radius:var(--tv-radius-card);box-shadow:var(--tv-shadow-soft);overflow:hidden}
[data-house-theme="travel"] .tv-card--pad{padding:var(--tv-space-5)}
[data-house-theme="travel"] a.tv-card{display:block;text-decoration:none;color:inherit;transition:box-shadow var(--tv-dur) var(--tv-ease),transform var(--tv-dur) var(--tv-ease)}
[data-house-theme="travel"] a.tv-card:hover{box-shadow:var(--tv-shadow-lift);transform:translateY(-2px);color:inherit}
[data-house-theme="travel"] a.tv-card,[data-house-theme="travel"] a.tv-place,[data-house-theme="travel"] a.tv-prod,[data-house-theme="travel"] a.tv-post,[data-house-theme="travel"] a.tv-split,[data-house-theme="travel"] .tv-agenda>a{color:inherit}
/* the trip ticket */
[data-house-theme="travel"] .tv-trip{display:flex;flex-direction:column;position:relative}
[data-house-theme="travel"] .tv-trip .tv-ph{border-radius:0}
[data-house-theme="travel"] .tv-trip__body{padding:var(--tv-space-5);display:grid;gap:10px;flex:1;align-content:start}
[data-house-theme="travel"] .tv-trip__body h3{font-size:var(--tv-display-sm)}
[data-house-theme="travel"] .tv-trip__chip{position:absolute;top:12px;left:12px;background:var(--tv-surface-card);border-radius:var(--tv-radius-pill);display:inline-flex}
[data-house-theme="travel"] .tv-pill{min-height:var(--tv-tap);padding:0 16px;border:1.5px solid var(--tv-border-strong);border-radius:var(--tv-radius-pill);background:transparent;color:var(--tv-text-strong);font:600 var(--tv-fs-sm)/1 var(--tv-font-sans);cursor:pointer}
[data-house-theme="travel"] .tv-pill[aria-pressed="true"]{background:var(--tv-accent);border-color:var(--tv-accent);color:var(--tv-bg-canvas)}
[data-house-theme="travel"] .tv-filters{display:grid;gap:10px;padding-bottom:var(--tv-space-5)}
[data-house-theme="travel"] .tv-stub{display:grid;grid-template-columns:repeat(3,auto);justify-content:space-between;gap:var(--tv-space-4);padding:var(--tv-space-4) var(--tv-space-5) var(--tv-space-5)}
[data-house-theme="travel"] .tv-stub dt{font:600 var(--tv-fs-xs)/1.3 var(--tv-font-sans);color:var(--tv-text-muted)}
[data-house-theme="travel"] .tv-stub dd{margin:2px 0 0;font:600 var(--tv-fs-md)/1.3 var(--tv-font-sans);color:var(--tv-text-strong)}
[data-house-theme="travel"] .tv-stub dd .tv-sample{margin-left:4px;padding:1px 6px}
@media(max-width:480px){[data-house-theme="travel"] .tv-stub{gap:10px}[data-house-theme="travel"] .tv-stub dd .tv-sample{display:table;margin:4px 0 0}}
[data-house-theme="travel"] .tv-trip--past .tv-ph img{filter:grayscale(.5) contrast(.95)}
[data-house-theme="travel"] .tv-trip--wide{flex-direction:row;flex-wrap:wrap}
[data-house-theme="travel"] .tv-trip--wide>.tv-ph{flex:1.4 1 340px;aspect-ratio:auto;min-height:300px}
[data-house-theme="travel"] .tv-trip--wide>.tv-trip__side{flex:1 1 320px;display:flex;flex-direction:column}
[data-house-theme="travel"] .tv-trip--wide .tv-trip__body{padding:clamp(24px,3vw,40px)}
[data-house-theme="travel"] .tv-trip--wide .tv-trip__body h3{font-size:var(--tv-display-md)}
[data-house-theme="travel"] .tv-trip--wide .tv-stub{padding:var(--tv-space-5) clamp(24px,3vw,40px)}
@media(min-width:820px){[data-house-theme="travel"] .tv-trip--wide>.tv-trip__side{position:relative;border-left:2px dotted var(--tv-border-strong)}
[data-house-theme="travel"] .tv-trip--wide>.tv-trip__side::before,[data-house-theme="travel"] .tv-trip--wide>.tv-trip__side::after{content:"";position:absolute;left:-11px;width:20px;height:20px;border-radius:50%;background:var(--tv-ground,var(--tv-bg-canvas));z-index:1}
[data-house-theme="travel"] .tv-trip--wide>.tv-trip__side::before{top:-10px}[data-house-theme="travel"] .tv-trip--wide>.tv-trip__side::after{bottom:-10px}
[data-house-theme="travel"] .tv-trip--wide .tv-stub.tv-perf::before{display:none}}
[data-house-theme="travel"] .tv-trip__foot{padding:0 clamp(24px,3vw,40px) clamp(24px,3vw,40px);display:flex;flex-wrap:wrap;gap:12px;align-items:center}
/* rooms */
[data-house-theme="travel"] .tv-room{display:flex;flex-direction:column}
[data-house-theme="travel"] .tv-room__body{padding:var(--tv-space-5);display:grid;gap:8px;flex:1;align-content:start}
[data-house-theme="travel"] .tv-room__body h3{font-size:var(--tv-display-xs)}
[data-house-theme="travel"] .tv-room__price{font:var(--tv-display-weight) var(--tv-display-sm)/1 var(--tv-font-display);color:var(--tv-text-strong);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
[data-house-theme="travel"] .tv-room__foot{padding:var(--tv-space-4) var(--tv-space-5) var(--tv-space-5);display:grid;gap:12px;justify-items:start}
[data-house-theme="travel"] .tv-holdnote{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;align-items:start;margin-top:var(--tv-space-6);padding-top:var(--tv-space-5);border-top:1px solid var(--tv-border-hair);max-width:720px}
[data-house-theme="travel"] .tv-holdnote b{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--tv-accent);color:var(--tv-accent);font:600 var(--tv-fs-xs)/1 var(--tv-font-sans)}
/* people */
[data-house-theme="travel"] .tv-hosts{display:grid;gap:var(--tv-space-6);grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
[data-house-theme="travel"] .tv-host{display:grid;gap:14px;justify-items:start;align-content:start;padding-top:var(--tv-space-5);border-top:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-host--row{padding-top:0;border-top:0}
[data-house-theme="travel"] .tv-host h3{font-size:var(--tv-display-xs)}
[data-house-theme="travel"] .tv-host--row{grid-template-columns:auto 1fr;align-items:center}
/* postcard note (review) */
[data-house-theme="travel"] .tv-note{background:var(--tv-photo-frame);color:var(--tv-ink-700);padding:22px;border-radius:3px;box-shadow:var(--tv-shadow-soft);display:grid;grid-template-columns:1fr auto;gap:16px;align-items:start}
[data-house-theme="travel"] .tv-note p{font:var(--tv-display-weight) var(--tv-fs-xl)/1.4 var(--tv-font-display);color:var(--tv-ink-900)}
[data-house-theme="travel"] .tv-note footer{grid-column:1/-1;display:flex;justify-content:space-between;align-items:center;gap:12px;padding-top:14px;border-top:1px solid color-mix(in srgb,var(--tv-ink-900) 12%,transparent);font:500 var(--tv-fs-xs)/1.3 var(--tv-font-sans);color:var(--tv-ink-500)}
[data-house-theme="travel"] .tv-note .tv-stamp{width:64px;color:var(--tv-coral-600)!important}[data-house-theme="travel"] .tv-note .tv-stamp b{font-size:18px}[data-house-theme="travel"] .tv-note .tv-stamp span{font-size:13px;transform:scale(.8)}
[data-house-theme="travel"] .tv-note .tv-sample{background:transparent;color:var(--tv-ink-500);border-color:color-mix(in srgb,var(--tv-ink-900) 32%,transparent)}
[data-house-theme="travel"] .tv-wall{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:var(--tv-space-5);align-items:start}

[data-house-theme="travel"] .tv-quote{display:grid;gap:var(--tv-space-5);max-width:980px}
[data-house-theme="travel"] .tv-quote blockquote{margin:0;font:var(--tv-display-weight) var(--tv-display-md)/1.2 var(--tv-font-display);color:var(--tv-text-strong);text-wrap:balance}
[data-house-theme="travel"] .tv-figs{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:var(--tv-space-6)}
[data-house-theme="travel"] .tv-figs b{display:block;font:var(--tv-display-weight) var(--tv-display-lg)/1 var(--tv-font-display);color:var(--tv-text-strong)}
/* forms */
[data-house-theme="travel"] .tv-field{display:grid;gap:6px}
[data-house-theme="travel"] .tv-field label{font:600 var(--tv-fs-sm)/1.3 var(--tv-font-sans);color:var(--tv-text-strong)}
[data-house-theme="travel"] .tv-input{width:100%;min-height:48px;padding:11px 14px;border:1.5px solid var(--tv-border-strong);border-radius:var(--tv-radius-control);background:var(--tv-surface-raised);color:var(--tv-text-strong);font:400 var(--tv-fs-md)/1.4 var(--tv-font-sans)}
[data-house-theme="travel"] .tv-input::placeholder{color:var(--tv-text-faint)}
[data-house-theme="travel"] .tv-input:focus{outline:2px solid var(--tv-focus-ring);outline-offset:1px;border-color:var(--tv-focus-ring)}
[data-house-theme="travel"] textarea.tv-input{min-height:120px;resize:vertical}
[data-house-theme="travel"] .tv-inline{display:flex;flex-wrap:wrap;gap:10px}[data-house-theme="travel"] .tv-inline .tv-input{flex:1 1 220px;width:auto}
/* chrome */
[data-house-theme="travel"] .tv-header{position:sticky;top:0;z-index:20;background:color-mix(in srgb,var(--tv-bg-canvas) 92%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-header__in{display:flex;align-items:center;gap:var(--tv-space-5);min-height:68px}
[data-house-theme="travel"] .tv-logo{font:var(--tv-display-weight) 22px/1 var(--tv-font-display);color:var(--tv-text-strong)!important;text-decoration:none;display:inline-flex;align-items:center;gap:8px;margin-right:auto;white-space:nowrap}
[data-house-theme="travel"] .tv-nav{display:flex;gap:4px}
[data-house-theme="travel"] .tv-nav a{display:inline-flex;align-items:center;min-height:var(--tv-tap);padding:0 12px;color:var(--tv-text-body);text-decoration:none;font:500 var(--tv-fs-md)/1 var(--tv-font-sans);border-radius:var(--tv-radius-control)}
[data-house-theme="travel"] .tv-nav a:hover{color:var(--tv-text-strong);background:var(--tv-accent-soft)}
[data-house-theme="travel"] .tv-nav a[aria-current]{color:var(--tv-text-strong);box-shadow:inset 0 -2px 0 var(--tv-accent);border-radius:0}
[data-house-theme="travel"] .tv-burger{display:none;width:var(--tv-tap);height:var(--tv-tap);place-items:center;border:0;background:transparent;color:var(--tv-text-strong);cursor:pointer;border-radius:var(--tv-radius-control)}
[data-house-theme="travel"] .tv-menu{display:none;border-top:1px solid var(--tv-border-hair);padding:8px var(--tv-gutter) 20px}
[data-house-theme="travel"] .tv-menu a{display:flex;align-items:center;min-height:52px;font:var(--tv-display-weight) 24px/1.1 var(--tv-font-display);color:var(--tv-text-strong);text-decoration:none;border-bottom:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-menu .tv-btn{margin-top:16px;width:100%;font-family:var(--tv-font-sans);font-size:var(--tv-fs-md);border:0;color:var(--tv-action-primary-text)}
@media(max-width:900px){[data-house-theme="travel"] .tv-nav,[data-house-theme="travel"] .tv-header .tv-btn--call{display:none}[data-house-theme="travel"] .tv-burger{display:grid}[data-house-theme="travel"] .tv-header.is-open .tv-menu{display:block}}
[data-house-theme="travel"] .tv-footer{background:var(--tv-bg-sunken);padding-block:var(--tv-space-8) var(--tv-space-6);font-size:var(--tv-fs-md)}
[data-house-theme="travel"] .tv-footer__grid{display:grid;gap:var(--tv-space-6);grid-template-columns:1.2fr 1fr .8fr 1.5fr}
@media(max-width:820px){[data-house-theme="travel"] .tv-footer__grid{grid-template-columns:1fr 1fr}}
@media(max-width:520px){[data-house-theme="travel"] .tv-footer__grid{grid-template-columns:1fr}}
[data-house-theme="travel"] .tv-footer h4{font:600 var(--tv-fs-sm)/1.3 var(--tv-font-sans);letter-spacing:0;color:var(--tv-text-strong);margin-bottom:10px}
[data-house-theme="travel"] .tv-footer ul{list-style:none;margin:0;padding:0;display:grid;gap:2px}
[data-house-theme="travel"] .tv-footer li a{display:inline-flex;align-items:center;min-height:36px;color:var(--tv-text-body);text-decoration:none}[data-house-theme="travel"] .tv-footer li a:hover{text-decoration:underline}
[data-house-theme="travel"] .tv-footer__base{display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;margin-top:var(--tv-space-7);padding-top:var(--tv-space-5);border-top:1px solid var(--tv-border-hair);font-size:var(--tv-fs-xs);color:var(--tv-text-muted)}
[data-house-theme="travel"] .tv-pagehead{padding-block:clamp(40px,6vw,88px) clamp(28px,4vw,56px)}
[data-house-theme="travel"] .tv-pagehead h1{font-size:var(--tv-display-lg);margin-top:10px}[data-house-theme="travel"] .tv-pagehead p{margin-top:16px}
[data-house-theme="travel"] .tv-bookbar{position:sticky;bottom:0;z-index:15;display:none;align-items:center;gap:12px;padding:10px var(--tv-gutter) calc(10px + env(safe-area-inset-bottom));background:var(--tv-surface-raised);box-shadow:0 -1px 0 var(--tv-border-hair),0 -10px 30px -18px color-mix(in srgb,var(--tv-shadow-tint) 40%,transparent)}
[data-house-theme="travel"] .tv-bookbar div{flex:1;min-width:0;font:600 var(--tv-fs-sm)/1.3 var(--tv-font-sans);color:var(--tv-text-strong)}[data-house-theme="travel"] .tv-bookbar small{display:block;font-weight:400;color:var(--tv-text-muted);font-size:var(--tv-fs-xs)}
@media(max-width:700px){[data-house-theme="travel"] .tv-bookbar{display:flex}}
/* hero */
[data-house-theme="travel"] .tv-hero{position:relative}
[data-house-theme="travel"] .tv-hero--full .tv-hero__photo{aspect-ratio:auto;height:clamp(420px,56vw,900px);border-radius:0}
[data-house-theme="travel"] .tv-hero--full .tv-hero__note{position:relative;margin-top:clamp(-150px,-11vw,-72px);margin-bottom:var(--tv-space-7);width:min(100%,620px);background:var(--tv-bg-canvas);padding:clamp(22px,3vw,40px) clamp(22px,3vw,40px) clamp(22px,3vw,36px) 0;border-top-right-radius:var(--tv-radius-card)}
[data-house-theme="travel"] .tv-hero--full .tv-hero__note::before{content:"";position:absolute;inset:0 100% 0 calc(-1*var(--tv-gutter) - 50vw);background:var(--tv-bg-canvas)}
[data-house-theme="travel"] .tv-hero h1{font-size:var(--tv-display-xl)}
[data-house-theme="travel"] .tv-hero--full h1{font-size:clamp(38px,5.6vw,84px)}
@media(min-width:1100px){[data-house-theme="travel"] .tv-hero--full .tv-hero__note{width:min(100%,760px)}}
[data-house-theme="travel"] .tv-hero__note .tv-stamp{position:absolute;top:-52px;right:28px;background:var(--tv-bg-canvas);box-shadow:0 0 0 6px var(--tv-bg-canvas)}
[data-house-theme="travel"] .tv-hero p{margin-top:16px}[data-house-theme="travel"] .tv-hero .tv-row{margin-top:24px}
[data-house-theme="travel"] .tv-hero--split{padding-block:clamp(28px,5vw,72px)}
[data-house-theme="travel"] .tv-hero--split .tv-hero__in{display:grid;gap:clamp(28px,5vw,72px);grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));align-items:center}
[data-house-theme="travel"] .tv-hero--split h1{font-size:var(--tv-display-lg)}
[data-house-theme="travel"] .tv-hero--stack{padding-block:clamp(28px,5vw,72px);overflow:hidden}
[data-house-theme="travel"] .tv-hero--stack .tv-hero__in{display:grid;gap:clamp(36px,5vw,72px);grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));align-items:center}
[data-house-theme="travel"] .tv-hero--stack h1{font-size:var(--tv-display-lg)}
[data-house-theme="travel"] .tv-pile{position:relative;aspect-ratio:5/4;max-width:640px;width:100%;justify-self:center}
[data-house-theme="travel"] .tv-pile .tv-postcard{position:absolute;width:66%}
[data-house-theme="travel"] .tv-pile .tv-postcard:nth-child(1){left:0;top:4%;transform:rotate(-6deg)}
[data-house-theme="travel"] .tv-pile .tv-postcard:nth-child(2){right:0;top:14%;transform:rotate(5deg)}
[data-house-theme="travel"] .tv-pile .tv-postcard:nth-child(3){left:16%;bottom:0;transform:rotate(-1.5deg);box-shadow:var(--tv-shadow-lift)}
/* steps */
[data-house-theme="travel"] .tv-steps{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:var(--tv-space-6);position:relative;counter-reset:st}
@media(max-width:860px){[data-house-theme="travel"] .tv-steps{grid-auto-flow:row;grid-template-columns:1fr 1fr;row-gap:var(--tv-space-7)}[data-house-theme="travel"] .tv-steps>.tv-route{display:none}}
@media(max-width:560px){[data-house-theme="travel"] .tv-steps{grid-template-columns:1fr;row-gap:var(--tv-space-6)}[data-house-theme="travel"] .tv-steps>.tv-route{display:block}}
[data-house-theme="travel"] .tv-steps>.tv-route{position:absolute;left:0;right:0;top:21px}
[data-house-theme="travel"] .tv-station{position:relative;display:grid;gap:10px;align-content:start;counter-increment:st}
[data-house-theme="travel"] .tv-station::before{content:counter(st);display:grid;place-items:center;width:44px;height:44px;border-radius:50%;background:var(--tv-ground);box-shadow:inset 0 0 0 2px var(--tv-accent);color:var(--tv-accent);font:var(--tv-display-weight) 20px/1 var(--tv-font-display);position:relative;z-index:1}
[data-house-theme="travel"] .tv-station h3{font-size:var(--tv-display-xs)}
@media(max-width:560px){[data-house-theme="travel"] .tv-steps>.tv-route{left:21px;right:auto;top:0;bottom:0;width:2px;height:auto;background:radial-gradient(circle,currentColor 1px,transparent 1.4px) 50% 0/2px 9px repeat-y;animation:none}[data-house-theme="travel"] .tv-station{grid-template-columns:44px 1fr;column-gap:16px}[data-house-theme="travel"] .tv-station>:not(h3){grid-column:2}[data-house-theme="travel"] .tv-station::before{grid-row:span 2}}
[data-house-theme="travel"] .tv-rows{display:grid;counter-reset:st}
[data-house-theme="travel"] .tv-rows>*{display:grid;grid-template-columns:minmax(48px,auto) minmax(0,1fr);gap:8px clamp(16px,4vw,56px);padding-block:var(--tv-space-5);border-top:1px solid var(--tv-border-hair);align-items:baseline}
[data-house-theme="travel"] .tv-rows>:last-child{border-bottom:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-rows__n{font:var(--tv-display-weight) var(--tv-display-sm)/1 var(--tv-font-display);color:var(--tv-accent)}
[data-house-theme="travel"] .tv-rows h3{font-size:var(--tv-display-xs);margin-bottom:6px}
/* agenda, timeline, list */
[data-house-theme="travel"] .tv-agenda{display:grid}
[data-house-theme="travel"] .tv-agenda>a,[data-house-theme="travel"] .tv-agenda>div{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:clamp(14px,3vw,36px);align-items:center;padding-block:var(--tv-space-5);border-top:1px solid var(--tv-border-hair);text-decoration:none;color:inherit}
[data-house-theme="travel"] .tv-agenda>:last-child{border-bottom:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-agenda>a:hover h3{color:var(--tv-text-link)}
[data-house-theme="travel"] .tv-agenda h3{font-size:var(--tv-display-xs)}
[data-house-theme="travel"] .tv-agenda .tv-stamp{width:72px;transform:rotate(-5deg)}[data-house-theme="travel"] .tv-agenda .tv-stamp b{font-size:22px}
[data-house-theme="travel"] .tv-agenda__end{display:grid;justify-items:end;gap:6px;text-align:right}
@media(max-width:600px){[data-house-theme="travel"] .tv-agenda>a,[data-house-theme="travel"] .tv-agenda>div{grid-template-columns:auto minmax(0,1fr)}[data-house-theme="travel"] .tv-agenda__end{grid-column:2;justify-items:start;text-align:left}}
[data-house-theme="travel"] .tv-season{display:grid;grid-template-columns:minmax(120px,200px) minmax(0,1fr);gap:var(--tv-space-6);padding-block:var(--tv-space-6);border-top:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-season>h3{font-size:var(--tv-display-sm);color:var(--tv-accent)}
@media(max-width:700px){[data-house-theme="travel"] .tv-season{grid-template-columns:1fr;gap:var(--tv-space-4)}}
/* itinerary */
[data-house-theme="travel"] .tv-itin{display:grid;position:relative;max-width:860px}
[data-house-theme="travel"] .tv-itin>.tv-route{position:absolute;left:21px;top:8px;bottom:8px}
[data-house-theme="travel"] .tv-day{display:grid;grid-template-columns:44px minmax(0,1fr);gap:0 20px;padding-bottom:var(--tv-space-6);position:relative}
[data-house-theme="travel"] .tv-day__n{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;background:var(--tv-ground);box-shadow:inset 0 0 0 2px var(--tv-accent);color:var(--tv-accent);font:var(--tv-display-weight) 18px/1 var(--tv-font-display)}
[data-house-theme="travel"] .tv-day h3{font-size:var(--tv-display-xs);margin:8px 0 6px}
[data-house-theme="travel"] .tv-incl{display:grid;gap:var(--tv-space-7);grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}
[data-house-theme="travel"] .tv-ticks{list-style:none;margin:14px 0 0;padding:0;display:grid;gap:10px}
[data-house-theme="travel"] .tv-ticks li{display:grid;grid-template-columns:22px 1fr;gap:10px;align-items:start}
[data-house-theme="travel"] .tv-ticks .tv-ic{margin-top:3px;color:var(--tv-success)}[data-house-theme="travel"] .tv-ticks--no .tv-ic{color:var(--tv-text-muted)}
/* faq */
[data-house-theme="travel"] .tv-acc{border-top:1px solid var(--tv-border-hair)}[data-house-theme="travel"] .tv-acc:last-child{border-bottom:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-acc summary{display:flex;justify-content:space-between;align-items:center;gap:16px;min-height:60px;padding-block:14px;cursor:pointer;list-style:none;font:600 var(--tv-fs-lg)/1.35 var(--tv-font-sans);color:var(--tv-text-strong)}
[data-house-theme="travel"] .tv-acc summary::-webkit-details-marker{display:none}
[data-house-theme="travel"] .tv-acc summary .tv-ic{transition:transform var(--tv-dur) var(--tv-ease);color:var(--tv-text-muted)}[data-house-theme="travel"] .tv-acc[open] summary .tv-ic{transform:rotate(45deg)}
[data-house-theme="travel"] .tv-acc p{padding-bottom:20px}
[data-house-theme="travel"] .tv-faq2{display:grid;gap:var(--tv-space-6) var(--tv-space-8);grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))}
[data-house-theme="travel"] .tv-faq2 h3{font:600 var(--tv-fs-lg)/1.35 var(--tv-font-sans);letter-spacing:0;margin-bottom:6px}
/* cta, statement */
[data-house-theme="travel"] .tv-cta{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr));background:var(--tv-bg-canvas);border-top:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-cta .tv-ph{border-radius:0;aspect-ratio:auto;min-height:clamp(280px,34vw,520px)}
[data-house-theme="travel"] .tv-cta__body{display:grid;align-content:center;gap:18px;padding:clamp(32px,6vw,96px)}
[data-house-theme="travel"] .tv-cta h2{font-size:var(--tv-display-lg)}
[data-house-theme="travel"] .tv-center{display:grid;justify-items:center;text-align:center;gap:18px;max-width:760px;margin-inline:auto}
[data-house-theme="travel"] .tv-center h2{font-size:var(--tv-display-lg)}
[data-house-theme="travel"] .tv-statement h2{font-size:var(--tv-display-lg);max-width:20ch}
[data-house-theme="travel"] .tv-statement--photo{display:grid}
[data-house-theme="travel"] .tv-statement--photo .tv-ph{border-radius:0;aspect-ratio:auto;height:clamp(300px,40vw,640px)}
[data-house-theme="travel"] .tv-statement--photo .tv-wrap{padding-block:var(--tv-space-7)}
/* letter */
[data-house-theme="travel"] .tv-letterband{display:grid;gap:var(--tv-space-6);grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));align-items:center}
[data-house-theme="travel"] .tv-letterband h2{font-size:var(--tv-display-md)}
/* ask, call */
[data-house-theme="travel"] .tv-form{display:grid;gap:var(--tv-space-4)}
[data-house-theme="travel"] .tv-reply{display:flex;gap:14px;align-items:center;padding-block:var(--tv-space-4);border-block:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-picker{display:grid;gap:14px}
[data-house-theme="travel"] .tv-days{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}
[data-house-theme="travel"] .tv-days button,[data-house-theme="travel"] .tv-slots button{min-height:var(--tv-tap);border:1.5px solid var(--tv-border-strong);border-radius:var(--tv-radius-control);background:transparent;color:var(--tv-text-strong);font:600 var(--tv-fs-sm)/1.2 var(--tv-font-sans);cursor:pointer;padding:6px}
[data-house-theme="travel"] .tv-days button small{display:block;font-weight:500;color:var(--tv-text-muted);font-size:var(--tv-fs-xs)}
[data-house-theme="travel"] .tv-days button[aria-pressed="true"],[data-house-theme="travel"] .tv-slots button[aria-pressed="true"]{background:var(--tv-accent);border-color:var(--tv-accent);color:var(--tv-bg-canvas)}
[data-house-theme="travel"] .tv-days button[aria-pressed="true"] small{color:inherit}
[data-house-theme="travel"] .tv-slots{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px}
/* shop, journal */
[data-house-theme="travel"] .tv-prod{display:grid;gap:12px;text-decoration:none;color:inherit}
[data-house-theme="travel"] .tv-prod h3{font-size:var(--tv-display-xs)}
[data-house-theme="travel"] .tv-post{display:grid;grid-template-columns:minmax(0,1fr) minmax(120px,240px);gap:var(--tv-space-5);padding-block:var(--tv-space-5);border-top:1px solid var(--tv-border-hair);text-decoration:none;color:inherit;align-items:center}
[data-house-theme="travel"] .tv-post:last-child{border-bottom:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-post h3{font-size:var(--tv-display-sm);margin:6px 0 8px}[data-house-theme="travel"] .tv-post:hover h3{color:var(--tv-text-link)}
[data-house-theme="travel"] .tv-prose{max-width:68ch;margin-inline:auto;display:grid;gap:20px}
[data-house-theme="travel"] .tv-prose h2{font-size:var(--tv-display-sm);margin-top:16px}
/* gallery */
[data-house-theme="travel"] .tv-sheet{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(46%,170px),1fr));gap:10px;padding:14px;background:var(--tv-ink-900);border-radius:var(--tv-radius-photo)}
[data-house-theme="travel"][data-time="night"] .tv-sheet,[data-house-theme="travel"] [data-time="night"] .tv-sheet{background:var(--tv-sea-950);box-shadow:inset 0 0 0 1px var(--tv-border-hair)}
[data-house-theme="travel"] .tv-sheet .tv-ph{border-radius:1px;aspect-ratio:3/2}[data-house-theme="travel"] .tv-sheet .tv-ph .tv-sample{display:none}
[data-house-theme="travel"] .tv-sheet__cap{grid-column:1/-1;display:flex;justify-content:space-between;gap:12px;color:var(--tv-sand-200);font:500 var(--tv-fs-xs)/1.3 var(--tv-font-sans);padding:2px 2px 0}
[data-house-theme="travel"] .tv-mosaic{display:grid;grid-template-columns:repeat(4,1fr);grid-auto-rows:clamp(110px,15vw,240px);gap:10px}
[data-house-theme="travel"] .tv-mosaic .tv-ph{aspect-ratio:auto;height:100%}
[data-house-theme="travel"] .tv-mosaic>:nth-child(1){grid-column:span 2;grid-row:span 2}[data-house-theme="travel"] .tv-mosaic>:nth-child(4){grid-column:span 2}
@media(max-width:640px){[data-house-theme="travel"] .tv-mosaic{grid-template-columns:repeat(2,1fr)}}
[data-house-theme="travel"] .tv-carousel{display:flex;gap:var(--tv-space-5);overflow-x:auto;scroll-snap-type:x mandatory;padding:8px var(--tv-gutter) 24px;scrollbar-width:thin}
[data-house-theme="travel"] .tv-carousel>*{flex:0 0 min(78%,460px);scroll-snap-align:center}
/* places, chapters, business, first day */
[data-house-theme="travel"] .tv-place{display:grid;gap:12px;text-decoration:none;color:inherit}
[data-house-theme="travel"] .tv-place h3{font-size:var(--tv-display-sm)}
[data-house-theme="travel"] .tv-band{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));border-block:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-band>*{padding:var(--tv-space-5) var(--tv-space-5) var(--tv-space-5) 0;display:grid;gap:4px}
[data-house-theme="travel"] .tv-band h3{font-size:var(--tv-display-xs)}
[data-house-theme="travel"] .tv-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:var(--tv-space-5);margin:0}
[data-house-theme="travel"] .tv-facts dt{font:600 var(--tv-fs-xs)/1.3 var(--tv-font-sans);color:var(--tv-text-muted)}
[data-house-theme="travel"] .tv-facts dd{margin:4px 0 0;color:var(--tv-text-strong);font-weight:500}
[data-house-theme="travel"] .tv-firstday{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}
[data-house-theme="travel"] .tv-firstday .tv-ph{border-radius:0;aspect-ratio:auto;min-height:280px}
[data-house-theme="travel"] .tv-firstday__body{padding:clamp(24px,4vw,48px);display:grid;gap:var(--tv-space-6);align-content:center}
[data-house-theme="travel"] .tv-firstday h2{font-size:var(--tv-display-md)}
[data-house-theme="travel"] .tv-welcome{max-width:360px;text-align:center;display:grid;justify-items:center;gap:12px;padding:28px}
[data-house-theme="travel"] .tv-qr{width:150px;aspect-ratio:1;background:conic-gradient(var(--tv-ink-900) 25%,var(--tv-paper-0) 0 50%,var(--tv-ink-900) 0 75%,var(--tv-paper-0) 0) 0 0/14px 14px;border:10px solid var(--tv-paper-0);outline:1px solid var(--tv-border-hair);border-radius:4px}
/* states */
[data-house-theme="travel"] .tv-empty{display:grid;justify-items:start;gap:14px;padding:clamp(28px,5vw,56px);border:1.5px dashed var(--tv-border-strong);border-radius:var(--tv-radius-card);max-width:720px}
[data-house-theme="travel"] .tv-empty h3{font-size:var(--tv-display-sm)}
[data-house-theme="travel"] .tv-skel{display:block;border-radius:6px;background:var(--tv-skeleton);min-height:14px}
@media(prefers-reduced-motion:no-preference){[data-house-theme="travel"] .tv-skel{animation:tv-pulse 1.4s ease-in-out infinite alternate}}
@keyframes tv-pulse{from{opacity:.55}to{opacity:1}}
[data-house-theme="travel"] .tv-404{min-height:70vh;display:grid;place-content:center;justify-items:center;text-align:center;gap:18px;padding:var(--tv-space-8) var(--tv-gutter)}
[data-house-theme="travel"] .tv-404 h1{font-size:var(--tv-display-lg)}

/* ===== Warm modern layer: one sans family, soft large radii, pills, inset panels. Loaded last so it settles every earlier rule. ===== */
[data-house-theme="travel"] .tv-t-xl{font-size:var(--tv-display-xl)}[data-house-theme="travel"] .tv-t-lg{font-size:var(--tv-display-lg)}[data-house-theme="travel"] .tv-t-md{font-size:var(--tv-display-md)}[data-house-theme="travel"] .tv-t-sm{font-size:var(--tv-display-sm)}[data-house-theme="travel"] .tv-t-xs{font-size:var(--tv-display-xs)}
[data-house-theme="travel"] .tv-head{margin-bottom:var(--tv-space-6);max-width:760px}[data-house-theme="travel"] .tv-head .tv-lead{font-size:var(--tv-fs-lg)}
[data-house-theme="travel"] .tv-lead{line-height:1.45}
[data-house-theme="travel"] .tv-label{letter-spacing:0}
[data-house-theme="travel"] .tv-label--accent::before{width:7px;height:7px;border-radius:50%;background:var(--tv-action-primary)}
[data-house-theme="travel"] .tv-btn{border-radius:var(--tv-radius-pill);padding:0 24px;letter-spacing:-.005em}
[data-house-theme="travel"] .tv-btn--ghost{padding:0 6px}
[data-house-theme="travel"] .tv-pill,[data-house-theme="travel"] .tv-days button,[data-house-theme="travel"] .tv-slots button{border-width:1px}
[data-house-theme="travel"] .tv-input{border-width:1px;border-radius:var(--tv-radius-control)}
[data-house-theme="travel"] .tv-inline .tv-input{border-radius:var(--tv-radius-pill);padding-inline:20px}
[data-house-theme="travel"] .tv-card{box-shadow:var(--tv-shadow-soft)}
[data-house-theme="travel"] .tv-ph{border-radius:var(--tv-radius-photo)}
[data-house-theme="travel"] .tv-trip .tv-ph,[data-house-theme="travel"] .tv-room .tv-ph{border-radius:calc(var(--tv-radius-card) - 8px);margin:8px 8px 0}
[data-house-theme="travel"] .tv-trip--wide>.tv-ph{margin:8px;border-radius:calc(var(--tv-radius-card) - 8px)}
[data-house-theme="travel"] .tv-trip__chip{top:20px;left:20px}
[data-house-theme="travel"] .tv-trip__body h3{font-size:var(--tv-display-sm);letter-spacing:var(--tv-tracking-display)}
[data-house-theme="travel"] .tv-perf{border-top:1px dashed var(--tv-border-strong)}
[data-house-theme="travel"] .tv-perf::before,[data-house-theme="travel"] .tv-perf::after{top:-10px}
@media(min-width:820px){[data-house-theme="travel"] .tv-trip--wide>.tv-trip__side{border-left:1px dashed var(--tv-border-strong)}}
[data-house-theme="travel"] .tv-stub dt{display:flex;align-items:center;gap:5px}[data-house-theme="travel"] .tv-stub dt .tv-ic,[data-house-theme="travel"] .tv-facts dt .tv-ic{width:15px;height:15px}[data-house-theme="travel"] .tv-facts dt{display:flex;align-items:center;gap:6px}
/* date tile replaces the rotated stamp */
[data-house-theme="travel"] .tv-stamp{width:68px;aspect-ratio:auto;padding:10px 0 9px;border:0;outline:0;border-radius:18px;transform:none;background:var(--tv-action-soft);opacity:1;gap:1px}
[data-house-theme="travel"] .tv-stamp b{font:var(--tv-display-weight) 26px/1 var(--tv-font-display);letter-spacing:-.03em;margin:1px 0}
[data-house-theme="travel"] .tv-stamp span{font-size:var(--tv-fs-xs);font-weight:600;letter-spacing:0}
[data-house-theme="travel"] .tv-stamp--gold{background:var(--tv-accent-2-soft)}[data-house-theme="travel"] .tv-stamp--teal{background:var(--tv-accent-soft)}
[data-house-theme="travel"] .tv-agenda .tv-stamp{width:64px;transform:none}
[data-house-theme="travel"] .tv-hero__note .tv-stamp{position:absolute;top:0;right:0;box-shadow:none;background:var(--tv-action-soft)}
[data-house-theme="travel"] .tv-note .tv-stamp{width:56px;background:var(--tv-coral-100)}[data-house-theme="travel"] .tv-note .tv-stamp span{transform:none}
[data-house-theme="travel"] .tv-cancel{display:inline-flex}
/* luggage tag becomes a quiet pill with a dot */
[data-house-theme="travel"] .tv-tag{display:inline-flex;align-items:center;gap:8px;min-height:30px;padding:0 14px;border-radius:var(--tv-radius-pill);background:var(--tv-accent-2-soft);color:var(--tv-accent-2-text);font:600 var(--tv-fs-xs)/1 var(--tv-font-sans);justify-self:start;align-self:start}
[data-house-theme="travel"] .tv-tag::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
[data-house-theme="travel"] .tv-divider{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:14px;margin-top:var(--tv-space-6);color:var(--tv-border-strong)}
[data-house-theme="travel"] .tv-divider::before,[data-house-theme="travel"] .tv-divider::after{content:"";height:1px;background:var(--tv-border-hair)}
[data-house-theme="travel"] .tv-divider .tv-mark{color:var(--tv-accent)}
[data-house-theme="travel"] .tv-band{border:0;gap:var(--tv-space-5)}
[data-house-theme="travel"] .tv-band>*{padding:var(--tv-space-5);background:var(--tv-surface-card);border-radius:var(--tv-radius-card);box-shadow:var(--tv-shadow-soft);align-content:start}
[data-house-theme="travel"] .tv-band__ic{display:block;color:var(--tv-accent);margin-bottom:8px;height:30px}
[data-house-theme="travel"] .tv-rows__n .tv-ic{width:26px;height:26px}
/* header: a floating pill */
[data-house-theme="travel"] .tv-header{background:transparent;border:0;backdrop-filter:none;padding-top:10px}
[data-house-theme="travel"] .tv-header__in{min-height:60px;padding:0 8px 0 22px;border-radius:var(--tv-radius-pill);background:color-mix(in srgb,var(--tv-surface-raised) 86%,transparent);backdrop-filter:blur(14px);box-shadow:var(--tv-shadow-soft)}
[data-house-theme="travel"] .tv-header .tv-btn{min-height:44px}
[data-house-theme="travel"] .tv-nav a{border-radius:var(--tv-radius-pill);padding:0 14px}
[data-house-theme="travel"] .tv-nav a[aria-current]{box-shadow:none;border-radius:var(--tv-radius-pill);background:var(--tv-accent-soft)}
[data-house-theme="travel"] .tv-menu{margin:8px var(--tv-gutter) 0;padding:8px 20px 20px;border:0;border-radius:var(--tv-radius-card);background:var(--tv-surface-raised);box-shadow:var(--tv-shadow-lift)}
[data-house-theme="travel"] .tv-logo{letter-spacing:-.03em}
/* hero: headline first, then a large rounded photo */
[data-house-theme="travel"] .tv-hero--full{display:flex;flex-direction:column-reverse;padding-top:clamp(28px,4vw,56px)}
[data-house-theme="travel"] .tv-hero--full .tv-hero__photo{width:min(100% - 2*var(--tv-gutter),var(--tv-maxw));margin:clamp(24px,3vw,40px) auto 0;height:clamp(300px,42vw,680px);border-radius:var(--tv-radius-panel)}
[data-house-theme="travel"] .tv-hero--full .tv-hero__note{position:relative;margin:0;width:100%;max-width:none;background:none;padding:0;border-radius:0}
[data-house-theme="travel"] .tv-hero--full .tv-hero__note::before{display:none}
[data-house-theme="travel"] .tv-hero--full h1{font-size:var(--tv-display-xl);max-width:14ch}
[data-house-theme="travel"] .tv-hero--full .tv-hero__note>p{max-width:52ch}
[data-house-theme="travel"] .tv-hero--split h1,[data-house-theme="travel"] .tv-hero--stack h1{font-size:var(--tv-display-lg)}
@media(max-width:700px){[data-house-theme="travel"] .tv-hero__note .tv-stamp{display:none}}
[data-house-theme="travel"] .tv-pile .tv-postcard:nth-child(1){transform:rotate(-4deg)}[data-house-theme="travel"] .tv-pile .tv-postcard:nth-child(2){transform:rotate(3deg)}[data-house-theme="travel"] .tv-pile .tv-postcard:nth-child(3){transform:none}
[data-house-theme="travel"] .tv-postcard{border-radius:18px;padding:8px 8px 12px}[data-house-theme="travel"] .tv-postcard .tv-ph{border-radius:12px}[data-house-theme="travel"] .tv-postcard figcaption{padding:8px 6px 0}
[data-house-theme="travel"] .tv-note{border-radius:var(--tv-radius-card);padding:24px;box-shadow:var(--tv-shadow-soft)}
[data-house-theme="travel"] .tv-note p{font:500 var(--tv-fs-xl)/1.35 var(--tv-font-display);letter-spacing:-.02em}
[data-house-theme="travel"] .tv-quote blockquote{font-weight:500;letter-spacing:var(--tv-tracking-display)}
/* sunken sections and the closing band are inset rounded panels, not full-width stripes */
[data-house-theme="travel"] .tv-sec--sunken{margin-inline:calc(var(--tv-gutter)/2);border-radius:var(--tv-radius-panel)}
[data-house-theme="travel"] .tv-sec--sunken>.tv-wrap{width:min(100% - var(--tv-gutter),var(--tv-maxw))}
[data-house-theme="travel"] .tv-sec--tight{padding-block:calc(var(--tv-section)*.5)}
[data-house-theme="travel"] .tv-cta{margin:0 calc(var(--tv-gutter)/2) var(--tv-space-5);border:0;border-radius:var(--tv-radius-panel);overflow:hidden;background:var(--tv-bg-sunken)}
[data-house-theme="travel"] .tv-cta .tv-ph{min-height:clamp(240px,28vw,420px)}[data-house-theme="travel"] .tv-cta__body{padding:clamp(28px,5vw,72px)}
[data-house-theme="travel"] .tv-statement--photo .tv-ph{width:min(100% - 2*var(--tv-gutter),var(--tv-maxw));margin:0 auto;border-radius:var(--tv-radius-panel);height:clamp(240px,32vw,480px)}
[data-house-theme="travel"] .tv-statement--photo .tv-wrap{padding-block:var(--tv-space-6)}
[data-house-theme="travel"] .tv-firstday .tv-ph{margin:8px;border-radius:calc(var(--tv-radius-card) - 8px)}
[data-house-theme="travel"] .tv-footer{margin:0 calc(var(--tv-gutter)/2) calc(var(--tv-gutter)/2);border-radius:var(--tv-radius-panel);padding-block:var(--tv-space-7) var(--tv-space-5)}
[data-house-theme="travel"] .tv-footer__base{margin-top:0;border-top:0;padding-top:var(--tv-space-4)}
[data-house-theme="travel"] .tv-footer li a{gap:8px}
[data-house-theme="travel"] .tv-pagehead{padding-block:clamp(32px,4.5vw,64px) clamp(16px,2.5vw,32px)}
[data-house-theme="travel"] .tv-pagehead h1{font-size:var(--tv-display-xl);max-width:16ch}
[data-house-theme="travel"] .tv-steps .tv-station::before,[data-house-theme="travel"] .tv-day__n{box-shadow:none;background:var(--tv-accent-soft);font-weight:var(--tv-display-weight)}
[data-house-theme="travel"] .tv-avatar{font-weight:var(--tv-display-weight)}
[data-house-theme="travel"] .tv-hosts .tv-host{border-top:0;padding:var(--tv-space-5);background:var(--tv-surface-card);border-radius:var(--tv-radius-card);box-shadow:var(--tv-shadow-soft)}
[data-house-theme="travel"] .tv-hosts .tv-host--row{padding:0;background:none;box-shadow:none}
[data-house-theme="travel"] .tv-acc summary{font-family:var(--tv-font-display);font-size:var(--tv-fs-xl);letter-spacing:-.02em}
[data-house-theme="travel"] .tv-faq2 h3{font-family:var(--tv-font-display);font-size:var(--tv-fs-xl);letter-spacing:-.02em}
[data-house-theme="travel"] .tv-sheet{border-radius:var(--tv-radius-card);padding:12px;gap:8px}[data-house-theme="travel"] .tv-sheet .tv-ph{border-radius:10px}
[data-house-theme="travel"] .tv-mosaic .tv-ph{border-radius:var(--tv-radius-photo)}
[data-house-theme="travel"] .tv-empty{border-width:1px;border-radius:var(--tv-radius-card)}
[data-house-theme="travel"] .tv-samplebar{border-bottom:0;background:transparent;padding-top:10px}
[data-house-theme="travel"] .tv-bookbar{border-radius:var(--tv-radius-card) var(--tv-radius-card) 0 0}
[data-house-theme="travel"] .tv-figs b{letter-spacing:var(--tv-tracking-display)}
[data-house-theme="travel"] .tv-room__price{letter-spacing:var(--tv-tracking-display)}
[data-house-theme="travel"] .tv-agenda>a,[data-house-theme="travel"] .tv-agenda>div{padding-block:var(--tv-space-4)}
[data-house-theme="travel"] .tv-day{padding-bottom:var(--tv-space-5)}
[data-house-theme="travel"] .tv-head--row{max-width:none}
[data-house-theme="travel"] .tv-cta{background:var(--tv-accent-soft)}
[data-house-theme="travel"] .tv-sec--sunken+.tv-cta,[data-house-theme="travel"] .tv-sec--sunken+.tv-sec--sunken,[data-house-theme="travel"] .tv-cta+.tv-footer,[data-house-theme="travel"] .tv-sec--sunken+.tv-footer,[data-house-theme="travel"] main+.tv-footer{margin-top:12px}
[data-house-theme="travel"] .tv-cta{margin-bottom:0}
[data-house-theme="travel"][data-time="day"] .tv-stamp,[data-house-theme="travel"] [data-time="day"] .tv-stamp,[data-house-theme="travel"]:not([data-time="night"]) .tv-stamp{color:var(--tv-coral-700)}
[data-house-theme="travel"] .tv-note .tv-stamp{color:var(--tv-coral-700)!important}
[data-house-theme="travel"] .tv-firstday{grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);align-items:stretch}
[data-house-theme="travel"] .tv-firstday .tv-ph{min-height:0;aspect-ratio:4/3;height:auto;align-self:start}
@media(max-width:760px){[data-house-theme="travel"] .tv-firstday{grid-template-columns:1fr}}
[data-house-theme="travel"] .tv-hero--full .tv-hero__photo img{object-position:50% 60%}
[data-house-theme="travel"] .tv-hero--full .tv-hero__photo img{object-position:50% 55%}
[data-house-theme="travel"] .tv-avatar img{object-position:50% 30%}
/* cohesion pass */
[data-house-theme="travel"] .tv-ph img{transition:none}
[data-house-theme="travel"] .tv-hero__note .tv-stamp{display:none}
[data-house-theme="travel"] .tv-hero--full .tv-hero__photo img{object-position:50% 50%}
[data-house-theme="travel"] .tv-incl{gap:var(--tv-space-5)}[data-house-theme="travel"] .tv-incl .tv-card{box-shadow:var(--tv-shadow-soft)}
[data-house-theme="travel"] .tv-avatar{position:relative}
[data-house-theme="travel"] .tv-sheet .tv-ph,[data-house-theme="travel"] .tv-mosaic .tv-ph,[data-house-theme="travel"] .tv-postcard .tv-ph{isolation:isolate}
[data-house-theme="travel"] .tv-footer .tv-btn--quiet{background:var(--tv-surface-card)}
/* ===== Depth and life: grain, layered warm shadows, lit edges, icon tiles ===== */
/* grain: one fixed layer over the page, and one inside every photo and panel */
[data-house-theme="travel"]{position:relative;isolation:isolate}
[data-house-theme="travel"]::after{content:"";position:fixed;inset:0;z-index:60;pointer-events:none;background:url(/sites/travel/textures/grain.webp);opacity:calc(var(--tv-grain-opacity)*.5)}
[data-house-theme="travel"] .tv-ph::after{content:"";position:absolute;inset:0;pointer-events:none;background:url(/sites/travel/textures/grain.webp);opacity:var(--tv-grain-opacity);border-radius:inherit}
[data-house-theme="travel"] .tv-ph{box-shadow:inset 0 0 0 1px var(--tv-border-hair)}
[data-house-theme="travel"] .tv-ph .tv-sample{z-index:2}
/* cards and panels: a lit top edge plus the layered shadow */
[data-house-theme="travel"] .tv-card,[data-house-theme="travel"] .tv-band>*,[data-house-theme="travel"] .tv-hosts .tv-host,[data-house-theme="travel"] .sp-door{box-shadow:var(--tv-shadow-soft),var(--tv-shadow-inset);background-image:linear-gradient(180deg,color-mix(in srgb,var(--tv-surface-raised) 60%,transparent),transparent 40%)}
[data-house-theme="travel"] a.tv-card:hover{box-shadow:var(--tv-shadow-lift),var(--tv-shadow-inset);transform:translateY(-3px)}
[data-house-theme="travel"] .tv-sec--sunken,[data-house-theme="travel"] .tv-cta,[data-house-theme="travel"] .tv-footer{box-shadow:inset 0 1px 0 color-mix(in srgb,var(--tv-surface-raised) 70%,transparent),inset 0 0 0 1px var(--tv-border-hair),inset 0 -24px 48px -32px color-mix(in srgb,var(--tv-shadow-tint) 14%,transparent);position:relative}
[data-house-theme="travel"] .tv-hero--full .tv-hero__photo,[data-house-theme="travel"] .tv-statement--photo .tv-ph{box-shadow:var(--tv-shadow-lift)}
[data-house-theme="travel"] .tv-postcard,[data-house-theme="travel"] .tv-note{box-shadow:var(--tv-shadow-soft)}
[data-house-theme="travel"] .tv-pile .tv-postcard:nth-child(3){box-shadow:var(--tv-shadow-lift)}
[data-house-theme="travel"] .tv-header__in{box-shadow:var(--tv-shadow-soft),var(--tv-shadow-inset)}
[data-house-theme="travel"] .tv-btn{box-shadow:inset 0 1px 0 color-mix(in srgb,var(--tv-paper-0) 22%,transparent),0 1px 2px color-mix(in srgb,var(--tv-shadow-tint) 20%,transparent),0 8px 16px -8px color-mix(in srgb,var(--tv-action-primary) 60%,transparent)}
[data-house-theme="travel"] .tv-btn .tv-ic{width:18px;height:18px;transition:transform var(--tv-dur) var(--tv-ease)}
[data-house-theme="travel"] .tv-btn:hover .tv-ic:last-child{transform:translateX(3px)}
[data-house-theme="travel"] .tv-btn--quiet{box-shadow:inset 0 0 0 1px var(--tv-border-strong),var(--tv-shadow-inset);background:color-mix(in srgb,var(--tv-surface-raised) 70%,transparent)}
[data-house-theme="travel"] .tv-btn--ghost,[data-house-theme="travel"] .tv-btn[disabled],[data-house-theme="travel"] .tv-btn[aria-disabled="true"]{box-shadow:none}
[data-house-theme="travel"] .tv-input{box-shadow:inset 0 1px 2px color-mix(in srgb,var(--tv-shadow-tint) 8%,transparent)}
[data-house-theme="travel"] .tv-chip .tv-ic{width:14px;height:14px}
[data-house-theme="travel"] .tv-avatar{box-shadow:0 0 0 2px var(--tv-surface-raised),0 4px 10px -4px color-mix(in srgb,var(--tv-shadow-tint) 40%,transparent)}
[data-house-theme="travel"] .tv-faces .tv-avatar{box-shadow:0 0 0 3px var(--tv-ground,var(--tv-bg-canvas)),0 4px 10px -4px color-mix(in srgb,var(--tv-shadow-tint) 40%,transparent)}
/* icon tiles */
[data-house-theme="travel"] .tv-tile{display:grid;place-items:center;width:52px;height:52px;border-radius:18px;background:var(--tv-surface-card);color:var(--tv-accent);box-shadow:var(--tv-shadow-soft),var(--tv-shadow-inset);flex:none}
[data-house-theme="travel"] .tv-tile .tv-mark{color:inherit}
[data-house-theme="travel"] .tv-tile--lg{width:64px;height:64px;border-radius:22px}
[data-house-theme="travel"] .tv-station--ic::before{display:none}
[data-house-theme="travel"] .tv-station--ic .tv-tile{position:relative;z-index:1}
[data-house-theme="travel"] .tv-station__n{font:600 var(--tv-fs-xs)/1.3 var(--tv-font-sans);color:var(--tv-text-muted)}
[data-house-theme="travel"] .tv-steps>.tv-route{top:25px}
@media(max-width:560px){[data-house-theme="travel"] .tv-station--ic{grid-template-columns:52px 1fr}[data-house-theme="travel"] .tv-station--ic .tv-tile{grid-row:span 3}[data-house-theme="travel"] .tv-steps>.tv-route{left:25px}}
[data-house-theme="travel"] .tv-day{grid-template-columns:52px minmax(0,1fr)}
[data-house-theme="travel"] .tv-day__n{width:52px;height:52px;border-radius:18px;background:var(--tv-surface-card);box-shadow:var(--tv-shadow-soft),var(--tv-shadow-inset)}
[data-house-theme="travel"] .tv-day__n .tv-mark{color:var(--tv-accent)}
[data-house-theme="travel"] .tv-itin>.tv-route{left:25px}
[data-house-theme="travel"] .tv-day h3{margin:4px 0 6px}
[data-house-theme="travel"] .tv-label .tv-ic{width:15px;height:15px}
[data-house-theme="travel"] .tv-dot{width:3px;height:3px;border-radius:50%;background:currentColor;opacity:.6}
[data-house-theme="travel"] .tv-meta{display:inline-flex;align-items:center;gap:6px}[data-house-theme="travel"] .tv-meta .tv-mark{color:var(--tv-accent);flex:none}
[data-house-theme="travel"] .tv-note .tv-meta .tv-mark{color:var(--tv-coral-600)}
[data-house-theme="travel"] .tv-perks{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:var(--tv-space-5)}
[data-house-theme="travel"] .tv-perks>div{display:grid;gap:8px;align-content:start}
[data-house-theme="travel"] .tv-perks h3{font-size:var(--tv-fs-xl);margin-top:6px}
/* hero: hosts line and a floating fact card on the photo */
[data-house-theme="travel"] .tv-hero__who{display:flex;align-items:center;gap:12px;margin-top:22px}
[data-house-theme="travel"] .tv-float{position:absolute;right:20px;bottom:20px;z-index:3;display:flex;align-items:center;gap:14px;padding:12px 18px 12px 12px;border-radius:24px;background:color-mix(in srgb,var(--tv-surface-raised) 88%,transparent);backdrop-filter:blur(14px);box-shadow:var(--tv-shadow-lift),var(--tv-shadow-inset);max-width:min(340px,calc(100% - 40px))}
[data-house-theme="travel"] .tv-float b{display:block;font:var(--tv-display-weight) var(--tv-fs-md)/1.2 var(--tv-font-display);letter-spacing:-.02em;color:var(--tv-text-strong)}
[data-house-theme="travel"] .tv-float small{display:block;margin-top:3px;font:500 var(--tv-fs-xs)/1.3 var(--tv-font-sans);color:var(--tv-text-muted)}
[data-house-theme="travel"] .tv-float .tv-stamp{width:56px;padding:8px 0}[data-house-theme="travel"] .tv-float .tv-stamp b{font-size:20px}
[data-house-theme="travel"] .tv-hero--full .tv-hero__photo .tv-sample{left:20px;bottom:20px}
@media(max-width:560px){[data-house-theme="travel"] .tv-float{left:12px;right:12px;bottom:12px;max-width:none}[data-house-theme="travel"] .tv-hero--full .tv-hero__photo .tv-sample{left:12px;bottom:auto;top:12px}}
/* gentle life: photos ease in on hover, route draws once */
[data-house-theme="travel"] .tv-ph img{transition:transform 600ms var(--tv-ease)}
[data-house-theme="travel"] a.tv-card:hover .tv-ph img:not([style]),[data-house-theme="travel"] a.tv-place:hover .tv-ph img:not([style]),[data-house-theme="travel"] a.tv-prod:hover .tv-ph img:not([style]),[data-house-theme="travel"] a.tv-post:hover .tv-ph img:not([style]){transform:scale(1.03)}
@media(prefers-reduced-motion:reduce){[data-house-theme="travel"] .tv-ph img{transition:none}}
/* panel grain: a quiet layer under the content, not a blend on the fill */
[data-house-theme="travel"] .tv-sec--sunken::before,[data-house-theme="travel"] .tv-cta::before,[data-house-theme="travel"] .tv-footer::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:url(/sites/travel/textures/grain.webp);opacity:calc(var(--tv-grain-opacity)*.45)}
[data-house-theme="travel"] .tv-sec--sunken>*,[data-house-theme="travel"] .tv-cta>*,[data-house-theme="travel"] .tv-footer>*{position:relative}
[data-house-theme="travel"]::after{opacity:calc(var(--tv-grain-opacity)*.4)}
[data-house-theme="travel"] .tv-perks{grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr))}
[data-house-theme="travel"] .tv-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr))}
[data-house-theme="travel"] .tv-stub{gap:10px}
[data-house-theme="travel"] .tv-t-xl{font-size:var(--tv-display-xl)}[data-house-theme="travel"] .tv-t-lg{font-size:var(--tv-display-lg)}[data-house-theme="travel"] .tv-t-md{font-size:var(--tv-display-md)}[data-house-theme="travel"] .tv-t-sm{font-size:var(--tv-display-sm)}[data-house-theme="travel"] .tv-t-xs{font-size:var(--tv-display-xs)}

/* Travel, layer 2 of 2: the final look. Full-screen photo openers, full-bleed bands, the header bar, editorial splits, ticket posters, stamps, seals, the ticker, postcards and the airmail envelope. Loaded after travel.css. Tokens only; #000 appears only inside mask images. */
/* bands: no inset rounded panels */
[data-house-theme="travel"] .tv-sec--sunken{margin-inline:0;border-radius:0;box-shadow:none}
[data-house-theme="travel"] .tv-sec--sunken>.tv-wrap{width:min(100% - 2*var(--tv-gutter),var(--tv-maxw))}
[data-house-theme="travel"] .tv-sec--deep{position:relative;background:var(--tv-surface-deep);color:var(--tv-text-body)}
[data-house-theme="travel"] .tv-sec--deep::before{content:"";position:absolute;inset:0;pointer-events:none;background:url(/sites/travel/textures/grain.webp);opacity:.3}
[data-house-theme="travel"] .tv-sec--deep>*{position:relative}
[data-house-theme="travel"] .tv-sec+.tv-sec--deep,[data-house-theme="travel"] .tv-sec--deep+.tv-sec,[data-house-theme="travel"] .tv-closer+.tv-sec,[data-house-theme="travel"] .tv-hero--screen+.tv-sec,[data-house-theme="travel"] .tv-sec+.tv-railsec{padding-top:var(--tv-section)!important}
[data-house-theme="travel"] .tv-head{max-width:900px;margin-bottom:var(--tv-space-7)}
[data-house-theme="travel"] .tv-head h2{font-size:clamp(34px,4.6vw,64px)}
[data-house-theme="travel"] .tv-head .tv-lead{font-size:var(--tv-fs-xl)}
[data-house-theme="travel"] .tv-head--row{max-width:none}
/* header over a photo */
[data-house-theme="travel"] .tv-header__in{transition:background 240ms var(--tv-ease),box-shadow 240ms var(--tv-ease)}
[data-house-theme="travel"] .tv-header--over{background:var(--tv-surface-deep)}
[data-house-theme="travel"] .tv-page>.tv-header--over{position:fixed;left:0;right:0;top:0;background:transparent}
[data-house-theme="travel"] .tv-header--over:not(.is-stuck):not(.is-open) .tv-header__in{background:transparent;box-shadow:none;backdrop-filter:none}
[data-house-theme="travel"] .tv-header--over:not(.is-stuck):not(.is-open) .tv-logo,[data-house-theme="travel"] .tv-header--over:not(.is-stuck):not(.is-open) .tv-nav a,[data-house-theme="travel"] .tv-header--over:not(.is-stuck):not(.is-open) .tv-burger{color:var(--tv-text-on-photo)!important}
[data-house-theme="travel"] .tv-header--over:not(.is-stuck):not(.is-open) .tv-logo .tv-mark{color:inherit}
[data-house-theme="travel"] .tv-header--over:not(.is-stuck):not(.is-open) .tv-nav a:hover{background:color-mix(in srgb,var(--tv-text-on-photo) 18%,transparent)}
/* sample note: one small fixed pill per page */
[data-house-theme="travel"] .tv-samplebar{position:fixed;left:16px;bottom:16px;z-index:70;justify-content:flex-start;text-align:left;max-width:min(380px,calc(100% - 32px));padding:8px 14px;border:1px dashed var(--tv-border-strong);border-radius:var(--tv-radius-pill);background:color-mix(in srgb,var(--tv-surface-raised) 90%,transparent);backdrop-filter:blur(10px);box-shadow:var(--tv-shadow-soft);color:var(--tv-text-muted)}
@media(max-width:700px){[data-house-theme="travel"] .tv-page:has(.tv-bookbar) .tv-samplebar{bottom:92px}}
/* full-screen hero */
[data-house-theme="travel"] .tv-hero--screen{position:relative;min-height:100svh;display:grid;align-items:end;isolation:isolate;overflow:hidden;color:var(--tv-text-on-photo);background:var(--tv-surface-deep)}
[data-house-theme="travel"] .tv-hero--trip{min-height:88svh}
[data-house-theme="travel"] .tv-hero--screen>.tv-ph{position:absolute;inset:0;z-index:-2;width:100%;height:100%;margin:0;border-radius:0;aspect-ratio:auto;box-shadow:none}
[data-house-theme="travel"] .tv-hero--screen>.tv-ph--empty{display:none}
[data-house-theme="travel"] .tv-hero--screen::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background:linear-gradient(180deg,color-mix(in srgb,var(--tv-photo-scrim) 48%,transparent) 0,transparent 24%,color-mix(in srgb,var(--tv-photo-scrim) 12%,transparent) 44%,color-mix(in srgb,var(--tv-photo-scrim) 80%,transparent) 100%)}
[data-house-theme="travel"] .tv-hero--screen>.tv-ph .tv-sample{left:auto;right:var(--tv-gutter);bottom:auto;top:96px}
[data-house-theme="travel"] .tv-hero__grid{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--tv-space-6);align-items:end;padding-block:clamp(128px,18vh,220px) clamp(28px,4.5vw,60px)}
[data-house-theme="travel"] .tv-hero__copy{max-width:940px}
[data-house-theme="travel"] .tv-hero--screen h1{color:var(--tv-text-on-photo);font-size:clamp(44px,7.4vw,124px);max-width:13ch}
[data-house-theme="travel"] .tv-hero--trip h1{font-size:clamp(40px,6.2vw,104px);max-width:16ch;margin-top:16px}
[data-house-theme="travel"] .tv-hero--screen .tv-lead{color:var(--tv-text-on-photo);max-width:46ch;margin-top:20px}
[data-house-theme="travel"] .tv-hero--screen .tv-row{margin-top:26px}
[data-house-theme="travel"] .tv-hero__kicker{display:inline-flex;align-items:center;gap:12px;margin-bottom:18px;font:600 var(--tv-fs-sm)/1.3 var(--tv-font-sans)}
[data-house-theme="travel"] .tv-hero__kicker::before{content:"";width:28px;height:2px;border-radius:2px;background:currentColor}
[data-house-theme="travel"] .tv-btn--onphoto{background:color-mix(in srgb,var(--tv-text-on-photo) 16%,transparent);color:var(--tv-text-on-photo)!important;backdrop-filter:blur(10px);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--tv-text-on-photo) 55%,transparent)}
[data-house-theme="travel"] .tv-btn--onphoto:hover{background:color-mix(in srgb,var(--tv-text-on-photo) 30%,transparent)}
[data-house-theme="travel"] .tv-next{display:flex;align-items:center;gap:14px;max-width:400px;padding:12px 18px 12px 12px;border-radius:24px;background:color-mix(in srgb,var(--tv-surface-raised) 90%,transparent);backdrop-filter:blur(14px);box-shadow:var(--tv-shadow-lift),var(--tv-shadow-inset);text-decoration:none;color:var(--tv-text-body)!important;transition:transform var(--tv-dur) var(--tv-ease)}
[data-house-theme="travel"] .tv-next:hover{transform:translateY(-2px)}
[data-house-theme="travel"] .tv-next>span>b{display:block;font:var(--tv-display-weight) var(--tv-fs-lg)/1.2 var(--tv-font-display);letter-spacing:-.02em;color:var(--tv-text-strong)}
[data-house-theme="travel"] .tv-next small{display:block;font:500 var(--tv-fs-xs)/1.5 var(--tv-font-sans);color:var(--tv-text-muted)}
[data-house-theme="travel"] .tv-next .tv-stamp{width:56px;padding:8px 0}[data-house-theme="travel"] .tv-next .tv-stamp b{font-size:20px}
[data-house-theme="travel"] .tv-next>.tv-ic{color:var(--tv-text-strong)}
@media(max-width:900px){[data-house-theme="travel"] .tv-hero__grid{grid-template-columns:1fr}[data-house-theme="travel"] .tv-next{max-width:none}}
/* intro */
[data-house-theme="travel"] .tv-intro{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,3.2fr);gap:var(--tv-space-6) var(--tv-space-7);align-items:start}
[data-house-theme="travel"] .tv-intro__big{max-width:none;font:500 clamp(24px,3.1vw,46px)/1.2 var(--tv-font-display);letter-spacing:-.028em;color:var(--tv-text-strong)}
[data-house-theme="travel"] .tv-perks--line{grid-column:1/-1;margin-top:var(--tv-space-6);padding-top:var(--tv-space-6);border-top:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-perks .tv-mark{color:var(--tv-accent)}
@media(max-width:800px){[data-house-theme="travel"] .tv-intro{grid-template-columns:1fr}}
/* next trip, editorial split */
[data-house-theme="travel"] .tv-feature{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);gap:clamp(28px,5.5vw,96px);align-items:center}
[data-house-theme="travel"] .tv-feature__photo{position:relative;display:block}
[data-house-theme="travel"] .tv-feature__photo .tv-ph{width:100%;aspect-ratio:4/5;max-height:780px;border-radius:var(--tv-radius-panel);box-shadow:var(--tv-shadow-lift)}
[data-house-theme="travel"] .tv-feature__date{position:absolute;right:-20px;top:40px;padding:6px;border-radius:24px;background:var(--tv-surface-raised);box-shadow:var(--tv-shadow-lift)}
[data-house-theme="travel"] .tv-feature__date .tv-stamp{width:86px}
[data-house-theme="travel"] .tv-feature__body{display:grid;gap:18px;justify-items:start}
[data-house-theme="travel"] .tv-feature__body h2{font-size:clamp(36px,5vw,78px)}
[data-house-theme="travel"] .tv-feature__facts{display:grid;grid-template-columns:1fr 1fr;column-gap:var(--tv-space-5);width:100%;margin:6px 0 0;border-top:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-feature__facts>div{padding:14px 0;border-bottom:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-feature__facts dt{display:flex;align-items:center;gap:6px;font:600 var(--tv-fs-xs)/1.3 var(--tv-font-sans);color:var(--tv-text-muted)}
[data-house-theme="travel"] .tv-feature__facts dt .tv-ic{width:15px;height:15px}
[data-house-theme="travel"] .tv-feature__facts dd{margin:5px 0 0;font:600 var(--tv-fs-lg)/1.3 var(--tv-font-sans);color:var(--tv-text-strong)}
[data-house-theme="travel"] .tv-feature__days{list-style:none;width:100%;margin:0;padding:0;display:grid;gap:8px}
[data-house-theme="travel"] .tv-feature__days li{display:grid;grid-template-columns:64px 1fr;align-items:baseline;font-size:var(--tv-fs-md);color:var(--tv-text-strong)}
[data-house-theme="travel"] .tv-feature__days span{font:600 var(--tv-fs-xs)/1.3 var(--tv-font-sans);color:var(--tv-text-muted)}
[data-house-theme="travel"] .tv-feature__days .tv-muted{color:var(--tv-text-muted)}
@media(max-width:860px){[data-house-theme="travel"] .tv-feature{grid-template-columns:1fr}[data-house-theme="travel"] .tv-feature__date{right:16px;top:16px}}
/* poster rail */
[data-house-theme="travel"] .tv-rail{display:flex;gap:var(--tv-space-5);overflow-x:auto;scroll-snap-type:x proximity;padding:6px max(var(--tv-gutter),calc((100% - var(--tv-maxw))/2)) 30px;scrollbar-width:none}
[data-house-theme="travel"] .tv-rail::-webkit-scrollbar{display:none}
[data-house-theme="travel"] .tv-poster{position:relative;flex:0 0 clamp(250px,27vw,400px);scroll-snap-align:start;overflow:hidden;isolation:isolate;border-radius:var(--tv-radius-panel);box-shadow:var(--tv-shadow-soft);text-decoration:none;color:var(--tv-text-on-photo)!important;transition:transform 300ms var(--tv-ease),box-shadow 300ms var(--tv-ease)}
[data-house-theme="travel"] .tv-poster:hover{transform:translateY(-4px);box-shadow:var(--tv-shadow-lift)}
[data-house-theme="travel"] .tv-poster .tv-ph{aspect-ratio:3/4;border-radius:0;box-shadow:none}
[data-house-theme="travel"] .tv-poster::after{content:"";position:absolute;inset:38% 0 0;z-index:1;pointer-events:none;background:linear-gradient(180deg,transparent,color-mix(in srgb,var(--tv-photo-scrim) 84%,transparent))}
[data-house-theme="travel"] .tv-poster__chip{position:absolute;left:16px;top:16px;z-index:2;display:inline-flex;border-radius:var(--tv-radius-pill);background:var(--tv-paper-50)}
[data-house-theme="travel"] .tv-poster__txt{position:absolute;left:22px;right:22px;bottom:22px;z-index:2;display:grid;gap:6px}
[data-house-theme="travel"] .tv-poster__txt b{font:var(--tv-display-weight) clamp(22px,2.2vw,30px)/1.08 var(--tv-font-display);letter-spacing:-.03em}
[data-house-theme="travel"] .tv-poster__txt small{font:500 var(--tv-fs-xs)/1.4 var(--tv-font-sans)}
[data-house-theme="travel"] .tv-poster .tv-ph .tv-sample{left:auto;right:14px;top:14px;bottom:auto}
/* how it works, on the deep band */
[data-house-theme="travel"] .tv-sec--deep .tv-route{color:var(--tv-border-strong)}
[data-house-theme="travel"] .tv-nums{list-style:none;margin:0;padding:var(--tv-space-6) 0 0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:var(--tv-space-6)}
[data-house-theme="travel"] .tv-nums li{display:grid;gap:10px;align-content:start}
[data-house-theme="travel"] .tv-nums__n{font:var(--tv-display-weight) clamp(44px,5vw,76px)/1 var(--tv-font-display);letter-spacing:-.04em;color:var(--tv-accent)}
[data-house-theme="travel"] .tv-nums h3{margin-top:6px}
/* hosts */
[data-house-theme="travel"] .tv-people{display:grid;grid-template-columns:minmax(0,.82fr) minmax(0,1fr);gap:clamp(28px,5.5vw,96px);align-items:center}
[data-house-theme="travel"] .tv-people__photo .tv-ph{aspect-ratio:4/5;border-radius:var(--tv-radius-panel);box-shadow:var(--tv-shadow-lift)}
[data-house-theme="travel"] .tv-people__list{display:grid}
[data-house-theme="travel"] .tv-person{display:grid;grid-template-columns:auto 1fr;gap:18px;align-items:start;padding-block:20px;border-top:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-person:last-child{border-bottom:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-person .tv-avatar{width:64px;font-size:26px}
[data-house-theme="travel"] .tv-person p{margin-top:6px}
@media(max-width:860px){[data-house-theme="travel"] .tv-people{grid-template-columns:1fr}[data-house-theme="travel"] .tv-people__photo{max-width:440px}}
/* traveler notes */
[data-house-theme="travel"] .tv-voices{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:clamp(28px,5vw,88px);align-items:start}
[data-house-theme="travel"] .tv-voices__big{position:sticky;top:112px;margin:0;display:grid;gap:22px}
[data-house-theme="travel"] .tv-voices__big blockquote{margin:0;font:500 clamp(30px,4.2vw,62px)/1.06 var(--tv-font-display);letter-spacing:-.035em;color:var(--tv-text-strong);text-wrap:balance}
[data-house-theme="travel"] .tv-voices__rest{display:grid;gap:var(--tv-space-4)}
@media(max-width:860px){[data-house-theme="travel"] .tv-voices{grid-template-columns:1fr}[data-house-theme="travel"] .tv-voices__big{position:static}}
/* closing photo */
[data-house-theme="travel"] .tv-closer{position:relative;min-height:min(86svh,860px);display:grid;align-items:end;isolation:isolate;overflow:hidden;color:var(--tv-text-on-photo);background:var(--tv-surface-deep)}
[data-house-theme="travel"] .tv-closer>.tv-ph{position:absolute;inset:0;z-index:-2;width:100%;height:100%;margin:0;border-radius:0;aspect-ratio:auto;box-shadow:none}
[data-house-theme="travel"] .tv-closer::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background:linear-gradient(180deg,transparent 28%,color-mix(in srgb,var(--tv-photo-scrim) 82%,transparent) 100%)}
[data-house-theme="travel"] .tv-closer__in{display:grid;gap:18px;justify-items:start;padding-block:clamp(140px,22vh,260px) clamp(36px,6vw,88px)}
[data-house-theme="travel"] .tv-closer h2{color:var(--tv-text-on-photo);font-size:clamp(40px,6.4vw,104px);max-width:13ch}
[data-house-theme="travel"] .tv-closer p{color:var(--tv-text-on-photo);font-size:var(--tv-fs-xl)}
[data-house-theme="travel"] .tv-closer>.tv-ph .tv-sample{left:auto;right:var(--tv-gutter);top:20px;bottom:auto}
/* footer, deep and full-bleed */
[data-house-theme="travel"] .tv-footer{margin:0;border-radius:0;overflow:hidden;background:var(--tv-surface-deep);color:var(--tv-text-body);box-shadow:none;padding-block:clamp(48px,7vw,104px) 20px}
[data-house-theme="travel"] .tv-footer__top{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:var(--tv-space-7);align-items:end;margin-bottom:var(--tv-space-7);padding-bottom:var(--tv-space-7);border-bottom:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-footer__line{font-size:clamp(28px,3.6vw,54px);max-width:17ch}
[data-house-theme="travel"] .tv-footer__grid{grid-template-columns:repeat(3,minmax(0,1fr));max-width:860px}
[data-house-theme="travel"] .tv-footer__mark{margin:var(--tv-space-7) 0 -.1em;font:var(--tv-display-weight) clamp(72px,19vw,330px)/.8 var(--tv-font-display);letter-spacing:-.06em;white-space:nowrap;color:var(--tv-text-strong);opacity:.08;user-select:none}
@media(max-width:760px){[data-house-theme="travel"] .tv-footer__top{grid-template-columns:1fr}[data-house-theme="travel"] .tv-footer__grid{grid-template-columns:1fr 1fr}}
/* fixes */
[data-house-theme="travel"] .tv-hero--screen,[data-house-theme="travel"] .tv-closer{grid-template-columns:minmax(0,1fr)}
[data-house-theme="travel"] .tv-hero--screen>.tv-wrap,[data-house-theme="travel"] .tv-closer>.tv-wrap{justify-self:center;margin-inline:auto}
[data-house-theme="travel"] .tv-hero__grid{padding-top:clamp(110px,15vh,200px)}
[data-house-theme="travel"] .tv-hero--screen .tv-lead{font-size:clamp(17px,1.5vw,21px)}
[data-house-theme="travel"] .tv-samplebar{display:none}
[data-house-theme="travel"] .tv-nums{grid-template-columns:repeat(4,minmax(0,1fr))}
@media(max-width:760px){[data-house-theme="travel"] .tv-nums{grid-template-columns:1fr 1fr}}
@media(max-width:420px){[data-house-theme="travel"] .tv-nums{grid-template-columns:1fr}}
[data-house-theme="travel"] .tv-poster .tv-ph .tv-sample{display:none}
[data-house-theme="travel"] .tv-header--over:not(.is-stuck):not(.is-open) .tv-nav a[aria-current]{background:color-mix(in srgb,var(--tv-text-on-photo) 22%,transparent)}
/* ===== Header v3: a clean full-width bar. No pill, no shadow box. Transparent over a photo, solid paper once scrolled. ===== */
[data-house-theme="travel"] .tv-header{position:sticky;top:0;z-index:40;padding:0;background:color-mix(in srgb,var(--tv-bg-canvas) 88%,transparent);backdrop-filter:saturate(1.4) blur(18px);border-bottom:1px solid var(--tv-border-hair);transition:background 260ms var(--tv-ease),border-color 260ms var(--tv-ease)}
[data-house-theme="travel"] .tv-header__in{min-height:76px;padding:0;gap:clamp(16px,3vw,44px);border-radius:0;background:none!important;box-shadow:none!important;backdrop-filter:none!important;transition:min-height 260ms var(--tv-ease)}
[data-house-theme="travel"] .tv-header.is-stuck .tv-header__in{min-height:62px}
[data-house-theme="travel"] .tv-logo{margin-right:auto;font:var(--tv-display-weight) 23px/1 var(--tv-font-display);letter-spacing:-.04em}
[data-house-theme="travel"] .tv-logo .tv-mark{width:24px;height:24px}
[data-house-theme="travel"] .tv-nav{gap:clamp(18px,2.4vw,36px)}
[data-house-theme="travel"] .tv-nav a{position:relative;min-height:44px;padding:0;border-radius:0;background:none!important;box-shadow:none!important;font:500 var(--tv-fs-md)/1 var(--tv-font-sans);letter-spacing:-.005em;color:var(--tv-text-body)}
[data-house-theme="travel"] .tv-nav a::after{content:"";position:absolute;left:0;right:0;bottom:8px;height:1.5px;background:currentColor;transform:scaleX(0);transform-origin:0 50%;transition:transform 240ms var(--tv-ease)}
[data-house-theme="travel"] .tv-nav a:hover{color:var(--tv-text-strong)}
[data-house-theme="travel"] .tv-nav a:hover::after,[data-house-theme="travel"] .tv-nav a[aria-current]::after{transform:scaleX(1)}
[data-house-theme="travel"] .tv-nav a[aria-current]{color:var(--tv-text-strong)}
[data-house-theme="travel"] .tv-header .tv-btn--call{min-height:44px;padding:0 20px;font-size:var(--tv-fs-sm);background:var(--tv-text-strong);color:var(--tv-bg-canvas)!important;box-shadow:none}
[data-house-theme="travel"] .tv-header .tv-btn--call:hover{background:var(--tv-action-primary);color:var(--tv-action-primary-text)!important}
[data-house-theme="travel"] .tv-header .tv-btn--call .tv-ic{display:none}
[data-house-theme="travel"] .tv-burger{border-radius:50%}
[data-house-theme="travel"] .tv-menu{margin:0;padding:8px var(--tv-gutter) 24px;border-radius:0;border-top:1px solid var(--tv-border-hair);background:var(--tv-bg-canvas);box-shadow:none}
[data-house-theme="travel"] .tv-header.is-open{background:var(--tv-bg-canvas)}
/* over a full-screen photo */
[data-house-theme="travel"] .tv-page>.tv-header--over{position:fixed;left:0;right:0}
[data-house-theme="travel"] .tv-header--over:not(.is-stuck):not(.is-open){background:transparent;backdrop-filter:none;border-bottom-color:transparent}
[data-house-theme="travel"] .tv-header--over:not(.is-stuck):not(.is-open) .tv-header__in{min-height:92px}
[data-house-theme="travel"] .tv-header--over:not(.is-stuck):not(.is-open) .tv-logo,[data-house-theme="travel"] .tv-header--over:not(.is-stuck):not(.is-open) .tv-nav a,[data-house-theme="travel"] .tv-header--over:not(.is-stuck):not(.is-open) .tv-burger{color:var(--tv-text-on-photo)!important}
[data-house-theme="travel"] .tv-header--over:not(.is-stuck):not(.is-open) .tv-btn--call{background:var(--tv-text-on-photo);color:var(--tv-ink-900)!important}
[data-house-theme="travel"] .tv-header--over:not(.is-stuck):not(.is-open) .tv-btn--call:hover{background:var(--tv-action-primary);color:var(--tv-action-primary-text)!important}
/* in the block library the "over" variant has no photo behind it, so give it the deep ground */
@media(max-width:900px){[data-house-theme="travel"] .tv-header__in{min-height:64px}[data-house-theme="travel"] .tv-header--over:not(.is-stuck):not(.is-open) .tv-header__in{min-height:72px}}
/* wordmark: the name, set in the display face. No symbol. */
[data-house-theme="travel"] .tv-logo{font:700 28px/1 var(--tv-font-display);letter-spacing:-.055em;gap:0}
[data-house-theme="travel"] .tv-header.is-stuck .tv-logo{font-size:25px}
[data-house-theme="travel"] .tv-wordmark{font:700 1em/1 var(--tv-font-display);letter-spacing:-.055em;color:var(--tv-text-strong)}
[data-house-theme="travel"] .tv-footer__mark{font-weight:700;letter-spacing:-.065em}
[data-house-theme="travel"] .share__by.tv-wordmark{font-weight:700;letter-spacing:-.055em;color:var(--tv-text-strong)}
/* ===== Inner pages ===== */
[data-house-theme="travel"] .tv-hero--page{min-height:clamp(440px,64svh,720px)}
[data-house-theme="travel"] .tv-hero--page h1{font-size:clamp(40px,6.4vw,104px);max-width:15ch}
[data-house-theme="travel"] .tv-hero--page .tv-hero__grid{padding-top:clamp(120px,16vh,180px)}
[data-house-theme="travel"] .tv-seal{display:grid;place-items:center;width:104px;height:104px;border-radius:50%;color:var(--tv-text-on-photo);background:color-mix(in srgb,var(--tv-text-on-photo) 14%,transparent);backdrop-filter:blur(10px);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--tv-text-on-photo) 50%,transparent)}
[data-house-theme="travel"] .tv-seal .tv-mark{color:inherit}
@media(max-width:900px){[data-house-theme="travel"] .tv-seal{display:none}}
[data-house-theme="travel"] .tv-pagehead h1{font-size:clamp(40px,6.4vw,104px)}
/* filters: a sticky paper bar under the header */
[data-house-theme="travel"] .tv-filterbar{position:sticky;top:62px;z-index:20;background:color-mix(in srgb,var(--tv-bg-canvas) 90%,transparent);backdrop-filter:blur(14px);border-bottom:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-filters{display:flex;flex-wrap:wrap;gap:10px 32px;padding-block:14px}
[data-house-theme="travel"] .tv-filters .tv-pill{min-height:40px;padding:0 14px}
/* posters in a grid */
[data-house-theme="travel"] .tv-posters{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:var(--tv-space-5)}
[data-house-theme="travel"] .tv-posters--2{grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))}
[data-house-theme="travel"] .tv-posters .tv-poster{flex:none}
[data-house-theme="travel"] .tv-poster__txt .tv-mark{color:inherit;margin-bottom:2px}
[data-house-theme="travel"] .tv-posters--2 .tv-poster .tv-ph{aspect-ratio:4/5}
[data-house-theme="travel"] .tv-season{grid-template-columns:minmax(120px,220px) minmax(0,1fr);border-top:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-season>h3{font-size:clamp(28px,3.2vw,44px);letter-spacing:var(--tv-tracking-display);color:var(--tv-text-strong);position:sticky;top:140px;align-self:start}
/* editorial split helpers */
[data-house-theme="travel"] .tv-feature--flip .tv-feature__photo{order:2}
@media(max-width:860px){[data-house-theme="travel"] .tv-feature--flip .tv-feature__photo{order:0}}
[data-house-theme="travel"] .tv-feature--link{text-decoration:none;color:inherit!important}
[data-house-theme="travel"] .tv-feature--link .tv-feature__photo .tv-ph{aspect-ratio:4/3}
[data-house-theme="travel"] .tv-feature--link:hover h2{color:var(--tv-text-link)}
[data-house-theme="travel"] .tv-feature__body>p{max-width:54ch}
[data-house-theme="travel"] .tv-iconlist{display:grid;gap:0;width:100%;margin:8px 0 0}
[data-house-theme="travel"] .tv-iconlist>div{display:grid;grid-template-columns:auto 1fr;gap:18px;align-items:center;padding-block:16px;border-top:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-iconlist>div:last-child{border-bottom:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-iconlist dt{font:600 var(--tv-fs-xs)/1.3 var(--tv-font-sans);color:var(--tv-text-muted)}
[data-house-theme="travel"] .tv-iconlist dd{margin:3px 0 0;font:500 var(--tv-fs-lg)/1.4 var(--tv-font-sans);color:var(--tv-text-strong)}
/* itinerary beside a photo */
[data-house-theme="travel"] .tv-itinwrap{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,.75fr);gap:clamp(28px,5vw,88px);align-items:start}
[data-house-theme="travel"] .tv-itin__aside{position:sticky;top:104px;display:grid;gap:var(--tv-space-4)}
[data-house-theme="travel"] .tv-itin__aside .tv-ph{border-radius:var(--tv-radius-panel);box-shadow:var(--tv-shadow-lift)}
[data-house-theme="travel"] .tv-itin__note{display:grid;grid-template-columns:auto 1fr;gap:14px;align-items:start}
[data-house-theme="travel"] .tv-itin__note .tv-mark{color:var(--tv-action-primary)}
@media(max-width:900px){[data-house-theme="travel"] .tv-itinwrap{grid-template-columns:1fr}[data-house-theme="travel"] .tv-itin__aside{position:static;grid-template-columns:1fr}[data-house-theme="travel"] .tv-itin__aside .tv-ph{aspect-ratio:16/9}}
/* quiet full-bleed statement */
[data-house-theme="travel"] .tv-closer--quiet{min-height:min(70svh,680px)}
[data-house-theme="travel"] .tv-closer--quiet h2{font-size:clamp(34px,5vw,80px);max-width:17ch}
[data-house-theme="travel"] .tv-closer--quiet .tv-mark{color:var(--tv-text-on-photo)}
/* private note */
[data-house-theme="travel"] .tv-private{position:sticky;top:104px;background:var(--tv-accent-soft);box-shadow:none}
[data-house-theme="travel"] .tv-private>.tv-ic{width:30px;height:30px;color:var(--tv-accent)}
[data-house-theme="travel"] .tv-private .tv-xs .tv-ic{width:14px;height:14px;vertical-align:-2px}
/* gift card on the deep ground */
[data-house-theme="travel"] .tv-giftcard{background:var(--tv-surface-deep);color:var(--tv-text-body);--tv-ground:var(--tv-bg-canvas)}
[data-house-theme="travel"] .tv-giftcard .tv-trip__body{min-height:200px}
[data-house-theme="travel"] .tv-giftcard h3{font-size:var(--tv-display-md);color:var(--tv-text-strong)}
[data-house-theme="travel"] .tv-giftcard .tv-stub{border-top-color:var(--tv-border-strong)}
/* 404 */
[data-house-theme="travel"] .tv-404{min-height:100svh;background:var(--tv-surface-deep);color:var(--tv-text-body)}
[data-house-theme="travel"] .tv-404 h1{font-size:clamp(56px,10vw,160px);color:var(--tv-text-strong)}
[data-house-theme="travel"] .tv-404 .tv-mark{color:var(--tv-accent)}
/* prose page */
[data-house-theme="travel"] .tv-prose{max-width:720px}
[data-house-theme="travel"] .tv-prose>p{font-size:clamp(18px,1.5vw,20px);line-height:1.65;max-width:none}
[data-house-theme="travel"] .tv-prose h1{font-size:clamp(40px,6vw,88px)}
[data-house-theme="travel"] .tv-prose .tv-postcard{margin-inline:clamp(-120px,-8vw,0px);border-radius:var(--tv-radius-panel);padding:0;box-shadow:var(--tv-shadow-lift);background:none}
[data-house-theme="travel"] .tv-prose .tv-postcard .tv-ph{border-radius:var(--tv-radius-panel);aspect-ratio:16/9}
[data-house-theme="travel"] .tv-prose .tv-postcard figcaption{padding:12px 4px 0;color:var(--tv-text-muted)}
[data-house-theme="travel"] .tv-pull{margin:12px 0;padding-left:22px;border-left:3px solid var(--tv-action-primary);font:500 clamp(24px,2.6vw,36px)/1.2 var(--tv-font-display);letter-spacing:-.03em;color:var(--tv-text-strong)}
/* facts strip */
[data-house-theme="travel"] .tv-facts dt .tv-ic{width:15px;height:15px}
[data-house-theme="travel"] .tv-keyfacts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:0;margin:0;border-block:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-keyfacts>div{padding:20px 20px 20px 0}
[data-house-theme="travel"] .tv-keyfacts>div+div{padding-left:20px;border-left:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-keyfacts dt{display:flex;align-items:center;gap:6px;font:600 var(--tv-fs-xs)/1.3 var(--tv-font-sans);color:var(--tv-text-muted)}
[data-house-theme="travel"] .tv-keyfacts dt .tv-ic{width:15px;height:15px}
[data-house-theme="travel"] .tv-keyfacts dd{margin:6px 0 0;font:var(--tv-display-weight) var(--tv-display-xs)/1.2 var(--tv-font-display);letter-spacing:-.02em;color:var(--tv-text-strong)}
@media(max-width:560px){[data-house-theme="travel"] .tv-keyfacts>div+div{padding-left:0;border-left:0;border-top:1px solid var(--tv-border-hair)}}
/* sunken call band becomes deep */
[data-house-theme="travel"] .tv-agenda .tv-stamp{width:64px}
[data-house-theme="travel"] .tv-page{overflow-x:clip}
[data-house-theme="travel"] .tv-filterbar{top:61px}
[data-house-theme="travel"] .tv-footer li a{color:var(--tv-text-body)}[data-house-theme="travel"] .tv-footer li a .tv-ic{color:var(--tv-accent);stroke:currentColor;fill:none}
/* ===== Performance: the grain is one static PNG tile, drawn once over the page. No SVG filters, no blend modes. ===== */
[data-house-theme="travel"]::after{background-size:128px 128px;opacity:calc(var(--tv-grain-opacity)*.9);mix-blend-mode:normal}
[data-house-theme="travel"] .tv-ph::after{display:none}
[data-house-theme="travel"] .tv-sec--sunken::before,[data-house-theme="travel"] .tv-cta::before,[data-house-theme="travel"] .tv-footer::before,[data-house-theme="travel"] .tv-sec--deep::before,[data-house-theme="travel"] .sp::after{mix-blend-mode:normal;background-size:128px 128px}
[data-house-theme="travel"] .tv-sec--deep::before,[data-house-theme="travel"] .tv-footer::before{opacity:.5}
[data-house-theme="travel"] .tv-ph img{transition:none}
[data-house-theme="travel"] .tv-header{backdrop-filter:blur(12px)}
[data-house-theme="travel"] .tv-next,[data-house-theme="travel"] .tv-float,[data-house-theme="travel"] .tv-btn--onphoto,[data-house-theme="travel"] .tv-seal{backdrop-filter:none}
[data-house-theme="travel"] .tv-next{background:var(--tv-surface-raised)}
[data-house-theme="travel"] .tv-btn--onphoto{background:color-mix(in srgb,var(--tv-photo-scrim) 38%,transparent)}
[data-house-theme="travel"] .tv-seal{background:color-mix(in srgb,var(--tv-photo-scrim) 30%,transparent)}
[data-house-theme="travel"] .tv-filterbar{backdrop-filter:none;background:var(--tv-bg-canvas)}
[data-house-theme="travel"]::after{opacity:calc(var(--tv-grain-opacity)*.42)}
[data-house-theme="travel"] .tv-hero--screen h1{font-size:clamp(40px,6.4vw,112px)}
/* phone fixes */
@media(max-width:700px){[data-house-theme="travel"] .tv-season{grid-template-columns:1fr;gap:var(--tv-space-4)}[data-house-theme="travel"] .tv-season>h3{position:static}
[data-house-theme="travel"] .tv-filterbar{position:static}
[data-house-theme="travel"] .tv-filters{flex-direction:column;gap:8px;padding-block:12px}
[data-house-theme="travel"] .tv-filters>.tv-row{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;margin-inline:calc(-1*var(--tv-gutter));padding-inline:var(--tv-gutter)}
[data-house-theme="travel"] .tv-filters>.tv-row::-webkit-scrollbar{display:none}
[data-house-theme="travel"] .tv-filters .tv-pill,[data-house-theme="travel"] .tv-filters .tv-label{flex:none}}
/* key facts: gap and row rules, no stray cell borders */
[data-house-theme="travel"] .tv-keyfacts{grid-template-columns:repeat(5,minmax(0,1fr));gap:0 var(--tv-space-5);border-block:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .tv-keyfacts>div,[data-house-theme="travel"] .tv-keyfacts>div+div{padding:20px 0;border-left:0;border-top:0}
@media(max-width:900px){[data-house-theme="travel"] .tv-keyfacts{grid-template-columns:repeat(3,minmax(0,1fr));border-bottom:0}[data-house-theme="travel"] .tv-keyfacts>div,[data-house-theme="travel"] .tv-keyfacts>div+div{border-bottom:1px solid var(--tv-border-hair)}}
@media(max-width:520px){[data-house-theme="travel"] .tv-keyfacts{grid-template-columns:repeat(2,minmax(0,1fr))}}
[data-house-theme="travel"] .tv-room .tv-meta{display:flex;align-items:flex-start}[data-house-theme="travel"] .tv-room .tv-meta .tv-mark{margin-top:2px}
@media(max-width:700px){[data-house-theme="travel"] .tv-filters{display:grid;grid-template-columns:minmax(0,1fr)}[data-house-theme="travel"] .tv-filters>.tv-row{min-width:0;width:calc(100% + 2*var(--tv-gutter));max-width:100vw}}
@media(max-width:900px){[data-house-theme="travel"] .tv-keyfacts{border-bottom:1px solid var(--tv-border-hair)}[data-house-theme="travel"] .tv-keyfacts>div:nth-last-child(-n+2),[data-house-theme="travel"] .tv-keyfacts>div+div:nth-last-child(-n+2){border-bottom:0}}
@media(max-width:520px){[data-house-theme="travel"] .tv-keyfacts>div:nth-last-child(2),[data-house-theme="travel"] .tv-keyfacts>div+div:nth-last-child(2){border-bottom:1px solid var(--tv-border-hair)}}
/* ===== Retro layer, used lightly: round ink stamps, ticket stubs, dotted rules. =====
   Rule of thumb: dotted lines join the parts of one object (a ticket, a list of facts, steps). Solid hairlines separate unrelated rows. */
/* the round date stamp is back: ring, dashed inner ring, a small tilt */
[data-house-theme="travel"] .tv-stamp{width:84px;aspect-ratio:1;padding:0;border-radius:50%;background:none;border:1.5px solid currentColor;outline:1px dashed currentColor;outline-offset:-6px;transform:rotate(-7deg);place-content:center;gap:0}
[data-house-theme="travel"] .tv-stamp--gold,[data-house-theme="travel"] .tv-stamp--teal{background:none}
[data-house-theme="travel"] .tv-stamp b{font-size:24px}
[data-house-theme="travel"][data-ground="deep"] .tv-stamp,[data-house-theme="travel"] [data-ground="deep"] .tv-stamp{color:var(--tv-gold-400)!important}
[data-house-theme="travel"] .tv-agenda .tv-stamp{width:68px;transform:rotate(-5deg)}[data-house-theme="travel"] .tv-agenda .tv-stamp b{font-size:20px}
[data-house-theme="travel"] .tv-next .tv-stamp,[data-house-theme="travel"] .tv-float .tv-stamp,[data-house-theme="travel"] .sp-cal .tv-stamp{width:62px;padding:0}[data-house-theme="travel"] .tv-next .tv-stamp b,[data-house-theme="travel"] .sp-cal .tv-stamp b{font-size:19px}
[data-house-theme="travel"] .tv-note .tv-stamp{width:62px;background:none}[data-house-theme="travel"] .tv-note .tv-stamp b{font-size:18px}
[data-house-theme="travel"] .tv-feature__date{padding:8px;border-radius:50%;background:var(--tv-bg-canvas);box-shadow:var(--tv-shadow-soft);transform:rotate(-8deg)}
[data-house-theme="travel"] .tv-feature__date .tv-stamp{width:104px;transform:none}[data-house-theme="travel"] .tv-feature__date .tv-stamp b{font-size:30px}
[data-house-theme="travel"] .share .tv-stamp{display:grid;grid-auto-flow:row;width:150px;padding:0;border-radius:50%;background:none;gap:0}
[data-house-theme="travel"] .share--tall .tv-stamp{width:260px;padding:0;border-radius:50%}
/* postage stamp with a perforated edge, cancelled by the date stamp */
[data-house-theme="travel"] .tv-postage{position:relative;display:grid;place-items:center;width:60px;height:70px;box-sizing:border-box;flex:none;color:var(--tv-lagoon-700);background:radial-gradient(circle,transparent 2.6px,var(--tv-lagoon-100) 3px) -5px -5px/10px 10px}
[data-house-theme="travel"] .tv-postage::before{content:"";position:absolute;inset:6px;background:var(--tv-lagoon-100);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--tv-lagoon-700) 35%,transparent)}
[data-house-theme="travel"] .tv-postage .tv-mark{position:relative;color:inherit}
[data-house-theme="travel"] .tv-cancel{display:inline-flex;align-items:flex-start}
[data-house-theme="travel"] .tv-cancel .tv-stamp{position:relative;margin:16px 0 0 -22px}
/* ink stamp: the terminal statuses read as stamped, not as pills */
[data-house-theme="travel"] .tv-chip--out,[data-house-theme="travel"] .tv-chip--closed,[data-house-theme="travel"] .tv-chip--past{border-radius:6px;background:transparent;box-shadow:inset 0 0 0 1.5px currentColor;transform:rotate(-2deg)}
[data-house-theme="travel"] .tv-chip--out{color:var(--tv-coral-700)}
[data-house-theme="travel"][data-time="night"] .tv-chip--out,[data-house-theme="travel"] [data-time="night"] .tv-chip--out{color:var(--tv-coral-400)}
[data-house-theme="travel"] .tv-poster__chip:has(.tv-chip--out,.tv-chip--closed,.tv-chip--past),[data-house-theme="travel"] .tv-trip__chip:has(.tv-chip--out,.tv-chip--closed,.tv-chip--past){border-radius:8px;padding:2px;transform:rotate(-2deg)}
[data-house-theme="travel"] .tv-poster__chip .tv-chip--out{color:var(--tv-coral-700)}
/* ticket stubs */
[data-house-theme="travel"] .tv-perf{border-top:2px dotted var(--tv-border-strong)}
@media(min-width:820px){[data-house-theme="travel"] .tv-trip--wide>.tv-trip__side{border-left:2px dotted var(--tv-border-strong)}}
[data-house-theme="travel"] .tv-feature__facts{position:relative;grid-template-columns:1fr 1fr;column-gap:0;border-top:0;padding:4px 0;border-radius:18px;background:var(--tv-surface-card);box-shadow:var(--tv-shadow-soft),var(--tv-shadow-inset)}
[data-house-theme="travel"] .tv-feature__facts>div{padding:16px 22px;border-bottom:0}
[data-house-theme="travel"] .tv-feature__facts>div:nth-child(odd){border-right:2px dotted var(--tv-border-strong)}
[data-house-theme="travel"] .tv-feature__facts>div:nth-child(n+3){border-top:2px dotted var(--tv-border-strong)}
[data-house-theme="travel"] .tv-feature__facts::before,[data-house-theme="travel"] .tv-feature__facts::after{content:"";position:absolute;top:50%;width:20px;height:20px;margin-top:-10px;border-radius:50%;background:var(--tv-ground,var(--tv-bg-canvas));box-shadow:inset 0 0 0 1px var(--tv-border-hair)}
[data-house-theme="travel"] .tv-feature__facts::before{left:-10px}[data-house-theme="travel"] .tv-feature__facts::after{right:-10px}
/* token-ok: #000 is the opaque stop of a mask image, as the export writes it */
[data-house-theme="travel"] .tv-next{border-radius:18px;-webkit-mask:radial-gradient(circle 9px at 90px 0,transparent 96%,#000) top/100% 51% no-repeat,radial-gradient(circle 9px at 90px 100%,transparent 96%,#000) bottom/100% 51% no-repeat;mask:radial-gradient(circle 9px at 90px 0,transparent 96%,#000) top/100% 51% no-repeat,radial-gradient(circle 9px at 90px 100%,transparent 96%,#000) bottom/100% 51% no-repeat;box-shadow:none;padding:14px 18px 14px 14px;gap:0}
[data-house-theme="travel"] .tv-next>span:not(.tv-stamp){margin-left:14px;padding:4px 14px 4px 16px;border-left:2px dotted var(--tv-border-strong)}
[data-house-theme="travel"] .tv-keyfacts{border-block:2px dotted var(--tv-border-strong)}
/* dotted rules inside objects */
[data-house-theme="travel"] .tv-label--accent::before{width:22px;height:2px;border-radius:0;background:radial-gradient(circle,currentColor 1px,transparent 1.4px) 0 50%/7px 2px repeat-x}
[data-house-theme="travel"] .tv-hero__kicker::before{width:36px;height:2px;border-radius:0;background:radial-gradient(circle,currentColor 1px,transparent 1.4px) 0 50%/7px 2px repeat-x}
[data-house-theme="travel"] .tv-divider::before,[data-house-theme="travel"] .tv-divider::after{height:2px;background:radial-gradient(circle,currentColor 1px,transparent 1.4px) 0 50%/9px 2px repeat-x}
[data-house-theme="travel"] .tv-iconlist>div,[data-house-theme="travel"] .tv-person{border-top:2px dotted var(--tv-border-strong)}
[data-house-theme="travel"] .tv-iconlist>div:last-child,[data-house-theme="travel"] .tv-person:last-child{border-bottom:2px dotted var(--tv-border-strong)}
[data-house-theme="travel"] .tv-perks--line{border-top:2px dotted var(--tv-border-strong)}
[data-house-theme="travel"] .tv-footer__top{border-bottom:2px dotted var(--tv-border-strong)}
[data-house-theme="travel"] .tv-holdnote{border-top:2px dotted var(--tv-border-strong)}
/* the round seal on page banners is a stamp too */
[data-house-theme="travel"] .tv-seal{background:none;box-shadow:none;border:1.5px solid currentColor;outline:1px dashed currentColor;outline-offset:-7px;transform:rotate(-8deg)}
/* hero ticket: notch lines up with the dotted tear line */
/* token-ok: #000 is the opaque stop of a mask image, as the export writes it */
[data-house-theme="travel"] .tv-next{-webkit-mask:radial-gradient(circle 9px at 91px 0,transparent 96%,#000) top/100% 51% no-repeat,radial-gradient(circle 9px at 91px 100%,transparent 96%,#000) bottom/100% 51% no-repeat;mask:radial-gradient(circle 9px at 91px 0,transparent 96%,#000) top/100% 51% no-repeat,radial-gradient(circle 9px at 91px 100%,transparent 96%,#000) bottom/100% 51% no-repeat}
[data-house-theme="travel"] .tv-next .tv-stamp{flex:none;width:62px}
[data-house-theme="travel"] .tv-next>span:not(.tv-stamp){margin-left:14px}
/* ===== Retro layer, second pass: ticket posters, round text seals, a ticker, postcards, an airmail envelope. ===== */
/* ticket numbers and small caps-free ticket type */
[data-house-theme="travel"] .tv-admit{display:flex;align-items:center;gap:12px;width:100%;font:600 var(--tv-fs-xs)/1 var(--tv-font-sans);letter-spacing:.06em;color:var(--tv-text-muted)}
[data-house-theme="travel"] .tv-admit__dots{flex:1;height:2px;background:radial-gradient(circle,currentColor 1px,transparent 1.4px) 0 50%/8px 2px repeat-x;opacity:.7}
[data-house-theme="travel"] .tv-admit--photo{color:var(--tv-text-on-photo);max-width:520px}
/* poster as a ticket */
[data-house-theme="travel"] .tv-poster--ticket{display:flex;flex-direction:column;background:var(--tv-surface-card);color:var(--tv-text-body)!important;border-radius:22px}
[data-house-theme="travel"] .tv-poster--ticket .tv-ph{aspect-ratio:4/5;border-radius:16px;margin:8px 8px 0;width:auto}
[data-house-theme="travel"] .tv-posters--2 .tv-poster--ticket .tv-ph{aspect-ratio:4/3}
[data-house-theme="travel"] .tv-poster--ticket::after{inset:auto 8px 0;top:8px;bottom:auto;height:0;aspect-ratio:auto;display:none}
[data-house-theme="travel"] .tv-poster--ticket .tv-poster__chip{left:20px;top:20px}
[data-house-theme="travel"] .tv-poster__no{position:absolute;right:20px;top:20px;z-index:2;padding:5px 9px;border-radius:6px;background:var(--tv-paper-50);color:var(--tv-ink-900);font:600 var(--tv-fs-xs)/1 var(--tv-font-sans);letter-spacing:.06em}
[data-house-theme="travel"] .tv-poster--ticket .tv-poster__txt{position:static;padding:16px 20px 14px;color:var(--tv-text-body)}
[data-house-theme="travel"] .tv-poster--ticket .tv-poster__txt b{color:var(--tv-text-strong);font-size:clamp(21px,2vw,27px)}
[data-house-theme="travel"] .tv-poster--ticket .tv-poster__txt small{color:var(--tv-text-muted)}
[data-house-theme="travel"] .tv-poster--ticket .tv-poster__txt .tv-mark{display:none}
[data-house-theme="travel"] .tv-poster__stub{position:relative;display:grid;grid-template-columns:1fr 1fr auto;align-items:center;gap:12px;margin-top:auto;padding:14px 20px 16px;border-top:2px dotted var(--tv-border-strong)}
[data-house-theme="travel"] .tv-poster__stub::before,[data-house-theme="travel"] .tv-poster__stub::after{content:"";position:absolute;top:-11px;width:20px;height:20px;border-radius:50%;background:var(--tv-ground,var(--tv-bg-canvas));box-shadow:inset 0 0 0 1px var(--tv-border-hair)}
[data-house-theme="travel"] .tv-poster__stub::before{left:-10px}[data-house-theme="travel"] .tv-poster__stub::after{right:-10px}
[data-house-theme="travel"] .tv-poster__stub small{display:block;font:600 var(--tv-fs-xs)/1.3 var(--tv-font-sans);color:var(--tv-text-muted)}
[data-house-theme="travel"] .tv-poster__stub b{display:block;margin-top:2px;font:600 var(--tv-fs-md)/1.3 var(--tv-font-sans);color:var(--tv-text-strong)}
[data-house-theme="travel"] .tv-poster__stub i{font:500 var(--tv-fs-xs)/1 var(--tv-font-sans);font-style:normal;color:var(--tv-text-muted)}
[data-house-theme="travel"] .tv-poster__stub .tv-ic{color:var(--tv-text-strong);transition:transform var(--tv-dur) var(--tv-ease)}
[data-house-theme="travel"] .tv-poster--ticket:hover .tv-poster__stub .tv-ic{transform:translateX(4px)}
[data-house-theme="travel"] .tv-rail .tv-poster--ticket{flex:0 0 clamp(270px,26vw,380px)}
/* round text seal */
[data-house-theme="travel"] .tv-rseal{position:relative;display:grid;place-items:center;aspect-ratio:1;flex:none;color:var(--tv-accent);transform:rotate(-10deg)}
[data-house-theme="travel"] .tv-rseal svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
[data-house-theme="travel"] .tv-rseal text{font:600 10.5px/1 var(--tv-font-sans);letter-spacing:.14em;fill:currentColor;text-transform:uppercase}
[data-house-theme="travel"] .tv-rseal .tv-mark{position:relative;color:inherit}
[data-house-theme="travel"] .tv-hero--screen>.tv-rseal{position:absolute;right:var(--tv-gutter);top:clamp(104px,15vh,150px);color:var(--tv-text-on-photo)}
[data-house-theme="travel"] .tv-hero__grid>.tv-rseal{color:var(--tv-text-on-photo);justify-self:end}
@media(max-width:900px){[data-house-theme="travel"] .tv-hero--screen>.tv-rseal{width:96px!important;top:84px}[data-house-theme="travel"] .tv-hero__grid>.tv-rseal{display:none}}
@media(prefers-reduced-motion:no-preference){[data-house-theme="travel"] .tv-hero--screen>.tv-rseal svg{animation:tv-spin 60s linear infinite}}
@keyframes tv-spin{to{transform:rotate(360deg)}}
/* ticker */
[data-house-theme="travel"] .tv-ticker{display:flex;overflow:hidden;border-block:2px dotted var(--tv-border-strong);background:var(--tv-bg-canvas);color:var(--tv-text-strong)}
[data-house-theme="travel"] .tv-ticker__row{display:flex;flex:none;align-items:center;gap:28px;padding:16px 14px;font:var(--tv-display-weight) var(--tv-fs-lg)/1 var(--tv-font-display);letter-spacing:-.02em;white-space:nowrap}
[data-house-theme="travel"] .tv-ticker .tv-mark{color:var(--tv-action-primary)}
@media(prefers-reduced-motion:no-preference){[data-house-theme="travel"] .tv-ticker__row{animation:tv-tick 46s linear infinite}}
@keyframes tv-tick{to{transform:translateX(-100%)}}
[data-house-theme="travel"] .tv-ticker+.tv-sec{padding-top:var(--tv-section)!important}
/* stops */
[data-house-theme="travel"] .tv-nums__stop{font:600 var(--tv-fs-xs)/1 var(--tv-font-sans);letter-spacing:.06em;color:var(--tv-text-muted)}
[data-house-theme="travel"] .tv-nums li{position:relative;padding-top:22px}
[data-house-theme="travel"] .tv-nums li::before{content:"";position:absolute;left:0;top:-7px;width:12px;height:12px;border-radius:50%;background:var(--tv-surface-deep);box-shadow:inset 0 0 0 2px var(--tv-accent)}
[data-house-theme="travel"] .tv-sec--deep .tv-route{margin-bottom:0}
/* postcards */
[data-house-theme="travel"] .tv-note--card{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:0;padding:0;border-radius:10px;overflow:hidden}
[data-house-theme="travel"] .tv-note__msg{display:grid;gap:14px;align-content:space-between;padding:22px}
[data-house-theme="travel"] .tv-note__msg p{font:500 var(--tv-fs-xl)/1.3 var(--tv-font-display);letter-spacing:-.02em;color:var(--tv-ink-900)}
[data-house-theme="travel"] .tv-note__msg .tv-meta{font:500 var(--tv-fs-xs)/1.3 var(--tv-font-sans);color:var(--tv-ink-500)}
[data-house-theme="travel"] .tv-note__addr{display:grid;gap:12px;justify-items:end;align-content:space-between;padding:18px 18px 18px 16px;border-left:2px dotted color-mix(in srgb,var(--tv-ink-900) 30%,transparent)}
[data-house-theme="travel"] .tv-note__lines{display:grid;gap:12px;width:100%}
[data-house-theme="travel"] .tv-note__lines i{display:block;min-height:15px;border-bottom:1px solid color-mix(in srgb,var(--tv-ink-900) 22%,transparent);font:500 var(--tv-fs-xs)/1.2 var(--tv-font-sans);font-style:normal;color:var(--tv-ink-500)}
[data-house-theme="travel"] .tv-note--card .tv-sample{justify-self:start}
[data-house-theme="travel"] .tv-voices__rest .tv-note--card:nth-child(odd){transform:rotate(-.6deg)}[data-house-theme="travel"] .tv-voices__rest .tv-note--card:nth-child(even){transform:rotate(.5deg)}
[data-house-theme="travel"] .tv-wall .tv-note--card{grid-template-columns:1fr}[data-house-theme="travel"] .tv-wall .tv-note__addr{border-left:0;border-top:2px dotted color-mix(in srgb,var(--tv-ink-900) 30%,transparent);grid-template-columns:1fr auto;justify-items:start}[data-house-theme="travel"] .tv-wall .tv-note__lines{display:none}
@media(max-width:520px){[data-house-theme="travel"] .tv-note--card{grid-template-columns:1fr}[data-house-theme="travel"] .tv-note__addr{border-left:0;border-top:2px dotted color-mix(in srgb,var(--tv-ink-900) 30%,transparent);justify-items:start}[data-house-theme="travel"] .tv-note__lines{display:none}}
/* airmail envelope */
[data-house-theme="travel"] .tv-envelope{padding:10px;border-radius:26px;background:repeating-linear-gradient(-45deg,var(--tv-action-primary) 0 14px,var(--tv-surface-card) 14px 28px,var(--tv-accent) 28px 42px,var(--tv-surface-card) 42px 56px);box-shadow:var(--tv-shadow-soft)}
[data-house-theme="travel"] .tv-envelope__in{position:relative;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:var(--tv-space-6);align-items:center;padding:clamp(28px,5vw,64px);padding-right:clamp(28px,12vw,180px);border-radius:18px;background:var(--tv-surface-card)}
[data-house-theme="travel"] .tv-envelope h2{font-size:clamp(30px,3.8vw,52px)}
[data-house-theme="travel"] .tv-envelope__stamp{position:absolute;right:clamp(16px,2.6vw,36px);top:clamp(16px,2.6vw,32px);display:inline-flex;align-items:flex-start}
[data-house-theme="travel"] .tv-envelope__stamp .tv-stamp{width:66px;margin:18px 0 0 -22px;background:none}
[data-house-theme="travel"] .tv-envelope__stamp .tv-stamp b{font-size:18px}
@media(max-width:700px){[data-house-theme="travel"] .tv-envelope__in{padding-right:clamp(28px,5vw,64px);padding-top:104px}}
/* featured trip ticket: header row sits tight on the facts */
[data-house-theme="travel"] .tv-feature__body .tv-admit{margin-bottom:-8px}
/* footer stamps */
[data-house-theme="travel"] .tv-footer__stamps{display:flex;gap:18px;margin-top:var(--tv-space-7)}
[data-house-theme="travel"] .tv-footer__stamps .tv-rseal{color:var(--tv-accent)}
[data-house-theme="travel"] .tv-footer__stamps .tv-rseal:nth-child(2){transform:rotate(8deg);color:var(--tv-text-muted)}
[data-house-theme="travel"] .tv-footer__mark{margin-top:var(--tv-space-5)}
/* dotted frame on tall editorial photos */
/* token-ok: #000 is the opaque stop of a mask image, as the export writes it */
[data-house-theme="travel"] .tv-feature__photo::after,[data-house-theme="travel"] .tv-people__photo::after{content:"";position:absolute;inset:-12px;border-radius:calc(var(--tv-radius-panel) + 10px);border:2px dotted var(--tv-border-strong);pointer-events:none;-webkit-mask:linear-gradient(135deg,#000 0 18%,transparent 18% 82%,#000 82%);mask:linear-gradient(135deg,#000 0 18%,transparent 18% 82%,#000 82%)}
[data-house-theme="travel"] .tv-people__photo{position:relative}
/* seal fixes: only the ring svg fills the seal, the mark keeps its own size */
[data-house-theme="travel"] .tv-rseal svg{position:static;width:auto;height:auto}
[data-house-theme="travel"] .tv-rseal>svg:first-child{position:absolute;inset:0;width:100%;height:100%}
[data-house-theme="travel"] .tv-rseal>.tv-mark{width:30%;height:30%}
[data-house-theme="travel"] .tv-hero--screen>.tv-ph .tv-sample{top:auto;bottom:10px;right:auto;left:var(--tv-gutter)}
[data-house-theme="travel"] .tv-hero__grid{padding-bottom:clamp(44px,5vw,64px)}
[data-house-theme="travel"] .tv-ticker .tv-mark{width:18px;height:18px}
/* final polish */
[data-house-theme="travel"] .tv-rail .tv-poster--ticket{flex:1 0 clamp(270px,26vw,380px);max-width:480px}
[data-house-theme="travel"] .tv-note__lines i:last-child{display:none}
[data-house-theme="travel"] .tv-note__msg{align-content:start}
/* status chips that sit on a paper tab over a photo keep their Day colours in Night */
[data-house-theme="travel"] .tv-poster__chip .tv-chip,[data-house-theme="travel"] .tv-trip__chip .tv-chip{background:var(--tv-lagoon-100);color:var(--tv-lagoon-700)}
[data-house-theme="travel"] .tv-poster__chip .tv-chip--few,[data-house-theme="travel"] .tv-trip__chip .tv-chip--few{background:var(--tv-coral-100);color:var(--tv-coral-700)}
[data-house-theme="travel"] .tv-poster__chip .tv-chip--out,[data-house-theme="travel"] .tv-trip__chip .tv-chip--out{background:transparent;color:var(--tv-coral-700)}
[data-house-theme="travel"] .tv-poster__chip .tv-chip--closed,[data-house-theme="travel"] .tv-poster__chip .tv-chip--past,[data-house-theme="travel"] .tv-trip__chip .tv-chip--closed,[data-house-theme="travel"] .tv-trip__chip .tv-chip--past{background:transparent;color:var(--tv-ink-500)}
[data-house-theme="travel"] .tv-poster__chip,[data-house-theme="travel"] .tv-trip__chip{background:var(--tv-paper-50)}
`
