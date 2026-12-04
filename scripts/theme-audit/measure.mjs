// The rendered checks of `pnpm audit:themes` (LIVE-3098). measureRows runs INSIDE the page (Playwright page.evaluate): for
// every audit row ([data-block]) it reads what the browser actually drew, not which selectors exist. A finding is one of:
//   throws          the block threw while rendering on this theme (from coverage.json, not measured here)
//   empty           the block drew nothing: no box taller than 4px under its label
//   overflow        words reach past the viewport edge, unclipped inside the block: cut off by the site root
//   default-font    visible words in the browser's default serif: no theme or house face reached them
//   low-contrast    visible words under 3:1 against the colour actually behind them (photos and gradients skipped)
//   default-control a button or field still in the browser's own grey chrome
//   unstyled        85% or more of the block's classed elements carry no layout, box, ground or frame: bare markup
// Pure functions below the in-page one are shared with the unit test.

/** Runs in the browser. Returns { [block]: { h, issues: [{ kind, detail }] } }. Keep it self-contained. */
export function measureRows() {
  const vw = document.documentElement.clientWidth
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/)
    if (!m) return null
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number)
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }
  }
  const lum = ({ r, g, b }) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
  }
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m)
    return (x + 0.05) / (y + 0.05)
  }
  const visible = (el) => {
    const s = getComputedStyle(el)
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false
    const r = el.getBoundingClientRect()
    return r.width > 1 && r.height > 1
  }
  const ownText = (el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim()
  // The colour behind an element: translucent layers composited over the first opaque one; null when a picture or gradient
  // is in the way (the check cannot know what is under the words there).
  const behind = (el) => {
    const layers = []
    for (let n = el; n; n = n.parentElement) {
      const s = getComputedStyle(n)
      if (s.backgroundImage && s.backgroundImage !== 'none') return null
      if (n !== el && [...n.children].some((c) => (c.tagName === 'IMG' || c.tagName === 'VIDEO' || c.tagName === 'PICTURE' || c.tagName === 'svg') && /absolute|fixed/.test(getComputedStyle(c).position))) return null
      // A painted ::before / ::after laid over the box (a chip's fill, a scrim) sits between the box and the words.
      for (const pe of ['::after', '::before']) {
        const ps = getComputedStyle(n, pe)
        if (ps.content === 'none' || ps.position !== 'absolute') continue
        if (ps.backgroundImage && ps.backgroundImage !== 'none') return null
        const pc = parse(ps.backgroundColor)
        if (pc && pc.a > 0) layers.push(pc)
      }
      const c = parse(s.backgroundColor)
      if (c && c.a > 0) {
        layers.push(c)
        if (c.a >= 0.99) break
      }
    }
    let acc = { r: 255, g: 255, b: 255, a: 1 }
    for (const l of layers.reverse()) acc = { r: l.r * l.a + acc.r * (1 - l.a), g: l.g * l.a + acc.g * (1 - l.a), b: l.b * l.a + acc.b * (1 - l.a), a: 1 }
    return { r: Math.round(acc.r), g: Math.round(acc.g), b: Math.round(acc.b), a: 1 }
  }
  // Whether an element carries any styling of its own: a layout, a box, a ground, a frame. A block whose classed elements
  // almost all carry none is drawing as bare markup (its sheet never reached it on this theme).
  const dressed = (s) =>
    /flex|grid|none/.test(s.display) || s.position !== 'static' || s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.backgroundImage !== 'none' ||
    parseFloat(s.paddingTop) + parseFloat(s.paddingLeft) > 0 || parseFloat(s.borderTopWidth) + parseFloat(s.borderLeftWidth) + parseFloat(s.borderBottomWidth) > 0 ||
    s.borderTopLeftRadius !== '0px' || s.boxShadow !== 'none' || s.textTransform !== 'none' || s.transform !== 'none'
  const clipped = (el, stop) => {
    for (let n = el.parentElement; n && n !== stop; n = n.parentElement) {
      const s = getComputedStyle(n)
      if (/(hidden|clip|auto|scroll)/.test(s.overflowX)) return true
    }
    return false
  }
  const out = {}
  for (const row of document.querySelectorAll('[data-block]')) {
    const block = row.getAttribute('data-block')
    const issues = []
    const tag = row.querySelector('.audit-tag')
    if (tag && /ERROR/.test(tag.textContent)) issues.push({ kind: 'throws', detail: tag.textContent.slice(0, 120) })
    // The block's own sections, not the page wrapper around them (a theme's wrapper padding is not the block drawing).
    const sections = [...row.querySelectorAll('.site-doc-section')]
    const body = sections.length ? sections : [...row.children].filter((c) => !c.classList.contains('audit-tag') && c.tagName !== 'STYLE')
    const h = body.reduce((n, c) => n + c.getBoundingClientRect().height, 0)
    if (h < 4) issues.push({ kind: 'empty', detail: `${Math.round(h)}px` })
    let overflow = 0
    let fontHit = null
    let worst = null
    let control = null
    let classed = 0
    let bare = 0
    for (const el of row.querySelectorAll('*')) {
      if (el.closest('.audit-tag') || el.tagName === 'STYLE' || el.tagName === 'SCRIPT') continue
      if (!visible(el)) continue
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      // Words past the edge. The site root clips sideways (house-css overflow-x:clip), so this is lost text, not a scrollbar;
      // decoration that bleeds on purpose carries no words and is not counted.
      if ((r.right > vw + 2 || r.left < -2) && ownText(el).length > 1 && !clipped(el, row) && s.position !== 'fixed') overflow = Math.max(overflow, Math.round(Math.max(r.right - vw, -r.left)))
      if (el.getAttribute('class') && !(el instanceof SVGElement)) {
        classed++
        if (!dressed(s)) bare++
      }
      if ((el.tagName === 'BUTTON' || (el.tagName === 'INPUT' && /^(submit|button|text|email|tel|)$/.test(el.type)) || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') && !control) {
        const bg = parse(s.backgroundColor)
        if (s.borderTopStyle === 'outset' || (bg && bg.a > 0.9 && bg.r === bg.g && bg.g === bg.b && (bg.r === 239 || bg.r === 240) && s.borderTopStyle !== 'none' && /^(2px|1px)$/.test(s.borderTopWidth) && s.appearance !== 'none')) control = `${el.tagName.toLowerCase()} ${s.backgroundColor}`
      }
      const text = ownText(el)
      if (!text || text.length < 2) continue
      const fam = s.fontFamily.toLowerCase().replace(/["']/g, '').trim()
      if (!fontHit && (fam === 'times new roman' || fam === 'times' || fam === 'serif' || fam === '-webkit-standard')) fontHit = `${el.tagName.toLowerCase()} "${text.slice(0, 30)}" in ${s.fontFamily}`
      const fg = parse(s.color)
      const bgc = behind(el)
      if (!fg || !bgc || fg.a < 0.5) continue
      const cr = ratio(fg, bgc)
      if (cr < 3 && (!worst || cr < worst.cr)) worst = { cr, text: text.slice(0, 30), fg: s.color, bg: `rgb(${bgc.r}, ${bgc.g}, ${bgc.b})` }
    }
    if (classed >= 8 && bare / classed >= 0.85) issues.push({ kind: 'unstyled', detail: `${bare} of ${classed} classed elements carry no styling` })
    if (overflow) issues.push({ kind: 'overflow', detail: `words ${overflow}px past the ${vw}px edge` })
    if (fontHit) issues.push({ kind: 'default-font', detail: fontHit })
    if (worst) issues.push({ kind: 'low-contrast', detail: `${worst.cr.toFixed(2)}:1 "${worst.text}" ${worst.fg} on ${worst.bg}` })
    if (control) issues.push({ kind: 'default-control', detail: control })
    out[block] = { h: Math.round(h), issues }
  }
  return out
}

/** Blocks that draw nothing on EVERY theme measured: the fixture gave them nothing to show (or they need data the audit
 *  cannot fake), so they say nothing about a theme. Their `empty` findings move to this list. */
export function fixtureEmpty(rendered) {
  const out = new Set()
  for (const themes of Object.values(rendered)) {
    const all = Object.values(themes)
    const blocks = new Set(all.flatMap((t) => Object.keys(t)))
    for (const b of blocks) if (all.every((t) => t[b]?.issues.some((i) => i.kind === 'empty'))) out.add(b)
  }
  for (const themes of Object.values(rendered)) for (const t of Object.values(themes)) for (const b of out) if (t[b]) t[b].issues = t[b].issues.filter((i) => i.kind !== 'empty')
  return [...out].sort()
}

/** Every finding as `block@theme@width kind`, sorted. */
export function findingIds(rendered) {
  const ids = []
  for (const [width, themes] of Object.entries(rendered)) {
    for (const [theme, blocks] of Object.entries(themes)) {
      for (const [block, r] of Object.entries(blocks)) for (const i of r.issues) ids.push(`${block}@${theme}@${width} ${i.kind}`)
    }
  }
  return ids.sort()
}

/** Counts per theme and kind, for the summary table. */
export function summarize(rendered) {
  const byTheme = {}
  for (const id of findingIds(rendered)) {
    const [where, kind] = id.split(' ')
    const theme = where.split('@')[1]
    const t = (byTheme[theme] ??= { total: 0, blocks: new Set() })
    t[kind] = (t[kind] ?? 0) + 1
    t.total++
    t.blocks.add(where.split('@')[0])
  }
  return Object.fromEntries(Object.entries(byTheme).map(([k, v]) => [k, { ...v, blocks: v.blocks.size }]))
}
