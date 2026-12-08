// EMAIL-109: DOES THIS ADDRESS'S DOMAIN TAKE MAIL AT ALL? Server-only. Scraped lists carry dead domains (a
// lapsed site, a typo, a parked name), and every send to one is a bounce counted against the outreach inbox
// that sent it. One DNS read before a person's FIRST outreach email skips those for free.
//
// The rule (RFC 5321 section 5.1): a domain takes mail when it publishes an MX record, or, with no MX at all,
// an address record (the implicit MX). A "null MX" (a single MX of "." , RFC 7505) says it takes none.
// Anything this cannot decide (a timeout, a resolver fault) is 'unknown' and the send goes ahead: a DNS hiccup
// must never stop outreach. Only a clear "no such domain" or "no mail here" is 'no'.

import { resolveMx, resolve4, resolve6 } from 'node:dns/promises'

export type MailDomainVerdict = 'yes' | 'no' | 'unknown'

const TIMEOUT_MS = 3_000
/** The DNS answers that mean the name or the record does not exist (not a fault). */
const ABSENT = new Set(['ENOTFOUND', 'ENODATA', 'NXDOMAIN'])

function withTimeout<T>(p: Promise<T>): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })), TIMEOUT_MS))])
}

/** 'present' with the records, 'absent' when DNS says there are none, 'fault' when it could not say. */
async function lookup<T>(fn: () => Promise<T[]>): Promise<{ kind: 'present'; records: T[] } | { kind: 'absent' } | { kind: 'fault' }> {
  try {
    const records = await withTimeout(fn())
    return records.length > 0 ? { kind: 'present', records } : { kind: 'absent' }
  } catch (err) {
    const code = (err as { code?: string } | null)?.code ?? ''
    return ABSENT.has(code) ? { kind: 'absent' } : { kind: 'fault' }
  }
}

/** Whether `domain` takes mail. Never throws. */
export async function mailDomainVerdict(domain: string): Promise<MailDomainVerdict> {
  const d = (domain ?? '').trim().toLowerCase().replace(/\.$/, '')
  if (!d || !d.includes('.')) return 'no'
  const mx = await lookup(() => resolveMx(d))
  if (mx.kind === 'fault') return 'unknown'
  if (mx.kind === 'present') {
    const nullMx = mx.records.length === 1 && (mx.records[0]?.exchange ?? '').replace(/\.$/, '') === ''
    return nullMx ? 'no' : 'yes'
  }
  // No MX: the implicit MX is the domain's own address record.
  const [a, aaaa] = await Promise.all([lookup(() => resolve4(d)), lookup(() => resolve6(d))])
  if (a.kind === 'present' || aaaa.kind === 'present') return 'yes'
  if (a.kind === 'fault' || aaaa.kind === 'fault') return 'unknown'
  return 'no'
}
