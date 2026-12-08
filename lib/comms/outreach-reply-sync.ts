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
  saveOutreachMailboxCursor,
  type OutreachMailboxRow,
} from '@/lib/comms/outreach-mailboxes'
import {
  gmailHeader,
  gmailPlainText,
  headerAddress,
  isBounceMessage,
  isPermanentBounce,
  replyTargets,
} from '@/lib/comms/outreach-gmail-core'
import { getConversationById } from '@/lib/comms/conversations'
import { isAutomatedMessage, recordConversationReply, synthesizeInboundMessageId, type ParsedInboundMessage } from '@/lib/comms/inbound'

/** The search the sync falls back to when it has no usable cursor. */
export const OUTREACH_FALLBACK_QUERY = 'in:inbox -from:me newer_than:2d'

export interface OutreachSyncCounts {
  mailboxes: number
  read: number
  recorded: number
  duplicate: number
  bounced: number
  skipped: number
  errored: number
}

type Outcome = 'recorded' | 'duplicate' | 'bounced' | 'skipped' | 'error'

/** Handle one Gmail message from `mailbox`. Never throws. */
async function handleMessage(mailbox: OutreachMailboxRow, id: string): Promise<Outcome> {
  try {
    const msg = await getGmailMessage(mailbox.address, id)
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
      // Only the address this thread wrote to: a forged notice cannot suppress someone else.
      const target = (conv.externalEmail ?? '').trim().toLowerCase()
      const failed = (gmailHeader(msg.payload, 'X-Failed-Recipients') ?? '').toLowerCase()
      if (!target || (failed && !failed.includes(target))) return 'skipped'
      const { suppress } = await import('@/lib/suppression')
      await suppress(target, 'hard_bounce')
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
    if (isAutomatedMessage(parsed)) return 'skipped'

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

  let cursor: string | null = null
  let pageToken: string | null = null
  let finished = false
  for (let page = 0; page < 10; page++) {
    const res = await listGmailHistory(mailbox.address, mailbox.last_history_id, pageToken)
    if (res === 'expired') {
      await fallback()
      return out
    }
    if (!res) break
    let stopped = false
    for (const rec of res.records) {
      let ok = true
      for (const id of rec.messageIds) {
        if (out.length >= maxMessages || outOfTime()) { stopped = true; break }
        if ((await handle(id)) === 'error') ok = false
      }
      if (stopped || !ok) { stopped = true; break }
      if (rec.id) cursor = rec.id
    }
    if (stopped) break
    if (!res.nextPageToken) {
      cursor = res.historyId ?? cursor
      finished = true
      break
    }
    pageToken = res.nextPageToken
  }
  await saveOutreachMailboxCursor(mailbox.id, cursor)
  if (!finished) console.info('[outreach-replies] mailbox has more history; the next run continues', { mailbox: mailbox.address })
  return out
}

/** Sync every active outreach inbox. `maxMessages` bounds the whole run; `outOfTime` is the cron's clock.
 *  Null when the inbox list cannot be read. */
export async function syncOutreachReplies(maxMessages: number, outOfTime: () => boolean): Promise<OutreachSyncCounts | null> {
  const mailboxes = await listOutreachMailboxes({ activeOnly: true })
  if (!mailboxes) return null
  const counts: OutreachSyncCounts = { mailboxes: mailboxes.length, read: 0, recorded: 0, duplicate: 0, bounced: 0, skipped: 0, errored: 0 }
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
  }
  return counts
}
