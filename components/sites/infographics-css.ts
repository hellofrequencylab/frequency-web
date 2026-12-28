import { coreTokensCss } from '@/lib/theme/block-contract-tokens'
import type { WebsiteTheme } from '@/lib/sites/editor/state'
import { contractThemeOf } from '@/components/sites/role-blocks-css'
import { packTokenCss } from '@/lib/theme-packs/packs'

// THE INFOGRAPHIC SHEET (ADR-1739 rules 2, 6, 7 and 8). The design package's `.ig-*` rules for the ten kinds
// (design_handoff/frequency/design_handoff_element_library/tokens/infographics.css), ported selector for selector,
// with every literal colour and face re-pointed at a ROLE so one figure wears every site theme:
//   --ig-*  the package's infographic aliases, declared once on `.ig-fig` from the core token contract
//           (lib/theme/block-contract-tokens.ts; TH_TO_CONTRACT maps the package's --th-* names onto it);
//   --ig-s1..--ig-s5  the series palette in order, and --ig-fill. A theme's element pack (lib/theme-packs, L1) sets its
//           own; a theme with no pack keeps the defaults, mixes of its accent and status roles, never a hex.
// Layout follows the figure's container width (the editor canvas, a phone preview and the live page read alike):
// stats drop to two columns and steps run vertical on narrow screens. Motion stops under reduced motion.
// Emitted only on a page that holds an infographic block (docHasInfographics), with the theme's contract mapping.

const ROLES = `
.ig-section{container-type:inline-size;background:var(--c-canvas);color:var(--c-text);font-family:var(--f-body);padding-block:var(--sp-section,4rem)}
.ig-section .ig-inner{width:100%;max-width:72rem;margin-inline:auto;padding-inline:var(--sp-gutter,1.5rem)}
.ig-fig{
--ig-ink:var(--c-text);--ig-sub:var(--c-text-muted);--ig-hole:var(--c-canvas);--ig-node:var(--c-surface);
--ig-track:color-mix(in oklab,var(--c-text) 7%,transparent);--ig-dash:color-mix(in oklab,var(--c-text) 16%,transparent);
--ig-s1:var(--c-accent);--ig-s2:color-mix(in oklab,var(--c-info) 70%,var(--c-accent));--ig-s3:var(--c-accent-soft);--ig-s4:color-mix(in oklab,var(--c-success) 60%,var(--c-accent));--ig-s5:var(--c-text-subtle);
--ig-fill:linear-gradient(120deg,var(--ig-s3),var(--ig-s1) 55%,var(--ig-s2));
--ig-orb:radial-gradient(circle at 34% 30%,var(--c-canvas) 0,var(--ig-s3) 30%,var(--ig-s1) 100%);
--ig-tint:color-mix(in oklab,var(--ig-s1) 14%,transparent);--ig-glow:0 0 10px color-mix(in oklab,var(--ig-s1) 45%,transparent);
--ig-glass:color-mix(in oklab,var(--c-surface) 72%,transparent);--ig-strong:var(--c-accent-text);
--ig-display:var(--f-display);--ig-voice:var(--f-voice);--ig-body:var(--f-body);
position:relative;display:flex;flex-direction:column;gap:20px;margin:0;container-type:inline-size;color:var(--ig-ink)}
`

