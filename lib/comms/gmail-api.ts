// GMAIL API, THE GOOGLE CALLS (EMAIL-107 send, EMAIL-108 read). Server-only. No SDK: a Google service
// account with domain-wide delegation signs an RS256 JWT, trades it at Google's token endpoint for an
// access token that acts AS one Workspace inbox (`sub`), and calls the Gmail REST API with fetch. Nothing
// here reads the database; the caller decides which inbox and what to send.
//
// Credentials, two ways (EMAIL-115). GMAIL_SA_CLIENT_EMAIL (the service account's email) plus ONE of:
//  - GCP_WORKLOAD_IDENTITY_PROVIDER, keyless (preferred, and the only way when the Google org blocks key
//    files): the deployment's Vercel OIDC token is exchanged at Google STS for a federated token, which asks
//    the IAM Credentials API to sign the JWT as the service account (signJwt). No key exists anywhere.
//  - GMAIL_SA_PRIVATE_KEY, the key JSON's `private_key` (`\n` escapes accepted): the JWT is signed here.
// Neither set = Gmail is unavailable and every call returns null. The owner setup guide lists the two scopes
// the Workspace admin grants.

import { createSign } from 'node:crypto'
import { envStringOrNull } from '@/lib/env/string'
import { displayNameOf } from '@/lib/comms/from-address'
import { base64Url, buildRawEmail, isSingleAddress, mailboxMessageId, type GmailPayloadPart } from '@/lib/comms/outreach-gmail-core'

/** The scopes the Workspace admin grants the service account's client id (domain-wide delegation). */
const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.send', 'https://www.googleapis.com/auth/gmail.readonly'] as const

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const STS_URL = 'https://sts.googleapis.com/v1/token'
const API = 'https://gmail.googleapis.com/gmail/v1/users/me'
const TIMEOUT_MS = 15_000

type Credentials =
  | { mode: 'key'; clientEmail: string; privateKey: string }
  | { mode: 'federated'; clientEmail: string; provider: string }

/** The workload identity provider's full name, as Google STS wants it as the audience:
 *  //iam.googleapis.com/projects/<number>/locations/global/workloadIdentityPools/<pool>/providers/<id>. */
const PROVIDER_RE = /^\/\/iam\.googleapis\.com\/projects\/\d+\/locations\/global\/workloadIdentityPools\/[a-z0-9-]+\/providers\/[a-z0-9-]+$/

/** The service account and how to sign for it, or null when it is not configured. The keyless provider
 *  wins when both are set. The key is accepted as pasted from the key JSON: wrapping quotes are dropped
 *  and `\n` / `\r\n` escapes become real line breaks. */
function gmailCredentials(): Credentials | null {
  const clientEmail = envStringOrNull('GMAIL_SA_CLIENT_EMAIL')?.trim()
  if (!clientEmail) return null
  const provider = envStringOrNull('GCP_WORKLOAD_IDENTITY_PROVIDER')?.trim()
  if (provider && PROVIDER_RE.test(provider)) return { mode: 'federated', clientEmail, provider }
  const rawKey = envStringOrNull('GMAIL_SA_PRIVATE_KEY')
  if (!rawKey) return null
  const privateKey = rawKey
    .trim()
    .replace(/^"|"$/g, '')
    .replace(/\\r\\n|\\n/g, '\n')
  if (!/-----BEGIN (RSA )?PRIVATE KEY-----/.test(privateKey)) return null
  return { mode: 'key', clientEmail, privateKey }
}

/** True when the service account is configured (the sender checks this before it picks an inbox). */
export function gmailConfigured(): boolean {
  return gmailCredentials() !== null
}

/** The delegation claims for one inbox (iat now, exp an hour on: Google's maximum). */
function delegationClaims(clientEmail: string, mailbox: string, nowSec: number) {
  return { iss: clientEmail, sub: mailbox, scope: GMAIL_SCOPES.join(' '), aud: TOKEN_URL, iat: nowSec, exp: nowSec + 3600 }
}

