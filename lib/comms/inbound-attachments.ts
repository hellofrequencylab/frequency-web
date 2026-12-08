// INBOUND ATTACHMENTS (LIVE-3146). Resend's `email.received` webhook and the Received-Emails resource
// carry attachment METADATA only, so until now a customer's attached file never reached anyone: the
// reply threaded with its text and the file was left on the provider, where it expires. This module
// pulls each file through the receiving Attachments API (GET /emails/receiving/{id}/attachments, whose
// download_url lives one hour), keeps a copy in the private `support` bucket, and records the list on
// the message's metadata so the Conversations reader can link it and the forward to the agent can
// attach it.
//
// SHAPE: the pure pieces (`readStoredAttachments`, `attachmentStoragePath`, `pickAttachments`) are
// unit-tested; the IO is best-effort and never throws. A message is marked `attachments_checked` once
// the provider answered, so heal-on-load asks Resend about each older message at most once.

import { createAdminClient } from '@/lib/supabase/admin'

/** One attachment as stored on comms_messages.metadata.attachments. */
export interface StoredAttachment {
  filename: string
  contentType: string | null
  size: number | null
  /** Object path inside the private bucket. */
  path: string
}

/** An attachment with a short-lived download link, for the reader. */
export interface AttachmentLink {
  filename: string
  contentType: string | null
  size: number | null
  url: string
}

/** Provider listing entry (the fields we read; everything else ignored). */
interface ProviderAttachment {
  id?: string
  filename?: string | null
  size?: number | null
  content_type?: string | null
  content_disposition?: string | null
  content_id?: string | null
  download_url?: string | null
}

export const ATTACHMENT_BUCKET = 'support'
/** Per-file and per-message caps. Resend accepts up to 40 MB per message; keep the copy well under it. */
const MAX_FILE_BYTES = 25 * 1024 * 1024
const MAX_TOTAL_BYTES = 35 * 1024 * 1024
const MAX_FILES = 10
/** Only messages this young are healed on load (the provider does not keep received mail forever). */
const HEAL_WINDOW_MS = 30 * 24 * 60 * 60 * 1000

/** A filename safe to use as a storage key segment and a download name. PURE. */
export function safeAttachmentName(raw: string | null | undefined, index: number): string {
  const base = (raw ?? '').normalize('NFKD').replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '_').replace(/^\.+/, '').slice(0, 120)
  return base || `attachment-${index + 1}`
}

/** Where one file lives in the bucket. PURE. */
export function attachmentStoragePath(conversationId: string, messageId: string, index: number, filename: string): string {
  return `conversations/${conversationId}/${messageId}/${index + 1}-${filename}`
}

/** Drop inline signature images (a Content-ID with inline disposition and no real filename is a logo,
 *  not something the sender attached) and cap the count. PURE. */
export function pickAttachments(list: ProviderAttachment[]): ProviderAttachment[] {
  return list
    .filter((a) => {
      if (!a || typeof a.download_url !== 'string' || !a.download_url) return false
      const inline = (a.content_disposition ?? '').toLowerCase().startsWith('inline')
      const isImage = (a.content_type ?? '').toLowerCase().startsWith('image/')
      // Small inline images are signature art; a large inline image is likely a pasted photo, keep it.
      if (inline && isImage && (a.size ?? 0) < 50 * 1024) return false
      return true
    })
    .slice(0, MAX_FILES)
}

/** The stored list on a message's metadata, validated. PURE. */
export function readStoredAttachments(metadata: Record<string, unknown> | null | undefined): StoredAttachment[] {
  const raw = metadata?.attachments
  if (!Array.isArray(raw)) return []
  const out: StoredAttachment[] = []
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue
    const o = r as Record<string, unknown>
    if (typeof o.path !== 'string' || typeof o.filename !== 'string') continue
    out.push({
      filename: o.filename,
      path: o.path,
      contentType: typeof o.contentType === 'string' ? o.contentType : null,
      size: typeof o.size === 'number' ? o.size : null,
    })
  }
  return out
}

/** List a received email's attachments from the provider. null = the provider did not answer (retry
 *  later); [] = it answered and there are none. */
