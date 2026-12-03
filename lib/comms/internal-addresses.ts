// OUR OWN ADDRESSES (owner 2026-12-03: the Conversations inbox showed "Cool Boi", "Test" and "Hello from Frequency",
// which were Daniel writing to himself). A thread whose other side is one of our own inboxes is a test or a note to
// self, not a customer, so the platform inbox leaves it out. Gmail ignores dots and anything after "+", so
// danieltyack+commstest@gmail.com is the same inbox as danieltyack@gmail.com.

const OWN_INBOXES = new Set(['danieltyack@gmail.com', 'hellofrequencylab@gmail.com'])
const OWN_DOMAINS = ['frequencylocal.com', 'danieltyack.com']

function normalized(email: string): string {
  const [rawLocal, rawDomain] = email.trim().toLowerCase().split('@')
  if (!rawLocal || !rawDomain) return ''
  const domain = rawDomain === 'googlemail.com' ? 'gmail.com' : rawDomain
  let local = rawLocal.split('+')[0]
  if (domain === 'gmail.com') local = local.replace(/\./g, '')
  return `${local}@${domain}`
}

/** True when the address is one of our own inboxes or domains (a test or a note to self, not a customer). */
export function isInternalAddress(email: string | null | undefined): boolean {
  if (!email) return false
  const addr = normalized(email)
  if (!addr) return false
  if (OWN_INBOXES.has(addr)) return true
  const domain = addr.split('@')[1]
  return OWN_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))
}
