// THE TEAM ONBOARDING LINK (LIVE-3787, owner 2026-12-14: "send a new employee like Emily a link"). The Janitor
// copies it and sends it himself; Frequency never emails it. Signed, single use, good for 14 days, revocable.
//
// HOW IT HOLDS WITHOUT A TABLE. The token is an HMAC over who it is for, a random id and its expiry. The same
// id and expiry sit in the person's onboarding block (ONBOARDING_KEY on the team tag context, or on the pending
// contact's meta.team) under `link`. A token only works while that stored id matches it, so:
//   - revoke = remove the stored link; a new link = a new id, which ends the old one;
//   - single use = the stored link is stamped usedAt/usedBy when someone arrives through it;
//   - a leaked database row cannot mint a link (no secret), and a forged token matches no stored id.

import { createHmac, randomBytes, timingSafeEqual } from 'crypto'
import { signingSecret } from '@/lib/signing-secret'
import { PENDING_PREFIX } from '@/lib/team/team-core'

const LINK_DAYS = 14
/** Where the link lands. Outside the member shell, so a signed-out teammate reaches it and is sent to sign in. */
export const ONBOARDING_LINK_PATH = '/team-invite'

const getSecret = (): string => signingSecret('team-onboarding-link', ['TEAM_ONBOARDING_SECRET', 'UNSUBSCRIBE_SECRET'])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** The link as it is stored beside the picks. */
interface StoredLink {
  id: string
  /** ISO time it stops working. */
  exp: string
  usedAt: string | null
  usedBy: string | null
}

export function readStoredLink(raw: unknown): StoredLink | null {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null
  if (!r || typeof r.id !== 'string' || !/^[0-9a-f]{32}$/.test(r.id) || typeof r.exp !== 'string' || !Number.isFinite(Date.parse(r.exp))) return null
  return { id: r.id, exp: r.exp, usedAt: typeof r.usedAt === 'string' ? r.usedAt : null, usedBy: typeof r.usedBy === 'string' ? r.usedBy : null }
}

/** A fresh link for one person (a profile id, or a pending contact id behind PENDING_PREFIX). */
export function newStoredLink(now: Date = new Date()): StoredLink {
  return { id: randomBytes(16).toString('hex'), exp: new Date(now.getTime() + LINK_DAYS * 86_400_000).toISOString(), usedAt: null, usedBy: null }
}

// subject: 'c' + contact uuid, or 'p' + profile uuid, dashes dropped.
const packSubject = (personId: string): string | null => {
  const pending = personId.startsWith(PENDING_PREFIX)
  const id = (pending ? personId.slice(PENDING_PREFIX.length) : personId).toLowerCase()
  return UUID.test(id) ? `${pending ? 'c' : 'p'}${id.replaceAll('-', '')}` : null
}
const unpackSubject = (s: string): string | null => {
  const m = /^([cp])([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})$/.exec(s)
  return m ? `${m[1] === 'c' ? PENDING_PREFIX : ''}${m.slice(2).join('-')}` : null
}
const sign = (body: string): string => createHmac('sha256', getSecret()).update(`team-onboarding:${body}`).digest('hex').slice(0, 40)

/** The token for a stored link. The same link always gives the same token, so the page can show it again. */
export function linkToken(personId: string, link: Pick<StoredLink, 'id' | 'exp'>): string | null {
  const subject = packSubject(personId)
  if (!subject) return null
  const body = `${subject}.${link.id}.${Math.floor(Date.parse(link.exp) / 1000).toString(36)}`
  return `${body}.${sign(body)}`
}

/** Who a token is for and which link it names, or null when it is malformed or not signed by us. Says nothing
 *  about whether the link is still good: linkStatus answers that against the stored copy. */
export function readLinkToken(token: string): { personId: string; id: string } | null {
  const parts = typeof token === 'string' && token.length < 200 ? token.split('.') : []
  if (parts.length !== 4) return null
  const [subject, id, exp, sig] = parts
  const personId = unpackSubject(subject)
  if (!personId || !/^[0-9a-f]{32}$/.test(id) || !/^[0-9a-z]{1,10}$/.test(exp) || !/^[0-9a-f]{40}$/.test(sig)) return null
  try {
    if (!timingSafeEqual(Buffer.from(sign(`${subject}.${id}.${exp}`), 'hex'), Buffer.from(sig, 'hex'))) return null
  } catch {
    return null
  }
  return { personId, id }
}

type LinkStatus = 'live' | 'mine' | 'used' | 'expired' | 'gone'

/**
 * Whether the link a token names still opens. `gone` = revoked or replaced (no stored link, or another id).
 * `mine` = already used by this same person, who is let back through with nothing new granted. PURE.
 */
export function linkStatus(stored: StoredLink | null, tokenId: string, profileId: string | null, now: Date = new Date()): LinkStatus {
  if (!stored || stored.id !== tokenId) return 'gone'
  if (stored.usedAt) return profileId && stored.usedBy === profileId ? 'mine' : 'used'
  return Date.parse(stored.exp) <= now.getTime() ? 'expired' : 'live'
}
