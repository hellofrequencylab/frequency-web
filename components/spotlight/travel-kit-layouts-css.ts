// THE TRAVEL SPOTLIGHT SHEET (LIVE-3233): the design export's ui_kits/spotlight/spotlight.css, ported by script and never retyped
// (every token --x renamed --tv-x, the type sizes --tv-fs-*, every selector scoped under the theme root). It dresses the six
// link-in-bio layouts (components/spotlight/travel-kit-layouts.tsx) and holds the share-card rules of share-cards.html. Tokens only.

export const TRAVEL_SPOTLIGHT_CSS = `/* Travel Spotlight: six link-in-bio layouts. Tokens only. */
[data-house-theme="travel"] .sp{background:var(--tv-bg-canvas);color:var(--tv-text-body);font:400 var(--tv-fs-md)/1.5 var(--tv-font-sans);padding:28px 20px 36px;display:grid;gap:22px;align-content:start;min-height:100%}
[data-house-theme="travel"] .sp-id{display:grid;justify-items:center;text-align:center;gap:10px}
[data-house-theme="travel"] .sp-id h1{font-size:var(--tv-display-sm)}[data-house-theme="travel"] .sp-id p{font-size:var(--tv-fs-sm);max-width:30ch}
[data-house-theme="travel"] .sp-id--left{justify-items:start;text-align:left}
[data-house-theme="travel"] .sp-doors{display:grid}
[data-house-theme="travel"] .sp-door{display:grid;grid-template-columns:auto 1fr auto;gap:14px;align-items:center;min-height:68px;padding:12px 2px;border-top:1px solid var(--tv-border-hair);text-decoration:none;color:var(--tv-text-body)!important}
[data-house-theme="travel"] .sp-door:last-child{border-bottom:1px solid var(--tv-border-hair)}
[data-house-theme="travel"] .sp-door b{display:block;font:var(--tv-display-weight) var(--tv-fs-xl)/1.2 var(--tv-font-display);color:var(--tv-text-strong)}
[data-house-theme="travel"] .sp-door small{font-size:var(--tv-fs-xs);color:var(--tv-text-muted)}
[data-house-theme="travel"] .sp-door>.tv-ic:first-child{color:var(--tv-accent);width:24px;height:24px}
[data-house-theme="travel"] .sp-door--first{border:0!important;background:var(--tv-action-primary);border-radius:var(--tv-radius-control);padding:12px 16px;margin-bottom:10px}
[data-house-theme="travel"] .sp-door--first b,[data-house-theme="travel"] .sp-door--first small,[data-house-theme="travel"] .sp-door--first .tv-ic{color:var(--tv-action-primary-text)!important}
[data-house-theme="travel"] .sp-wall{display:grid;grid-template-columns:1fr 1fr;gap:16px 12px}
[data-house-theme="travel"] .sp-wall a{text-decoration:none}[data-house-theme="travel"] .sp-wall a:nth-child(odd){transform:rotate(-1.2deg)}[data-house-theme="travel"] .sp-wall a:nth-child(even){transform:rotate(1deg)}
[data-house-theme="travel"] .sp-wall figcaption{font:var(--tv-display-weight) var(--tv-fs-md)/1.2 var(--tv-font-display);color:var(--tv-ink-900)}
[data-house-theme="travel"] .sp-wall .tv-sample{display:none}
[data-house-theme="travel"] .sp-wall a:first-child{grid-column:1/-1;transform:none}
[data-house-theme="travel"] .sp-story{margin:-28px -20px 0}[data-house-theme="travel"] .sp-story .tv-ph{border-radius:0;aspect-ratio:4/5}
[data-house-theme="travel"] .sp-story__note{margin:-56px 20px 0;position:relative;background:var(--tv-bg-canvas);padding:18px 18px 0 0;border-top-right-radius:var(--tv-radius-card);width:82%}
[data-house-theme="travel"] .sp-story__note h1{font-size:var(--tv-display-sm)}
[data-house-theme="travel"] .sp-cal{display:grid;gap:12px}
[data-house-theme="travel"] .sp-cal a{display:grid;grid-template-columns:auto 1fr;gap:14px;align-items:center;padding:14px;text-decoration:none;color:inherit}
[data-house-theme="travel"] .sp-cal .tv-stamp{width:64px}[data-house-theme="travel"] .sp-cal .tv-stamp b{font-size:20px}
[data-house-theme="travel"] .sp-cal h3{font-size:var(--tv-fs-xl);margin-bottom:6px}
[data-house-theme="travel"] .sp-shop{display:grid;grid-template-columns:1fr 1fr;gap:12px}
[data-house-theme="travel"] .sp-shop h3{font-size:var(--tv-fs-md)}
[data-house-theme="travel"] .sp-foot{display:flex;justify-content:center;gap:8px;font-size:var(--tv-fs-xs);color:var(--tv-text-muted);padding-top:6px}
[data-house-theme="travel"] .sp-links{display:flex;flex-wrap:wrap;justify-content:center;gap:4px 16px}
[data-house-theme="travel"] .sp-links a{display:inline-flex;align-items:center;min-height:44px;font-weight:600;font-size:var(--tv-fs-sm)}
/* share cards */
[data-house-theme="travel"] .share{position:relative;overflow:hidden;background:var(--tv-bg-canvas);color:var(--tv-text-body);font-family:var(--tv-font-sans);display:grid}
[data-house-theme="travel"] .share--wide{width:1200px;height:630px;grid-template-columns:1.25fr 1fr}
[data-house-theme="travel"] .share--tall{width:1080px;height:1920px;grid-template-rows:1.15fr 1fr}
[data-house-theme="travel"] .share .tv-ph{border-radius:0;aspect-ratio:auto;height:100%}
[data-house-theme="travel"] .share__body{display:grid;align-content:center;gap:22px;padding:56px}
[data-house-theme="travel"] .share--tall .share__body{padding:88px;gap:40px}
[data-house-theme="travel"] .share h2{font-size:58px}[data-house-theme="travel"] .share--tall h2{font-size:104px}
[data-house-theme="travel"] .share p{font-size:26px;line-height:1.35}[data-house-theme="travel"] .share--tall p{font-size:44px}
[data-house-theme="travel"] .share .tv-stamp{width:150px;position:absolute}[data-house-theme="travel"] .share .tv-stamp b{font-size:48px}[data-house-theme="travel"] .share .tv-stamp span{font-size:20px}
[data-house-theme="travel"] .share--wide .tv-stamp{left:calc(55.5% - 75px);top:40px;background:var(--tv-bg-canvas)}
[data-house-theme="travel"] .share--tall .tv-stamp{width:260px;right:80px;top:calc(53.5% - 130px);background:var(--tv-bg-canvas)}[data-house-theme="travel"] .share--tall .tv-stamp b{font-size:84px}[data-house-theme="travel"] .share--tall .tv-stamp span{font-size:34px}
[data-house-theme="travel"] .share__by{display:flex;align-items:center;gap:12px;font:var(--tv-display-weight) 26px/1 var(--tv-font-display);color:var(--tv-text-strong)}[data-house-theme="travel"] .share--tall .share__by{font-size:44px}
[data-house-theme="travel"] .share .tv-chip{font-size:20px;min-height:40px;padding:0 18px;justify-self:start}[data-house-theme="travel"] .share--tall .tv-chip{font-size:34px;min-height:68px;padding:0 30px}

/* warm modern layer */
[data-house-theme="travel"] .sp{gap:16px;padding:22px 16px 26px}
[data-house-theme="travel"] .sp-doors{gap:8px}
[data-house-theme="travel"] .sp-door{border:0!important;background:var(--tv-surface-card);border-radius:20px;padding:12px 16px;box-shadow:var(--tv-shadow-soft)}
[data-house-theme="travel"] .sp-door--first{background:var(--tv-action-primary);margin-bottom:0;border-radius:20px}
[data-house-theme="travel"] .sp-wall a:nth-child(odd),[data-house-theme="travel"] .sp-wall a:nth-child(even){transform:none}
[data-house-theme="travel"] .sp-story{margin:-22px -16px 0}[data-house-theme="travel"] .sp-story .tv-ph{border-radius:0 0 var(--tv-radius-panel) var(--tv-radius-panel)}
[data-house-theme="travel"] .sp-story__note{margin:16px 16px 0;padding:0;width:auto;background:none}
[data-house-theme="travel"] .sp-cal .tv-stamp{width:60px}
[data-house-theme="travel"] .share .tv-ph{margin:20px;height:calc(100% - 40px);border-radius:var(--tv-radius-panel)}
[data-house-theme="travel"] .share .tv-stamp{position:static;width:auto;padding:14px 26px;justify-self:start;background:var(--tv-action-soft)}
[data-house-theme="travel"] .share--wide{grid-template-rows:minmax(0,1fr)}[data-house-theme="travel"] .share--tall{grid-template-columns:minmax(0,1fr)}
[data-house-theme="travel"] .share .tv-ph{min-height:0}
[data-house-theme="travel"] .share .tv-stamp{display:inline-grid;grid-auto-flow:column;align-items:baseline;gap:12px;border-radius:24px}
[data-house-theme="travel"] .share--tall .tv-stamp{width:auto;padding:26px 44px;gap:20px;border-radius:40px}
/* depth and life */
[data-house-theme="travel"] .sp{position:relative;isolation:isolate}
[data-house-theme="travel"] .sp::after{content:"";position:absolute;inset:0;pointer-events:none;background:url(/sites/travel/textures/grain.webp);opacity:calc(var(--tv-grain-opacity)*.5);z-index:5}
[data-house-theme="travel"] .sp-door>.tv-ic:first-child{width:44px;height:44px;padding:11px;border-radius:14px;background:var(--tv-accent-soft);box-sizing:border-box}
[data-house-theme="travel"] .sp-door--first>.tv-ic:first-child{background:color-mix(in srgb,var(--tv-paper-0) 20%,transparent)}
[data-house-theme="travel"] .share{isolation:isolate}
/* share cards: the round ink stamp, sized to fit beside the title */
[data-house-theme="travel"] .share .share__body .tv-stamp{position:static;display:grid;grid-auto-flow:row;align-items:center;justify-self:start;width:120px;aspect-ratio:1;padding:0;gap:0;border-radius:50%;background:none}
[data-house-theme="travel"] .share .share__body .tv-stamp b{font-size:38px}[data-house-theme="travel"] .share .share__body .tv-stamp span{font-size:16px}
[data-house-theme="travel"] .share--tall .share__body .tv-stamp{width:230px;padding:0;gap:0;border-radius:50%}
[data-house-theme="travel"] .share--tall .share__body .tv-stamp b{font-size:74px}[data-house-theme="travel"] .share--tall .share__body .tv-stamp span{font-size:30px}
[data-house-theme="travel"] .share--wide .share__body{gap:16px;padding:44px 52px}
[data-house-theme="travel"] .share--wide h2{font-size:52px}
`
