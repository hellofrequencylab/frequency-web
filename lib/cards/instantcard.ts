// INSTANTCARD, the printed member card vendor (LIVE-3084). InstantCard prints, chips and mails a card for
// a member; this file is the read side of its REST API v2 (https://instantcard.net/api/), used by the
// staff-only panel on /admin/cyberunicorn to show the account, balance, templates and shipping methods.
// The order side (cards, print jobs) is ./instantcard-order.ts, which calls through instantCardCall below;
// nothing in this file spends money.
//
// Sign-in is email + password (INSTANTCARD_EMAIL / INSTANTCARD_PASSWORD, server-only, Sensitive in
// Vercel). The token lasts 8 hours and has no refresh call, so it is cached per server instance for 7.
// INSTANTCARD_ORG_ID is optional: unset, the first organization on the profile is used. Every read
// FAILS SAFE to an error line the panel prints; the token and password are never returned or logged.

import { envStringOrNull } from '@/lib/env/string'

const BASE = 'https://core.instantcard.net/api/v2'
const TOKEN_TTL_MS = 7 * 60 * 60 * 1000

type Json = Record<string, unknown>

let cached: { token: string; at: number } | null = null

export function instantCardConfigured(): boolean {
  return envStringOrNull('INSTANTCARD_EMAIL') !== null && envStringOrNull('INSTANTCARD_PASSWORD') !== null
}

export function asRecord(v: unknown): Json | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null
}

/** The first token-shaped field of a sign-in reply, at the top level or under `data`. */
function readToken(body: unknown): string | null {
  const top = asRecord(body)
  for (const r of [top, asRecord(top?.data)]) {
    const t = r?.auth_token ?? r?.token
    if (typeof t === 'string' && t.length > 0) return t
  }
  return null
}

async function signIn(): Promise<string> {
  if (cached && Date.now() - cached.at < TOKEN_TTL_MS) return cached.token
  const email = envStringOrNull('INSTANTCARD_EMAIL')
  const password = envStringOrNull('INSTANTCARD_PASSWORD')
  if (!email || !password) throw new Error('InstantCard login is not set (INSTANTCARD_EMAIL / INSTANTCARD_PASSWORD).')
  // The docs show form fields; JSON is tried second so either server shape works.
  const attempts: RequestInit[] = [
    { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams({ email, password, remember_me: 'true' }).toString() },
    { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ email, password, remember_me: true }) },
  ]
  let status = 0
  for (const init of attempts) {
    const res = await fetch(`${BASE}/authenticate`, { ...init, cache: 'no-store' })
    status = res.status
    if (!res.ok) continue
    const token = readToken(await res.json().catch(() => null))
    if (token) {
      cached = { token, at: Date.now() }
      return token
    }
  }
  throw new Error(`InstantCard sign-in was refused (HTTP ${status}). Check the login saved in Vercel.`)
}

/** One signed-in call. A form body is sent as x-www-form-urlencoded (the API's documented shape).
 *  Throws with the path (organization id masked) and the HTTP status; never with the token. */
export async function instantCardCall(method: 'GET' | 'POST' | 'PATCH', path: string, form?: Record<string, string>): Promise<unknown> {
  const token = await signIn()
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, Accept: 'application/json' }
  if (form) headers['Content-Type'] = 'application/x-www-form-urlencoded'
  const res = await fetch(`${BASE}${path}`, { method, headers, body: form ? new URLSearchParams(form).toString() : undefined, cache: 'no-store' })
  if (res.status === 401) cached = null
  if (!res.ok) throw new Error(`InstantCard ${method} ${path.replace(/\/organizations\/[^/]+/, '/organizations/…')} answered HTTP ${res.status}.`)
  return res.json().catch(() => null)
}

function get(path: string): Promise<unknown> {
  return instantCardCall('GET', path)
}

