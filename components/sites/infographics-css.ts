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
const SMART = `
.ig-fig .ig-streak{position:relative;width:100%;max-width:var(--s,340px);margin-inline:auto}
.ig-fig .ig-streak::before{content:"";position:absolute;left:18%;right:18%;bottom:4%;height:55%;border-radius:50% 50% 0 0;background:radial-gradient(60% 80% at 50% 100%,color-mix(in oklab,var(--ig-s1) 32%,transparent),transparent 70%);pointer-events:none}
.ig-fig .ig-streak svg{display:block;width:100%;height:auto;overflow:visible}
.ig-fig .ig-streak .base{fill:none;stroke:var(--ig-track);stroke-width:14;stroke-linecap:round}
.ig-fig .ig-streak .halo{fill:none;stroke:var(--ig-dash);stroke-width:1;stroke-dasharray:1 7;opacity:.7}
.ig-fig .ig-streak .lit{fill:none;stroke:var(--ig-s1);stroke-width:14;stroke-linecap:round;filter:drop-shadow(0 6px 14px color-mix(in oklab,var(--ig-s1) 35%,transparent))}
.ig-fig .ig-streak .nd{fill:var(--ig-s1);stroke:var(--ig-hole);stroke-width:3.5}
.ig-fig .ig-streak .nt{fill:var(--ig-s1);stroke:var(--ig-hole);stroke-width:3}
.ig-fig .ig-streak .hl{fill:none;stroke:var(--ig-s2);stroke-width:1;opacity:.6;transform-box:fill-box;transform-origin:center;animation:ig-breath 6s ease-in-out infinite}
.ig-fig .ig-streak .nx{fill:var(--ig-node);stroke:var(--ig-dash);stroke-width:1.5;stroke-dasharray:3 3}
.ig-fig .ig-streak .dl{font:400 italic 13px var(--ig-voice);fill:var(--ig-sub);text-anchor:middle}.ig-fig .ig-streak .dl.on{font:600 11px var(--ig-body);fill:var(--ig-ink)}
.ig-fig .ig-streak .ct{position:absolute;left:0;right:0;bottom:6%;display:flex;flex-direction:column;align-items:center;gap:2px;text-align:center}
.ig-fig .ig-streak .ct b{font:600 clamp(48px,5.6vw,68px)/.9 var(--ig-display);letter-spacing:-.06em;color:var(--ig-ink)}
.ig-fig .ig-streak .ct em{font:400 italic 18px/1 var(--ig-voice);color:var(--ig-sub)}
@keyframes ig-breath{50%{transform:scale(1.12);opacity:.25}}
.ig-fig .ig-chain{display:flex;flex-direction:column;gap:10px}
.ig-fig .ig-chain .tr{position:relative;display:flex;align-items:center;justify-content:space-between;height:var(--ch,64px);padding:0 4px}
.ig-fig .ig-chain .tr::before{content:"";position:absolute;left:0;right:0;top:50%;height:2px;margin-top:-1px;border-radius:2px;background:var(--ig-track)}
.ig-fig .ig-chain .tr span{position:relative;flex:1;display:flex;justify-content:center;align-items:center;height:100%}
.ig-fig .ig-chain .tr i{display:block;width:6px;height:6px;border-radius:999px;background:var(--ig-dash);font-style:normal}
.ig-fig .ig-chain .done i{width:12px;height:calc(var(--h)*100%);background:linear-gradient(180deg,var(--ig-s3),var(--ig-s1) 50%,var(--ig-s2))}
.ig-fig .ig-chain .today i{position:relative;width:26px;height:26px;border-radius:50%;background:var(--ig-orb);box-shadow:var(--ig-glow)}
.ig-fig .ig-chain .today i::before{content:"";position:absolute;inset:-6px;border-radius:50%;border:1px solid var(--ig-s1);animation:ig-breath 6s ease-in-out infinite}
.ig-fig .ig-chain .dy{display:flex;justify-content:space-between;padding:0 4px}.ig-fig .ig-chain .dy em{flex:1;text-align:center;font:400 italic 13px/1 var(--ig-voice);color:var(--ig-sub)}
.ig-fig .ig-chain .dy em.today{font:600 11px/1 var(--ig-body);color:var(--ig-ink)}
.ig-fig .ig-bars.ig-layered i{display:flex;flex-direction:column;justify-content:flex-end;overflow:hidden;background:repeating-linear-gradient(45deg,var(--ig-track) 0 3px,transparent 3px 6px);box-shadow:inset 0 0 0 1px var(--ig-dash)}
.ig-fig .ig-bars.ig-layered i b{display:block;height:var(--g);background:linear-gradient(180deg,var(--ig-s3),var(--ig-s1))}
.ig-fig .ig-podium{display:flex;align-items:flex-end;justify-content:center;gap:28px;position:relative;padding-bottom:30px}
.ig-fig .ig-podium::after{content:"";position:absolute;left:0;right:0;bottom:30px;border-top:1.5px dashed var(--ig-dash)}
.ig-fig .ig-podium>div{position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;gap:8px;max-width:14ch;text-align:center}
.ig-fig .ig-podium .f{position:relative;width:var(--d,56px);height:var(--d,56px);border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--ig-tint);color:var(--ig-strong);font:600 20px/1 var(--ig-display);box-shadow:0 0 0 3px var(--ig-hole),0 0 0 4px var(--ig-dash)}
.ig-fig .ig-podium>div:nth-child(2) .f{width:72px;height:72px;box-shadow:0 0 0 3px var(--ig-hole),0 0 0 4.5px var(--ig-s1)}
.ig-fig .ig-podium .r{position:absolute;top:-6px;right:-6px;width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--ig-hole);box-shadow:0 0 0 2px var(--ig-hole),inset 0 0 0 1px var(--ig-dash);font:400 italic 14px/1 var(--ig-voice);color:var(--ig-ink)}
.ig-fig .ig-podium b{font:600 14px/1.15 var(--ig-display);letter-spacing:-.02em;color:var(--ig-ink)}
.ig-fig .ig-podium small{position:absolute;bottom:-26px;font:500 12px/1 var(--ig-body);color:var(--ig-sub);white-space:nowrap}
.ig-fig .ig-orbit{--s:320px;position:relative;width:min(var(--s),100%);aspect-ratio:1;margin-inline:auto}
.ig-fig .ig-orbit .o{position:absolute;inset:var(--i,0%);border-radius:50%;border:1px dashed var(--ig-dash);animation:ig-spin var(--t,60s) linear infinite}
.ig-fig .ig-orbit .o:nth-child(even){animation-direction:reverse}
.ig-fig .ig-orbit .o>i{position:absolute;inset:0;transform:rotate(var(--a,0deg));pointer-events:none}
.ig-fig .ig-orbit .o>i::before{content:"";position:absolute;left:50%;top:0;width:var(--d,14px);height:var(--d,14px);margin:calc(var(--d,14px)/-2);border-radius:50%;background:var(--ig-orb)}
.ig-fig .ig-orbit .core{position:absolute;inset:var(--ci,30%);border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;background:var(--ig-orb);box-shadow:0 0 70px color-mix(in oklab,var(--ig-s1) 45%,transparent)}
.ig-fig .ig-orbit .core b{font:600 clamp(32px,9cqi,48px)/.9 var(--ig-display);letter-spacing:-.06em;color:var(--c-on-accent)}
.ig-fig .ig-orbit .core em{font:400 italic 14px/1.15 var(--ig-voice);color:var(--c-on-accent);max-width:12ch;margin-top:4px}
@keyframes ig-spin{to{transform:rotate(360deg)}}
.ig-fig .ig-weave{position:relative;width:min(var(--w,420px),100%);aspect-ratio:3/2;margin-inline:auto}
.ig-fig .ig-weave>.c{position:absolute;left:var(--x);top:var(--y);width:var(--r);aspect-ratio:1;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(circle at 50% 50%,color-mix(in oklab,var(--c) 22%,transparent),color-mix(in oklab,var(--c) 8%,transparent) 70%);box-shadow:inset 0 0 0 1.5px color-mix(in oklab,var(--c) 70%,transparent);display:flex;align-items:flex-start;justify-content:center;padding-top:12%}
.ig-fig .ig-weave>.c span{font:600 12px/1.1 var(--ig-display);letter-spacing:-.02em;color:var(--ig-ink);text-align:center;max-width:9ch}
@media (prefers-reduced-motion:reduce){.ig-fig .ig-streak .hl,.ig-fig .ig-chain .today i::before,.ig-fig .ig-orbit .o{animation:none}}
`

export function infographicsCss(theme: WebsiteTheme): string {
  const id = contractThemeOf(theme)
  return `${coreTokensCss(id)}\n${ROLES}${packTokenCss(id)}\n${KINDS}${SMART}`
}

/** Does a page document hold an infographic block anywhere (nested slots included)? */
export function docHasInfographics(doc: unknown): boolean {
  return /"type":"(?:Infographic|Smart)[A-Z]/.test(JSON.stringify(doc ?? null))
}
