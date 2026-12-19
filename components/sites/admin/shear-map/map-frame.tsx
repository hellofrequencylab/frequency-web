'use client'

// A sandboxed document cannot inherit @font-face rules. Reuse the same two
// Next-hosted typefaces without copying font binaries into the map or asking
// the admin's browser to contact an external font service.
async function sendFaces(frame: HTMLIFrameElement) {
  const styles = getComputedStyle(frame)
  const lookup = new Map<string, string>()
  const clean = (s: string) => s.trim().replace(/['"]/g, '')
  for (const [token, alias] of [['display', 'Playfair'], ['sans', 'Mona Sans']] as const) {
    const family = clean(styles.getPropertyValue('--font-shk-' + token).split(',')[0] || '')
    if (family) lookup.set(family, alias)
  }
  const faces: Promise<string>[] = []
  for (const sheet of Array.from(document.styleSheets)) {
    if (sheet.href && new URL(sheet.href).origin !== location.origin) continue
    let rules
    try { rules = Array.from(sheet.cssRules) } catch { continue }
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue
      const name = lookup.get(clean(rule.style.fontFamily))
      if (!name) continue
      const range = rule.style.getPropertyValue('unicode-range')
      if (range && !/U\+0{1,4}-0{0,2}FF\b/i.test(range)) continue
      const src = rule.style.getPropertyValue('src').match(/url\(['"]?([^'")]+)/)?.[1]
      if (!src) continue
      const url = new URL(src, sheet.href || location.href)
      if (url.origin !== location.origin || !url.pathname.startsWith('/_next/static/')) continue
      faces.push((async () => {
        const res = await fetch(url, { cache: 'force-cache' })
        if (!res.ok) return ''
        const bytes = new Uint8Array(await res.arrayBuffer())
        let binary = ''
        for (const byte of bytes) binary += String.fromCharCode(byte)
        const italic = rule.style.fontStyle === 'italic'
        return '@font-face{font-family:' + name + ';font-style:' + (italic ? 'italic' : 'normal') +
          ';font-weight:' + (name === 'Mona Sans' ? '200 900' : '300 900') + ';font-stretch:' +
          (name === 'Mona Sans' ? '75% 125%' : '87% 112.5%') + ';src:url(data:font/woff2;base64,' + btoa(binary) + ')}'
      })().catch(() => ''))
    }
  }
  const css = (await Promise.all(faces)).join('\n')
  if (css) frame.contentWindow?.postMessage({ shearFaces: css }, '*')
}

export function MapFrame({ html }: { html: string }) {
  return (
    <iframe
      title="Healing Collective systems map"
      sandbox="allow-scripts allow-downloads allow-popups allow-popups-to-escape-sandbox"
      srcDoc={html}
      style={{ display: 'block', flex: 1, width: '100%', border: 0, minHeight: 0 }}
      onLoad={(event) => { void sendFaces(event.currentTarget) }}
    />
  )
}
