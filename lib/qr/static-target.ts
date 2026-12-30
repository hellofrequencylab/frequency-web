/** Device-only QR codes. Never dereference this address or route it through a managed redirect. */
export function staticTarget(input: string) {
  const clean = input.trim()
  if (!/^https:\/\/[^/]/i.test(clean) || /[\s\\\u0000-\u001f\u007f]/.test(clean) || clean.length > 1200)
    return null
  try {
    const url = new URL(clean)
    const host = url.hostname.toLowerCase().replace(/\.$/, '')
    if (
      url.username ||
      url.password ||
      url.protocol !== 'https:' ||
      url.href.length > 1200 ||
      !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,63}$/.test(host) ||
      host.split('.').some((s) => s.length > 63 || s.startsWith('-') || s.endsWith('-')) ||
      /\.(?:localhost|internal|local|lan|home|invalid|test)$/.test(host)
    )
      return null
    return { host: url.host, href: url.href }
  } catch {
    return null
  }
}
