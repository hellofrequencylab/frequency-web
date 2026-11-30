// THE TEMPLATES SCREEN'S SHEET (BLD-214F). Two scopes, never mixed:
//   .nwt-grid / .nwt-cap   the Frequency chrome around the specimens: the four column layout and the captions;
//   .nwt .nwt-th (with data-house-theme="new-world")   the specimens alone, which wear New World's own tokens (lib/theme/new-world.ts,
//   NEW_WORLD_TOKENS_CSS and NEW_WORLD_DAY_CSS, injected beside this sheet). Every value is a token: no colour literal, the
//   theme's radii and spacing scale, and the faces the Frequency design already loads (the same three New World names).
// Hovering a row tints every row with the same key on all four surfaces (a reference aid from the handoff, not a product
// behaviour); the per-key rules are written by the page, and reduced motion drops the fade.

const S = '.nwt .nwt-th'

export const NEW_WORLD_TEMPLATES_CSS = `
.nwt-grid{container-type:inline-size;display:grid;gap:20px;align-items:start;grid-template-columns:minmax(0,1fr)}
.nwt-cols{display:grid;gap:20px;align-items:start;grid-template-columns:minmax(0,1fr)}
@container (min-width:720px){.nwt-cols{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container (min-width:1180px){.nwt-cols{grid-template-columns:300px 320px minmax(0,1fr) 300px}}
.nwt figure{margin:0;display:flex;flex-direction:column;gap:10px;min-width:0}
${S}{--nw-font-display:var(--fq-font-display);--nw-font-body:var(--fq-font-sans);--nw-font-accent:var(--fq-font-serif);--nw-font-mono:var(--nw-font-display);font-family:var(--nw-font-body);color:var(--nw-text-primary);background:var(--nw-bg-canvas)}
${S}.nwt-frame{border:1px solid var(--nw-border-default);overflow:hidden}
${S}.nwt-spot{border-radius:var(--nw-radius-xl);padding:var(--nw-space-6) var(--nw-space-4) var(--nw-space-5);display:flex;flex-direction:column;gap:var(--nw-space-3)}
${S} .nwt-avatar{display:block;align-self:center;width:56px;height:56px;border-radius:var(--nw-radius-pill);background:var(--nw-accent)}
${S} .nwt-dot{display:block;flex:none;width:18px;height:18px;border-radius:var(--nw-radius-pill);background:var(--nw-accent)}
${S} .nwt-name{text-align:center;font:var(--nw-fw-display) 17px/1.2 var(--nw-font-display);letter-spacing:var(--nw-ls-display)}
${S} .nwt-card{padding:var(--nw-space-4) var(--nw-space-4) var(--nw-space-1);border-radius:var(--nw-radius-lg);background:var(--nw-surface-raised);border:1px solid var(--nw-border-default)}
${S} .nwt-door{display:flex;align-items:center;gap:var(--nw-space-2);padding-bottom:var(--nw-space-3);font:var(--nw-fw-bold) 15px/1.2 var(--nw-font-body)}
${S} .nwt-door svg,${S} .nwt-eyebrow svg{flex:none;color:var(--nw-text-accent)}
${S} .nwt-row,.nwt .nwt-row{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-top:1px solid var(--nw-border-default);font:var(--nw-fw-medium) 13.5px/1.35 var(--nw-font-body);transition:background-color var(--nw-dur-fast),box-shadow var(--nw-dur-fast)}
${S} .nwt-row > :last-child{flex:none;color:var(--nw-text-secondary);text-align:right}
${S} .nwt-empty{padding:9px 0 var(--nw-space-3);border-top:1px dashed var(--nw-border-default);font:400 13px/1.4 var(--nw-font-body);color:var(--nw-text-secondary)}
${S} .nwt-btn{display:block;text-align:center;border-radius:var(--nw-radius-pill);background:var(--nw-accent);color:var(--nw-text-on-accent);font:var(--nw-fw-bold) 15px/48px var(--nw-font-body);height:48px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 var(--nw-space-4)}
${S} .nwt-btn--sm{height:32px;line-height:32px;font-size:12.5px;padding:0 var(--nw-space-3);flex:none}
${S} .nwt-btn--md{height:44px;line-height:44px;font-size:14px}
${S}.nwt-site{border-radius:var(--nw-radius-md)}
${S} .nwt-bar{display:flex;align-items:center;gap:var(--nw-space-4);padding:var(--nw-space-3) var(--nw-space-5);border-bottom:1px solid var(--nw-border-default);font:var(--nw-fw-bold) 13px/1 var(--nw-font-body);color:var(--nw-text-secondary);white-space:nowrap}
${S} .nwt-logo{display:flex;align-items:center;gap:var(--nw-space-2);margin-right:auto;min-width:0;font:var(--nw-fw-display) 13px/1 var(--nw-font-display);letter-spacing:var(--nw-ls-display);color:var(--nw-text-primary)}
${S} .nwt-hero{padding:var(--nw-space-6) var(--nw-space-5);background:var(--nw-spread-tl),var(--nw-spread-br),var(--nw-bg-canvas)}
${S} .nwt-h{font:var(--nw-fw-display) 26px/var(--nw-lh-display) var(--nw-font-display);letter-spacing:var(--nw-ls-display);max-width:16ch}
${S} .nwt-h em{font-family:var(--nw-font-accent);font-style:italic;font-weight:var(--nw-fw-regular);letter-spacing:0;font-size:1.12em;color:var(--nw-text-accent)}
${S} .nwt-sec{padding:var(--nw-space-5) var(--nw-space-5) var(--nw-space-3);border-top:1px solid var(--nw-border-default)}
${S} .nwt-sec .nwt-row{padding:10px 0;font-size:14.5px}
${S} .nwt-eyebrow{display:flex;align-items:center;gap:var(--nw-space-2);padding-bottom:var(--nw-space-3);font:var(--nw-fw-medium) 10px/1 var(--nw-font-mono);letter-spacing:var(--nw-ls-mono);text-transform:uppercase;color:var(--nw-text-accent)}
${S} .nwt-foot{padding:var(--nw-space-4) var(--nw-space-5);border-top:1px solid var(--nw-border-default);font:400 12.5px/1.4 var(--nw-font-body);color:var(--nw-text-muted)}
${S}.nwt-mail{border-radius:var(--nw-radius-md);padding:var(--nw-space-3)}
${S}.nwt-mail table{width:100%;border-collapse:separate;border-spacing:0}
${S}.nwt-mail > table{background:var(--nw-surface-raised);border:1px solid var(--nw-border-default);border-radius:var(--nw-radius-lg)}
${S} .nwt-kick{padding:var(--nw-space-4) var(--nw-space-4) 0;font:var(--nw-fw-medium) 9.5px/1 var(--nw-font-mono);letter-spacing:var(--nw-ls-mono);text-transform:uppercase;color:var(--nw-text-accent)}
${S} .nwt-subj{padding:10px var(--nw-space-4) 6px;font:var(--nw-fw-display) 18px/1.15 var(--nw-font-display);letter-spacing:var(--nw-ls-display)}
${S} .nwt-mail-sec{padding:var(--nw-space-3) var(--nw-space-4) 0}
${S} .nwt-label{padding-bottom:var(--nw-space-2);font:var(--nw-fw-bold) 14px/1.2 var(--nw-font-body)}
${S} .nwt-label small{display:block;margin-top:2px;font:400 12px/1.3 var(--nw-font-body);color:var(--nw-text-muted)}
${S} .nwt-mail-cta{padding:var(--nw-space-4)}
${S} .nwt-note{padding:var(--nw-space-3) var(--nw-space-1) 2px;font:400 12px/1.4 var(--nw-font-body);color:var(--nw-text-muted)}
.nwt .nwt-space .nwt-row{border-top-color:var(--color-border)}
.nwt .nwt-space .nwt-row > :last-child{flex:none;text-align:right}
.nwt .nwt-space .nwt-accent{background:var(--nw-accent);color:var(--nw-text-on-accent)}
.nwt .nwt-space .nwt-disp{font-family:var(--fq-font-display);font-weight:var(--nw-fw-display);letter-spacing:var(--nw-ls-display)}
.nwt .nwt-space .nwt-tab-on{box-shadow:inset 0 -2px 0 var(--nw-accent)}
@media (prefers-reduced-motion:reduce){.nwt .nwt-row{transition:none}}
`

/** The hover rule for one row key: every row carrying it, on every surface, takes the accent tint while any one is hovered. */
export function newWorldTemplatesHoverCss(keys: readonly string[]): string {
  const tint = 'color-mix(in oklab,var(--nw-accent) 24%,transparent)'
  return keys.map((k) => `.nwt:has([data-k="${k}"]:hover) [data-k="${k}"]{background-color:${tint};box-shadow:-8px 0 0 ${tint},8px 0 0 ${tint}}`).join('\n')
}