/** The signed JWT assertion for one inbox, signed here with the key. Never logged. */
function gmailAssertion(creds: { clientEmail: string; privateKey: string }, mailbox: string, nowSec: number): string {
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = base64Url(JSON.stringify(delegationClaims(creds.clientEmail, mailbox, nowSec)))
  const signer = createSign('RSA-SHA256')
  signer.update(`${header}.${claims}`)
  return `${header}.${claims}.${base64Url(signer.sign(creds.privateKey))}`
}

/** This deployment's Vercel OIDC token: the request's x-vercel-oidc-token header (functions and crons), else
 *  VERCEL_OIDC_TOKEN (builds, `vercel env pull`). The same lookup @vercel/oidc does, without the package. */
function vercelOidcToken(): string | null {
  const ctx = (globalThis as { [k: symbol]: { get?: () => { headers?: Record<string, string | undefined> } } | undefined })[
    Symbol.for('@vercel/request-context')
  ]
  const fromHeader = ctx?.get?.()?.headers?.['x-vercel-oidc-token']
  return fromHeader || process.env.VERCEL_OIDC_TOKEN || null
}

// The federated Google token (keyless mode), reused until a minute before it expires.
let federated: { token: string; expiresAt: number } | null = null

/** A Google federated access token for this deployment (STS token exchange), or null. */
async function federatedToken(provider: string): Promise<string | null> {
  if (federated && federated.expiresAt > Date.now() + 60_000) return federated.token
  const subject = vercelOidcToken()
  if (!subject) {
    console.warn('[gmail] no Vercel OIDC token (keyless sign-in needs a deployed function)')
    return null
  }
  const res = await timedFetch(STS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
      audience: provider,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      requested_token_type: 'urn:ietf:params:oauth:token-type:access_token',
      subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
      subject_token: subject,
    }).toString(),
  })
  const json = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number; error?: string } | null
  if (!res.ok || !json?.access_token) {
    console.warn('[gmail] federation refused', { status: res.status, error: json?.error ?? null })
    return null
  }
  federated = { token: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 }
  return json.access_token
}

/** The delegation JWT for one inbox, signed by Google as the service account (keyless mode), or null. */
async function federatedAssertion(creds: { clientEmail: string; provider: string }, mailbox: string, nowSec: number): Promise<string | null> {
  const token = await federatedToken(creds.provider)
  if (!token) return null
  const res = await timedFetch(
    `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(creds.clientEmail)}:signJwt`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload: JSON.stringify(delegationClaims(creds.clientEmail, mailbox, nowSec)) }),
    },
  )
  const json = (await res.json().catch(() => null)) as { signedJwt?: string; error?: { status?: string } } | null
  if (!res.ok || !json?.signedJwt) {
    if (res.status === 401) federated = null
    console.warn('[gmail] signJwt refused', { status: res.status, error: json?.error?.status ?? null })
    return null
  }
  return json.signedJwt
}

/** The delegation assertion for one inbox, whichever way the service account is configured. */
async function assertionFor(creds: Credentials, mailbox: string): Promise<string | null> {
  const nowSec = Math.floor(Date.now() / 1000)
  return creds.mode === 'key' ? gmailAssertion(creds, mailbox, nowSec) : federatedAssertion(creds, mailbox, nowSec)
}

// One access token per inbox, reused until a minute before it expires (warm function instances only).
const tokens = new Map<string, { token: string; expiresAt: number }>()

async function timedFetch(url: string, init: RequestInit): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
}

/** An access token acting as `mailbox`, or null (no credentials, delegation not granted, Google down). */
async function accessToken(mailbox: string): Promise<string | null> {
  const key = mailbox.toLowerCase()
  const hit = tokens.get(key)
  if (hit && hit.expiresAt > Date.now() + 60_000) return hit.token
  const creds = gmailCredentials()
  if (!creds) return null
  try {
    const assertion = await assertionFor(creds, key)
    if (!assertion) return null
    const res = await timedFetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
    })
    const json = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number; error?: string } | null
    if (!res.ok || !json?.access_token) {
      console.warn('[gmail] token refused', { mailbox: key, status: res.status, error: json?.error ?? null })
      return null
    }
    tokens.set(key, { token: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 })
    return json.access_token
  } catch (err) {
    console.warn('[gmail] token request failed', { mailbox: key, error: err instanceof Error ? err.message : String(err) })
    return null
  }
}