/** The list inside a reply: the body itself, or its first array-valued field. */
export function readList(body: unknown): Json[] {
  if (Array.isArray(body)) return body.filter((x): x is Json => !!asRecord(x))
  const r = asRecord(body)
  if (!r) return []
  for (const v of Object.values(r)) {
    if (Array.isArray(v)) return v.filter((x): x is Json => !!asRecord(x))
    const inner = asRecord(v)
    if (inner) {
      const nested = readList(inner)
      if (nested.length) return nested
    }
  }
  return []
}

export function pick(r: Json | null, ...keys: string[]): string | null {
  for (const k of keys) {
    const v = r?.[k]
    if (typeof v === 'string' || typeof v === 'number') return String(v)
  }
  return null
}

/** The organization id: INSTANTCARD_ORG_ID, else the first one the profile names. */
export async function instantCardOrgId(): Promise<string | null> {
  return envStringOrNull('INSTANTCARD_ORG_ID') ?? readOrgId(await get('/profile/me'))
}

function readOrgId(profile: unknown): string | null {
  const r = asRecord(profile)
  const roots = [r, asRecord(r?.data), asRecord(r?.user), asRecord(r?.profile)]
  for (const root of roots) {
    const direct = pick(root, 'organization_id')
    if (direct) return direct
    const orgs = root?.organizations ?? root?.roles ?? root?.memberships
    for (const o of Array.isArray(orgs) ? orgs : []) {
      const rec = asRecord(o)
      const id = pick(rec, 'organization_id') ?? pick(asRecord(rec?.organization), 'id') ?? pick(rec, 'id')
      if (id) return id
    }
    const org = asRecord(root?.organization)
    if (org) return pick(org, 'id')
  }
  return null
}

type InstantCardSnapshot =
  | { ok: false; error: string }
  | {
      ok: true
      orgId: string
      orgName: string | null
      balance: string | null
      templates: { id: string; name: string; status: string | null; fields: string[] }[]
      shipping: { id: string; name: string }[]
    }

/** Everything the staff panel shows, read only. */
export async function readInstantCardSnapshot(): Promise<InstantCardSnapshot> {
  try {
    const profile = await get('/profile/me')
    const orgId = envStringOrNull('INSTANTCARD_ORG_ID') ?? readOrgId(profile)
    if (!orgId) return { ok: false, error: 'Signed in, but no organization was found on the profile. Set INSTANTCARD_ORG_ID.' }
    const o = `/organizations/${encodeURIComponent(orgId)}`
    const [org, balance, templates, shipping] = await Promise.all([
      get(o).catch(() => null),
      get(`${o}/balance`).catch(() => null),
      get(`${o}/card_templates`).catch(() => null),
      get(`${o}/shipping_providers`).catch(() => null),
    ])
    const orgRec = asRecord(org)
    const balRec = asRecord(balance)
    const tpl = readList(templates).slice(0, 12)
    const withFields = await Promise.all(
      tpl.map(async (t) => {
        const id = pick(t, 'id') ?? '?'
        const fields = id === '?' ? [] : readList(await get(`${o}/card_templates/${encodeURIComponent(id)}/fields`).catch(() => null))
        return {
          id,
          name: pick(t, 'name', 'title') ?? 'Untitled',
          status: pick(t, 'status', 'state'),
          fields: fields.map((f) => `${pick(f, 'label', 'token', 'name') ?? '?'} (${pick(f, 'type') ?? '?'})`),
        }
      }),
    )
    return {
      ok: true,
      orgId,
      orgName: pick(orgRec, 'name') ?? pick(asRecord(orgRec?.data), 'name') ?? pick(asRecord(orgRec?.organization), 'name'),
      balance: pick(balRec, 'balance', 'amount', 'available') ?? pick(asRecord(balRec?.data), 'balance', 'amount'),
      templates: withFields,
      shipping: readList(shipping).map((s) => ({ id: pick(s, 'id') ?? '?', name: pick(s, 'name', 'description', 'title') ?? '?' })),
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'InstantCard could not be reached.' }
  }
}