async function listProviderAttachments(emailId: string): Promise<ProviderAttachment[] | null> {
  const key = process.env.RESEND_API_KEY
  if (!key || !emailId) return null
  try {
    const res = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}/attachments?limit=100`, {
      headers: { Authorization: `Bearer ${key}` },
      cache: 'no-store',
    })
    if (res.status === 404) return []
    if (!res.ok) {
      console.warn('[comms/attachments] list failed with status %d', res.status)
      return null
    }
    const body = (await res.json()) as { data?: ProviderAttachment[] }
    return Array.isArray(body?.data) ? body.data : []
  } catch (err) {
    console.warn('[comms/attachments] list threw:', err instanceof Error ? err.message.slice(0, 200) : 'error')
    return null
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AdminLike = { from: (t: string) => any; storage: { from: (b: string) => any } }

/**
 * Copy a received email's attachments into storage and record them on the message row. Returns the
 * stored list ([] when there were none), or null when the provider could not be reached (the row is
 * left unchecked so a later load retries). Never throws.
 */
export async function captureInboundAttachments(input: {
  emailId: string
  conversationId: string
  messageId: string
  metadata?: Record<string, unknown> | null
}): Promise<StoredAttachment[] | null> {
  try {
    const listed = await listProviderAttachments(input.emailId)
    if (listed === null) return null
    const admin = createAdminClient() as unknown as AdminLike
    const stored: StoredAttachment[] = []
    let total = 0
    const picked = pickAttachments(listed)
    for (let i = 0; i < picked.length; i++) {
      const a = picked[i]!
      if ((a.size ?? 0) > MAX_FILE_BYTES || total + (a.size ?? 0) > MAX_TOTAL_BYTES) continue
      const res = await fetch(a.download_url as string, { cache: 'no-store' })
      if (!res.ok) {
        console.warn('[comms/attachments] download failed with status %d', res.status)
        continue
      }
      const bytes = new Uint8Array(await res.arrayBuffer())
      if (bytes.byteLength > MAX_FILE_BYTES || total + bytes.byteLength > MAX_TOTAL_BYTES) continue
      const filename = safeAttachmentName(a.filename, i)
      const path = attachmentStoragePath(input.conversationId, input.messageId, i, filename)
      const contentType = a.content_type || 'application/octet-stream'
      const { error } = await admin.storage.from(ATTACHMENT_BUCKET).upload(path, bytes, { contentType, upsert: true })
      if (error) {
        console.warn('[comms/attachments] upload failed:', String(error.message ?? error).slice(0, 200))
        continue
      }
      total += bytes.byteLength
      stored.push({ filename: a.filename?.trim() || filename, contentType, size: bytes.byteLength, path })
    }
    // Re-read the metadata so a concurrent write (sender-mismatch flag, healed body) is not lost.
    const { data: row } = await admin.from('comms_messages').select('metadata').eq('id', input.messageId).maybeSingle()
    const current = ((row?.metadata as Record<string, unknown> | null) ?? input.metadata ?? {}) as Record<string, unknown>
    await admin
      .from('comms_messages')
      .update({
        metadata: {
          ...current,
          resend_email_id: input.emailId,
          attachments_checked: true,
          ...(stored.length ? { attachments: stored } : {}),
          ...(picked.length > stored.length ? { attachments_skipped: picked.length - stored.length } : {}),
        },
      })
      .eq('id', input.messageId)
    return stored
  } catch (err) {
    console.error('[comms/attachments] capture failed (non-fatal):', err instanceof Error ? err.message.slice(0, 200) : 'error')
    return null
  }
}

/** Signed links for stored attachments (private bucket). Fail-safe: [] on any error. */
export async function signAttachmentLinks(list: StoredAttachment[], expiresInSeconds = 6 * 60 * 60): Promise<AttachmentLink[]> {
  if (list.length === 0) return []
  try {
    const admin = createAdminClient() as unknown as AdminLike
    const out: AttachmentLink[] = []
    for (const a of list) {
      const { data } = await admin.storage
        .from(ATTACHMENT_BUCKET)
        .createSignedUrl(a.path, expiresInSeconds, { download: a.filename })
      if (data?.signedUrl) out.push({ filename: a.filename, contentType: a.contentType, size: a.size, url: data.signedUrl })
    }
    return out
  } catch {
    return []
  }
}

/** Email attachments for the forward to the agent: Resend fetches each file from a signed link, so the
 *  durable outbox carries a URL, never megabytes of base64. Links last 7 days to cover outbox retries. */
export async function forwardableAttachments(list: StoredAttachment[]): Promise<{ filename: string; path: string }[]> {
  const links = await signAttachmentLinks(list, 7 * 24 * 60 * 60)
  return links.map((l) => ({ filename: l.filename, path: l.url }))
}

/**
 * HEAL attachments for inbound emails recorded before capture existed (or whose capture failed). For
 * each unchecked inbound email message younger than the heal window: resolve its provider id (stored,
 * else a receiving-list match by Message-ID) and capture. Capped per call; returns message id → list.
 */
export async function healMissingAttachments(
  rows: {
    id: string
    conversationId: string
    direction: string
    channel: string | null
    createdAt: string
    externalMessageId?: string | null
    metadata?: Record<string, unknown> | null
  }[],
  findEmailId: (messageId: string) => Promise<string | null>,
  maxHeals = 3,
): Promise<Map<string, StoredAttachment[]>> {
  const healed = new Map<string, StoredAttachment[]>()
  const now = Date.now()
  const candidates = rows
    .filter(
      (r) =>
        r.direction === 'inbound' &&
        (r.channel ?? 'email') === 'email' &&
        r.metadata?.attachments_checked !== true &&
        now - Date.parse(r.createdAt) < HEAL_WINDOW_MS,
    )
    .slice(-maxHeals)
  for (const r of candidates) {
    const stored = typeof r.metadata?.resend_email_id === 'string' ? (r.metadata.resend_email_id as string) : null
    const emailId = stored ?? (r.externalMessageId ? await findEmailId(r.externalMessageId) : null)
    if (!emailId) continue
    const got = await captureInboundAttachments({ emailId, conversationId: r.conversationId, messageId: r.id, metadata: r.metadata })
    if (got && got.length) healed.set(r.id, got)
  }
  return healed
}