/** One authorized Gmail call as `mailbox`. `{ status, json }`, or null when no token could be had or the
 *  request itself failed. */
async function gmailCall<T>(mailbox: string, path: string, init: RequestInit = {}): Promise<{ status: number; json: T | null } | null> {
  const token = await accessToken(mailbox)
  if (!token) return null
  try {
    const res = await timedFetch(`${API}${path}`, {
      ...init,
      headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    })
    if (res.status === 401) tokens.delete(mailbox.toLowerCase())
    return { status: res.status, json: (await res.json().catch(() => null)) as T | null }
  } catch (err) {
    console.warn('[gmail] call failed', { mailbox, path: path.split('?')[0], error: err instanceof Error ? err.message : String(err) })
    return null
  }
}

/**
 * Send one raw RFC 2822 message (lib/comms/outreach-gmail-core.ts buildRawEmail) from `mailbox`. A
 * `threadId` keeps a follow-up in the thread the first step started in the inbox's Sent folder. Returns
 * Gmail's message and thread ids, or null on any refusal (the caller treats null as not sent).
 */
async function sendGmailRaw(
  mailbox: string,
  raw: string,
  threadId?: string | null,
): Promise<{ id: string; threadId: string } | null> {
  const res = await gmailCall<{ id?: string; threadId?: string; error?: { message?: string } }>(mailbox, '/messages/send', {
    method: 'POST',
    body: JSON.stringify({ raw: base64Url(raw), ...(threadId ? { threadId } : {}) }),
  })
  if (!res || res.status >= 300 || !res.json?.id) {
    console.warn('[gmail] send refused', { mailbox, status: res?.status ?? null, error: res?.json?.error?.message ?? null })
    return null
  }
  return { id: res.json.id, threadId: res.json.threadId ?? res.json.id }
}

/** The Message-ID header a sent message actually carries. Gmail may restamp the one the raw message named,
 *  and the reply sync and the next step's In-Reply-To must use the id the recipient saw. Null on refusal. */
async function sentMessageIdHeader(mailbox: string, id: string): Promise<string | null> {
  const res = await gmailCall<{ payload?: GmailPayloadPart }>(
    mailbox,
    `/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=Message-ID`,
  )
  if (!res || res.status >= 300) return null
  const h = (res.json?.payload?.headers ?? []).find((x) => x.name?.toLowerCase() === 'message-id')
  const v = h?.value?.trim() ?? ''
  return /^<[^<>\s]+>$/.test(v) ? v : null
}

/**
 * The conversation transport for one reserved inbox (EMAIL-107): the `deliver` the compose primitive
 * (lib/comms/conversation-compose.ts) calls instead of the email queue. It refuses a suppressed address
 * (the global suppression list the queue would have checked), keeps the caller's display name on the
 * inbox's own address, moves the Message-ID onto the inbox's domain, and sends plain text with every header
 * the caller passed (List-Unsubscribe, List-Unsubscribe-Post, In-Reply-To). The Gmail ids ride back as
 * message metadata, which is how the reply sync (EMAIL-108) finds the conversation a reply belongs to.
 */
export function gmailDeliver(
  mailbox: { address: string; displayName: string | null },
  opts: { threadId?: string | null; spaceId?: string | null } = {},
) {
  return async (email: {
    to: string
    from: string
    subject: string
    text: string
    /** EMAIL-125: an HTML twin, only for the private preview card test. */
    html?: string
    headers: Record<string, string>
    messageId: string
  }): Promise<{ messageId: string; metadata: Record<string, unknown> } | null> => {
    // One plain recipient and a plain inbox address, or nothing goes (the builder refuses anything else too).
    if (!isSingleAddress(email.to) || !isSingleAddress(mailbox.address)) return null
    const { isSuppressed } = await import('@/lib/suppression')
    if (await isSuppressed(email.to, opts.spaceId ?? undefined)) return null
    const stamped = mailboxMessageId(email.messageId, mailbox.address)
    const raw = buildRawEmail({
      fromName: mailbox.displayName || displayNameOf(email.from) || null,
      fromAddress: mailbox.address,
      to: email.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
      headers: { ...email.headers, 'Message-ID': stamped },
    })
    const sent = await sendGmailRaw(mailbox.address, raw, opts.threadId ?? null)
    if (!sent) return null
    // Best-effort: the id Gmail actually sent under, else the one we stamped.
    const messageId = (await sentMessageIdHeader(mailbox.address, sent.id).catch(() => null)) ?? stamped
    return {
      messageId,
      metadata: { transport: 'gmail', outreach_mailbox: mailbox.address, gmail_message_id: sent.id, gmail_thread_id: sent.threadId },
    }
  }
}