const KINDS = `
.ig-fig .ig-stat{display:flex;flex-direction:column;gap:6px;min-width:0}
.ig-fig .ig-n{font:500 clamp(30px,3.2vw,44px)/.95 var(--ig-display);letter-spacing:-.055em;color:var(--ig-ink);font-variant-numeric:tabular-nums}
.ig-fig .ig-n small{font:400 italic .62em/1 var(--ig-voice);letter-spacing:-.01em;margin-left:4px;color:var(--ig-sub)}
.ig-fig .ig-n-row{font-size:24px}.ig-fig .ig-n-pic{font-size:30px}
.ig-fig .ig-l{font:400 13px/1.35 var(--ig-body);color:var(--ig-sub);max-width:24ch}
.ig-fig .ig-meter{--v:50;height:10px;border-radius:999px;position:relative;background:repeating-linear-gradient(90deg,transparent 0 calc(10% - 1.5px),var(--ig-hole) calc(10% - 1.5px) 10%),var(--ig-track)}
.ig-fig .ig-meter::after{content:"";position:absolute;inset:0 auto 0 0;width:calc(var(--v)*1%);border-radius:inherit;background:var(--ig-fill);background-size:200% 100%;animation:ig-sheen 8s linear infinite}
.ig-fig .ig-meter::before{content:"";position:absolute;z-index:1;top:50%;left:calc(var(--v)*1%);width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:var(--ig-hole);box-shadow:0 0 0 3px var(--ig-s1)}
.ig-fig .ig-meter.thick{height:14px}.ig-fig .ig-meter.thick::before{width:22px;height:22px;margin:-11px 0 0 -11px}
@keyframes ig-sheen{to{background-position:-200% 0}}
.ig-fig .ig-bars{display:flex;align-items:flex-end;gap:3px;height:var(--h,140px);padding-top:12px;background:linear-gradient(var(--ig-dash),var(--ig-dash)) 0 100%/100% 1px no-repeat,repeating-linear-gradient(0deg,transparent 0 calc(25% - 1px),var(--ig-track) calc(25% - 1px) 25%)}
.ig-fig .ig-bars i{flex:1;max-width:26px;margin:0 auto;position:relative;height:calc(var(--v)*1%);min-height:6px;border-radius:10px 10px 3px 3px;background:linear-gradient(180deg,color-mix(in oklab,var(--ig-s1) 62%,transparent),color-mix(in oklab,var(--ig-s1) 12%,transparent))}
.ig-fig .ig-bars i.hi{background:linear-gradient(180deg,var(--ig-s3),var(--ig-s1) 45%,var(--ig-s2))}
.ig-fig .ig-bars i.hi::before{content:attr(title);position:absolute;left:50%;bottom:calc(100% + 8px);transform:translateX(-50%);padding:5px 9px;border-radius:999px;background:var(--ig-ink);color:var(--ig-hole);font:600 11px/1 var(--ig-body);white-space:nowrap}
.ig-fig .ig-axis{display:flex;gap:4px;margin-top:10px}.ig-fig .ig-axis span{flex:1;text-align:center;font:400 italic 13px/1 var(--ig-voice);color:var(--ig-sub)}
.ig-fig .ig-legend{display:flex;gap:16px;flex-wrap:wrap;font:400 italic 14px/1 var(--ig-voice);color:var(--ig-sub)}
.ig-fig .ig-legend.v-column{flex-direction:column;gap:10px}
.ig-fig .ig-legend span{display:inline-flex;align-items:center;gap:7px}.ig-fig .ig-legend span::before{content:"";width:9px;height:9px;border-radius:50%;background:var(--c,var(--ig-s1))}
.ig-fig .ig-path{display:grid;grid-template-columns:repeat(var(--n,4),minmax(0,1fr));counter-reset:ig}
.ig-fig .ig-path>div{position:relative;display:flex;flex-direction:column;gap:10px;padding-right:14px}
.ig-fig .ig-path>div::before{counter-increment:ig;content:counter(ig,decimal-leading-zero);position:relative;z-index:1;width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:600 12px/1 var(--ig-display);color:var(--ig-ink);background:var(--ig-node);border:1.5px dashed var(--ig-dash)}
.ig-fig .ig-path>div.on::before{border:none;background:var(--ig-s1);color:var(--c-on-accent)}
.ig-fig .ig-path>div::after{content:"";position:absolute;top:22px;left:46px;right:0;border-top:2px dotted var(--ig-dash)}
.ig-fig .ig-path>div.on::after{border-top:2px solid var(--ig-s1)}
.ig-fig .ig-path>div:last-child::after{display:none}
.ig-fig .ig-path h4{margin:0;font:600 16px/1.15 var(--ig-display);letter-spacing:-.03em;color:var(--ig-ink)}
.ig-fig .ig-path p{margin:0;font:400 13px/1.45 var(--ig-body);color:var(--ig-sub)}
.ig-fig .ig-card{position:relative;display:flex;flex-direction:column;gap:10px;padding:22px 22px 16px;border-radius:var(--r-card,20px);background:var(--ig-glass);box-shadow:inset 0 0 0 1px var(--ig-track);overflow:hidden}
.ig-fig .ig-card::after{content:"";position:absolute;right:-30px;top:-30px;width:90px;height:90px;border-radius:50%;background:var(--ig-orb);opacity:.18;filter:blur(8px)}
.ig-fig .ig-card>*{position:relative}
.ig-fig-h{display:flex;flex-direction:column;gap:8px}.ig-fig-h h3{margin:0;font:500 24px/1.1 var(--ig-display);letter-spacing:-.04em;color:var(--ig-ink)}
.ig-fig-f{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;padding-top:12px;border-top:1px solid var(--ig-track)}
.ig-fig .ig-src{font:400 italic 13px/1.3 var(--ig-voice);color:var(--ig-sub)}
.ig-fig-note{margin:0;font:400 14px/1.5 var(--ig-body);color:var(--ig-sub)}
.ig-fig .ig-need{display:inline-flex;align-items:center;height:26px;padding:0 10px;border-radius:999px;border:1px dashed var(--ig-s2);color:var(--ig-strong);font:500 11.5px/1 var(--ig-body);font-style:normal;letter-spacing:0;white-space:nowrap}
.ig-fig .ig-n .ig-need{vertical-align:middle}
.ig-fig .ig-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.ig-fig .ig-data summary{cursor:pointer;font:500 12.5px/1 var(--ig-body);color:var(--ig-sub)}
.ig-fig .ig-data summary:focus-visible{outline:2px solid var(--c-focus,var(--ig-s1));outline-offset:3px}
.ig-fig .ig-data table{margin-top:10px;border-collapse:collapse;font:400 13px/1.4 var(--ig-body);color:var(--ig-ink)}.ig-fig .ig-data td{padding:6px 16px 6px 0;border-bottom:1px solid var(--ig-track)}
.ig-fig .ig-k-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:28px}.ig-fig .ig-k-stats.v-grid-2,.ig-fig .ig-k-stats.v-cards{grid-template-columns:repeat(2,minmax(0,1fr))}
.ig-fig .ig-k-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:22px}.ig-fig .ig-k-list>div{display:flex;gap:14px;align-items:flex-start}.ig-fig .ig-k-list .ic{flex:none;width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center;background:var(--ig-tint);color:var(--ig-strong)}.ig-fig .ig-k-list .ic svg{width:20px;height:20px}.ig-fig .ig-k-list b{display:block;font:500 15px/1.25 var(--ig-body);color:var(--ig-ink)}.ig-fig .ig-k-list em{display:block;margin-top:4px;font:400 13px/1.45 var(--ig-body);font-style:normal;color:var(--ig-sub)}
.ig-fig .ig-k-time{display:flex;flex-direction:column}.ig-fig .ig-k-time>div{display:grid;grid-template-columns:76px 18px minmax(0,1fr);gap:14px;align-items:start;padding:12px 0;position:relative}.ig-fig .ig-k-time>div::before{content:"";position:absolute;left:98px;top:0;bottom:0;border-left:1px solid var(--ig-track)}.ig-fig .ig-k-time>div:first-child::before{top:22px}.ig-fig .ig-k-time>div:last-child::before{bottom:calc(100% - 22px)}.ig-fig .ig-k-time time{font:500 13px/1.5 var(--ig-display);letter-spacing:-.02em;color:var(--ig-ink);text-align:right}.ig-fig .ig-k-time .dt{position:relative;z-index:1;width:10px;height:10px;margin:5px 0 0 4px;border-radius:50%;background:var(--ig-s1);box-shadow:0 0 0 3px var(--ig-hole)}.ig-fig .ig-k-time b{display:block;font:500 15px/1.3 var(--ig-body);color:var(--ig-ink)}.ig-fig .ig-k-time em{display:block;font:400 13px/1.45 var(--ig-body);font-style:normal;color:var(--ig-sub)}
.ig-fig .ig-k-cmp{width:100%;border-collapse:collapse;font:400 14px/1.4 var(--ig-body)}.ig-fig .ig-k-cmp th,.ig-fig .ig-k-cmp td{padding:12px 14px;text-align:center;border-bottom:1px solid var(--ig-track);color:var(--ig-ink)}.ig-fig .ig-k-cmp thead th{font:500 14px/1.2 var(--ig-display);letter-spacing:-.02em}.ig-fig .ig-k-cmp tbody th{text-align:left;font-weight:400;color:var(--ig-sub)}.ig-fig .ig-k-cmp .hi{background:color-mix(in oklab,var(--ig-s1) 10%,transparent)}.ig-fig .ig-k-cmp thead .hi{border-radius:12px 12px 0 0}.ig-fig .ig-k-cmp .ck{display:inline-block;width:12px;height:12px;border-radius:50%;background:var(--ig-s1)}.ig-fig .ig-k-cmp .no{display:inline-block;width:12px;height:1.5px;background:var(--ig-dash);vertical-align:middle}
.ig-fig .ig-k-bar .ig-bars i.need{background:none;border:1px dashed var(--ig-s2)}
.ig-fig .ig-k-donut{display:flex;align-items:center;gap:32px;flex-wrap:wrap}.ig-fig .ig-k-donut .ring{position:relative;width:150px;height:150px;border-radius:50%;flex:none;display:flex;align-items:center;justify-content:center}.ig-fig .ig-k-donut .ring::before{content:"";position:absolute;inset:14px;border-radius:50%;background:var(--ig-hole)}.ig-fig .ig-k-donut .ring span{position:relative;text-align:center}.ig-fig .ig-k-donut .ring b{display:block;font:500 32px/1 var(--ig-display);letter-spacing:-.05em;color:var(--ig-ink)}.ig-fig .ig-k-donut .ring em{display:block;margin-top:4px;font:400 italic 13px/1 var(--ig-voice);color:var(--ig-sub)}
.ig-fig .ig-k-meter{display:flex;flex-direction:column;gap:22px}.ig-fig .ig-k-meter .row{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:10px}
.ig-fig .ig-k-pic{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:28px}.ig-fig .ig-k-pic>div{display:flex;flex-direction:column;gap:8px}.ig-fig .ig-k-pic .row2{display:flex;gap:4px;flex-wrap:wrap;margin-bottom:6px}.ig-fig .ig-k-pic .row2 span{color:var(--ig-dash)}.ig-fig .ig-k-pic .row2 span.on{color:var(--ig-s2)}.ig-fig .ig-k-pic svg{width:22px;height:22px}
.ig-fig .ig-k-quote{margin:0;padding:6px 0}.ig-fig .ig-k-quote p{margin:0;font:400 italic clamp(22px,2.4vw,30px)/1.3 var(--ig-voice);color:var(--ig-ink)}.ig-fig .ig-k-quote p::before{content:"\\201C";color:var(--ig-s1);margin-right:2px}.ig-fig .ig-k-quote cite{display:block;margin-top:12px;font:500 13px/1 var(--ig-body);font-style:normal;color:var(--ig-sub)}
.ig-fig svg.fq-icon{fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
@container (max-width:720px){.ig-fig .ig-k-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container (max-width:560px){.ig-fig .ig-path{grid-template-columns:1fr;gap:18px}.ig-fig .ig-path>div{display:grid;grid-template-columns:46px minmax(0,1fr);column-gap:14px;row-gap:4px;align-content:start;padding-right:0}.ig-fig .ig-path>div::after{display:none}.ig-fig .ig-path>div::before{grid-row:1 / span 2}.ig-fig .ig-k-time>div{grid-template-columns:64px 18px minmax(0,1fr)}.ig-fig .ig-k-time>div::before{left:86px}}
@media (prefers-reduced-motion:reduce){.ig-fig .ig-meter::after{animation:none}}
`

/** The sheet for a page that holds infographic blocks: the active theme's contract mapping, then the figures. */
export function infographicsCss(theme: WebsiteTheme): string {
  const id = contractThemeOf(theme)
  return `${coreTokensCss(id)}\n${ROLES}${packTokenCss(id)}\n${KINDS}`
}

/** Does a page document hold an infographic block anywhere (nested slots included)? */
export function docHasInfographics(doc: unknown): boolean {
  return /"type":"Infographic[A-Z]/.test(JSON.stringify(doc ?? null))
}
