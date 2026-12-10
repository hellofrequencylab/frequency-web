// LIVE-3396: "Live" means a stranger gets the website. The four hosting checks (attached, verified, DNS,
// https) can all pass while the domain's home page still answers "not found" (a page cached before the
// domain was switched on, or a site that is not published), and the owner was told Live on a broken
// domain. This asks the domain's home page itself, the way a visitor's browser would.
// Only called once the domain is the Space's active domain: asking earlier would cache a "not found".

const TIMEOUT_MS = 6000

/** True when https://<domain>/ answers with a page (2xx, or a redirect), false on a 4xx/5xx or no answer. */
export async function siteDomainServes(domain: string): Promise<boolean> {
  try {
    const res = await fetch(`https://${domain}/`, {
      method: 'GET',
      redirect: 'manual',
      cache: 'no-store',
      headers: { 'user-agent': 'Frequency domain check' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    return res.status < 400
  } catch {
    return false
  }
}
