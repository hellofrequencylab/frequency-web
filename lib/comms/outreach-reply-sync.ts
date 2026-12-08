// OUTREACH REPLY SYNC (EMAIL-108). Server-only. Founder cold outreach goes out from Google Workspace inboxes
// (EMAIL-107) with no signed Reply-To, so a reply lands in that inbox, not at the Resend inbound webhook. The
// outreach-replies cron runs this every 15 minutes: per active inbox, read the INBOX messages added since the
// inbox's history cursor (Gmail history API; a missing or expired cursor falls back to a two-day search), and
// for each one that answers a thread we sent:
//
//   - a person writing back is recorded into the same conversation the reply bridge uses
//     (lib/comms/inbound.ts recordConversationReply: deduped on Message-ID, reopens the thread, stops every
//     drip writing to this person, notifies the agent, runs the email bridge), and the person's creator Deal
//     moves forward to Contacted if it was still behind it (never back);
//   - a permanent bounce (mailer-daemon, 5.x.x) adds the address to the global suppression list, which stops
//     their drips too; a try-again bounce changes nothing;
//   - auto-replies and out-of-office notes are skipped (the RFC 3834 loop guard the webhook uses).
//
// Mail that answers nothing we sent is left alone in the inbox for a person to read. The cursor moves only
// past history records that were fully handled, so a failure re-reads them next run and the Message-ID
// dedupe absorbs the repeat.

import {
  getGmailHistoryId,
  getGmailMessage,
  listGmailHistory,
  searchGmailMessageIds,
} from '@/lib/comms/gmail-api'
import {
  findOutreachConversationId,
  listOutreachMailboxes,
  OUTREACH_BOUNCE_EVENT,
  pauseOutreachMailbox,
  readOutreachMailboxHealth,
  saveOutreachMailboxCursor,
  type OutreachMailboxRow,
} from '@/lib/comms/outreach-mailboxes'
import {
  gmailHeader,
  gmailPlainText,
  headerAddress,
  isBounceMessage,
  isPermanentBounce,
  OUTREACH_HEALTH_WINDOW_DAYS,
  outreachMailboxUnhealthy,
  replyTargets,
} from '@/lib/comms/outreach-gmail-core'
import { getConversationById } from '@/lib/comms/conversations'
import { isAutomatedMessage, recordConversationReply, synthesizeInboundMessageId, type ParsedInboundMessage } from '@/lib/comms/inbound'

/** The search the sync falls back to when it has no usable cursor. */
const OUTREACH_FALLBACK_QUERY = 'in:inbox -from:me newer_than:2d'

interface OutreachSyncCounts {
  mailboxes: number
  read: number
  recorded: number
  duplicate: number
  bounced: number
  skipped: number
  errored: number
  /** EMAIL-109: inboxes this run stopped because their bounces crossed the line. */
  paused: number
}

type Outcome = 'recorded' | 'duplicate' | 'bounced' | 'skipped' | 'error'

/** True when a bounce notice names `target`: exactly among X-Failed-Recipients when that header is present,
 *  else as a whole address in the notice text (so `ob@x.com` is not found inside `bob@x.com`). */