// ── Reading an inbox (EMAIL-108: the reply sync) ───────────────────────────────────────────────────

/** The inbox's current history id: where a fresh sync cursor starts. Null on any refusal. */
export async function getGmailHistoryId(mailbox: string): Promise<string | null> {
  const res = await gmailCall<{ historyId?: string }>(mailbox, '/profile')
  return res && res.status < 300 && res.json?.historyId ? String(res.json.historyId) : null
}

/** One page of the inbox's history since `startHistoryId`: each record's id and the INBOX messages it
 *  added. 'expired' when Google no longer holds history that old (a 404: the caller falls back to a
 *  search and restarts the cursor). Null on any other refusal. */
export async function listGmailHistory(
  mailbox: string,
  startHistoryId: string,
  pageToken?: string | null,
): Promise<{ records: { id: string; messageIds: string[] }[]; historyId: string | null; nextPageToken: string | null } | 'expired' | null> {
  const qs = new URLSearchParams({ startHistoryId, historyTypes: 'messageAdded', labelId: 'INBOX', maxResults: '100' })
  if (pageToken) qs.set('pageToken', pageToken)
  const res = await gmailCall<{
    history?: { id?: string; messagesAdded?: { message?: { id?: string } }[] }[]
    historyId?: string
    nextPageToken?: string
  }>(mailbox, `/history?${qs.toString()}`)
  if (!res) return null
  if (res.status === 404) return 'expired'
  if (res.status >= 300) return null
  return {
    records: (res.json?.history ?? []).map((h) => ({
      id: String(h.id ?? ''),
      messageIds: (h.messagesAdded ?? []).map((m) => m.message?.id ?? '').filter(Boolean),
    })),
    historyId: res.json?.historyId ? String(res.json.historyId) : null,
    nextPageToken: res.json?.nextPageToken ?? null,
  }
}

/** Message ids matching a Gmail search (`in:inbox -from:me newer_than:2d`), newest first, at most `max`.
 *  The fallback when the history cursor is missing or expired. Null on refusal. */
export async function searchGmailMessageIds(mailbox: string, q: string, max = 100): Promise<string[] | null> {
  const qs = new URLSearchParams({ q, maxResults: String(Math.min(Math.max(1, max), 500)) })
  const res = await gmailCall<{ messages?: { id?: string }[] }>(mailbox, `/messages?${qs.toString()}`)
  if (!res || res.status >= 300) return null
  return (res.json?.messages ?? []).map((m) => m.id ?? '').filter(Boolean)
}

/** One message in full: ids, labels and the MIME payload (lib/comms/outreach-gmail-core.ts reads it). 'gone'
 *  when the message no longer exists (deleted or purged since the history record: nothing to handle, and the
 *  sync must not keep retrying it). Null on any other refusal. */
export async function getGmailMessage(
  mailbox: string,
  id: string,
): Promise<{ id: string; threadId: string; labelIds: string[]; payload: GmailPayloadPart } | 'gone' | null> {
  const res = await gmailCall<{ id?: string; threadId?: string; labelIds?: string[]; payload?: GmailPayloadPart }>(
    mailbox,
    `/messages/${encodeURIComponent(id)}?format=full`,
  )
  if (res?.status === 404) return 'gone'
  if (!res || res.status >= 300 || !res.json?.id) return null
  return { id: res.json.id, threadId: res.json.threadId ?? res.json.id, labelIds: res.json.labelIds ?? [], payload: res.json.payload ?? {} }
}