function bounceNames(failedHeader: string | null, text: string, target: string): boolean {
  if (failedHeader) return failedHeader.split(',').map((a) => headerAddress(a)).includes(target)
  const esc = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^a-z0-9._%+-])${esc}($|[^a-z0-9-])`, 'i').test(text)
}

/** Auto-replies the RFC 3834 headers miss: the X-Autoreply / X-Autorespond headers some servers set, and an
 *  out-of-office subject. Such mail stays in the inbox for a person and never counts as a reply (a vacation
 *  note must not stop the drip or move the Deal). */
function looksLikeAutoReply(payload: Parameters<typeof gmailHeader>[0], subject: string | null): boolean {
  if (gmailHeader(payload, 'X-Autoreply') || gmailHeader(payload, 'X-Autorespond')) return true
  return /^\s*(auto(matic)?[\s-]*(reply|response)|autoreply|out of (the )?office|ooo\b|abwesenheit|automatische antwort|r[ée]ponse automatique|respuesta autom[áa]tica)/i.test(
    subject ?? '',
  )
}

/** Handle one Gmail message from `mailbox`. Never throws. */
async function handleMessage(mailbox: OutreachMailboxRow, id: string): Promise<Outcome> {
  try {
    const msg = await getGmailMessage(mailbox.address, id)
    if (msg === 'gone') return 'skipped'
    if (!msg) return 'error'
    if (msg.labelIds.includes('SENT') || msg.labelIds.includes('DRAFT')) return 'skipped'
    const from = headerAddress(gmailHeader(msg.payload, 'From'))
    if (!from || from === mailbox.address.toLowerCase()) return 'skipped'

    const convId = await findOutreachConversationId({ mailbox: mailbox.address, threadId: msg.threadId, replyTo: replyTargets(msg.payload) })
    if (!convId) return 'skipped'
    const conv = await getConversationById(convId)
    if (!conv) return 'skipped'

    const subject = gmailHeader(msg.payload, 'Subject')
    const text = gmailPlainText(msg.payload)

    if (isBounceMessage(msg.payload)) {
      if (!isPermanentBounce(`${subject ?? ''}\n${text}`)) return 'skipped'
      // Only the address this thread wrote to, and only when the notice names it: X-Failed-Recipients when
      // present (exact addresses), else the notice text. A notice about anyone else (a Cc, a forward) or a
      // forged one cannot suppress the thread's person.
      const target = (conv.externalEmail ?? '').trim().toLowerCase()
      if (!target || !bounceNames(gmailHeader(msg.payload, 'X-Failed-Recipients'), text, target)) return 'skipped'
      const { suppress, recordEmailEvent } = await import('@/lib/suppression')
      await suppress(target, 'hard_bounce')
      // EMAIL-109: count it against the inbox that sent, so an inbox bouncing too much pauses itself. A
      // failed write never undoes the suppression above; it only means this bounce is not counted.
      try {
        await recordEmailEvent({ email: target, eventType: OUTREACH_BOUNCE_EVENT, providerId: msg.id, payload: { outreach_mailbox: mailbox.address.toLowerCase() } })
      } catch (err) {
        console.warn('[outreach-replies] bounce event not recorded', { mailbox: mailbox.address, error: err instanceof Error ? err.message : String(err) })
      }
      return 'bounced'
    }

    const references = replyTargets(msg.payload)
    const parsed: ParsedInboundMessage = {
      from,
      recipients: [mailbox.address.toLowerCase()],
      subject,
      text: text || null,
      messageId: gmailHeader(msg.payload, 'Message-ID') ?? synthesizeInboundMessageId(from, subject, `${msg.id}\n${text}`),
      inReplyTo: gmailHeader(msg.payload, 'In-Reply-To'),
      referencesIds: references.length ? references : null,
      autoSubmitted: gmailHeader(msg.payload, 'Auto-Submitted')?.toLowerCase() ?? null,
      precedence: gmailHeader(msg.payload, 'Precedence')?.toLowerCase() ?? null,
    }
    if (isAutomatedMessage(parsed) || looksLikeAutoReply(msg.payload, subject)) return 'skipped'

    const res = await recordConversationReply(conv, parsed)
    if (res.status === 'duplicate') return 'duplicate'
    if (res.status !== 'recorded') return 'error'
    // A reply is the first touch landing: the person's open creator Deal moves forward to Contacted (never
    // back, and a no-op outside the root Space), the same move a sent founder note makes.
    if (conv.contactId) {
      const { creatorDealTouched } = await import('@/lib/crm/creator-deal')
      await creatorDealTouched(conv.contactId, 'contacted')
    }
    return 'recorded'
  } catch (err) {
    console.warn('[outreach-replies] message failed', { mailbox: mailbox.address, error: err instanceof Error ? err.message : String(err) })
    return 'error'
  }
}

/**
 * Sync one inbox, handling at most `maxMessages` messages and stopping when `outOfTime()` says so. Returns the
 * per-message outcomes. The cursor moves past a history record only when every message in it was handled
 * without error.
 */
async function syncMailbox(mailbox: OutreachMailboxRow, maxMessages: number, outOfTime: () => boolean): Promise<Outcome[]> {
  const out: Outcome[] = []
  const seen = new Set<string>()
  const handle = async (id: string): Promise<Outcome> => {
    if (seen.has(id)) return 'duplicate'
    seen.add(id)
    const o = await handleMessage(mailbox, id)
    out.push(o)
    return o
  }

  // No cursor yet, or Google expired it: search the last two days, then start the cursor at now.
  const fallback = async () => {
    const start = await getGmailHistoryId(mailbox.address)
    const ids = (await searchGmailMessageIds(mailbox.address, OUTREACH_FALLBACK_QUERY, maxMessages)) ?? []
    let clean = true
    for (const id of ids) {
      if (out.length >= maxMessages || outOfTime()) { clean = false; break }
      if ((await handle(id)) === 'error') clean = false
    }
    // Start the cursor only after a clean pass; otherwise the next run searches again (dedupe absorbs it).
    await saveOutreachMailboxCursor(mailbox.id, clean ? start : null)
  }

  if (!mailbox.last_history_id) {
    await fallback()
    return out
  }

  // The cursor moves past a record only while every record before it was handled. A record that errors
  // BLOCKS the cursor there, but the records after it are still handled this run, so one message Gmail or the
  // database keeps refusing never holds up every reply behind it (the next run re-reads from the block and the
  // Message-ID dedupe absorbs the repeats).
  let cursor: string | null = null
  let blocked = false
  let pageToken: string | null = null
  let finished = false
  pages: for (let page = 0; page < 10; page++) {
    const res = await listGmailHistory(mailbox.address, mailbox.last_history_id, pageToken)
    if (res === 'expired') {
      await fallback()
      return out
    }
    if (!res) break
    for (const rec of res.records) {
      let ok = true
      for (const id of rec.messageIds) {
        if (out.length >= maxMessages || outOfTime()) break pages
        if ((await handle(id)) === 'error') ok = false
      }
      if (!ok) blocked = true
      if (blocked) continue
      if (rec.id) cursor = rec.id
    }
    if (!res.nextPageToken) {
      if (!blocked) cursor = res.historyId ?? cursor
      finished = true
      break
    }
    pageToken = res.nextPageToken
  }
  await saveOutreachMailboxCursor(mailbox.id, cursor)
  if (blocked) console.warn('[outreach-replies] a message could not be handled; the cursor waits before it', { mailbox: mailbox.address })
  else if (!finished) console.info('[outreach-replies] mailbox has more history; the next run continues', { mailbox: mailbox.address })
  return out
}

/** EMAIL-109: after an inbox took a bounce, read its last OUTREACH_HEALTH_WINDOW_DAYS days and stop it when
 *  the bounces cross the line. Loud on purpose: a paused inbox is outreach that stopped. True when paused. */
async function pauseIfUnhealthy(mailbox: OutreachMailboxRow): Promise<boolean> {
  const since = new Date(Date.now() - OUTREACH_HEALTH_WINDOW_DAYS * 86_400_000).toISOString()
  const health = await readOutreachMailboxHealth(mailbox.address, since)
  if (!health || !outreachMailboxUnhealthy(health)) return false
  const paused = await pauseOutreachMailbox(mailbox.id)
  if (paused) console.error('[outreach-replies] inbox paused: too many bounces', { mailbox: mailbox.address, ...health })
  return paused
}

/** Sync every active outreach inbox. `maxMessages` bounds the whole run; `outOfTime` is the cron's clock.
 *  Null when the inbox list cannot be read. */
export async function syncOutreachReplies(maxMessages: number, outOfTime: () => boolean): Promise<OutreachSyncCounts | null> {
  const mailboxes = await listOutreachMailboxes({ activeOnly: true })
  if (!mailboxes) return null
  const counts: OutreachSyncCounts = { mailboxes: mailboxes.length, read: 0, recorded: 0, duplicate: 0, bounced: 0, skipped: 0, errored: 0, paused: 0 }
  for (const mb of mailboxes) {
    const left = maxMessages - counts.read
    if (left <= 0 || outOfTime()) break
    const outcomes = await syncMailbox(mb, left, outOfTime)
    counts.read += outcomes.length
    for (const o of outcomes) {
      if (o === 'recorded') counts.recorded++
      else if (o === 'duplicate') counts.duplicate++
      else if (o === 'bounced') counts.bounced++
      else if (o === 'skipped') counts.skipped++
      else counts.errored++
    }
    if (outcomes.includes('bounced') && (await pauseIfUnhealthy(mb))) counts.paused++
  }
  return counts
}
