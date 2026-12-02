// LIVE-2930 (owner 2026-12-02, creator outreach inside Frequency): a Space drip sequence can run in PERSONAL
// mode, one to one from a person through the Space conversation path at the transactional consent bar,
// from the separate outreach subdomain (OUTREACH_FROM_DOMAIN, fail closed), Tue to Thu 8 to 10am Pacific,
// at most 30 a Space a day, every email ending with the postal line and a "no thanks" line; and any drip
// stops on a reply, a booking, a claim, an unsubscribe or a bounce. Fails on the tree before: no mode
// column, the runner sent every step through the campaign seam at the marketing bar, and nothing stopped
// an enrollment from outside the runner.
import { readFileSync, readdirSync } from 'node:fs'

const bad = []
const read = (f) => {
  try {
    return readFileSync(f, 'utf8')
  } catch {
    bad.push(`cannot read ${f}`)
    return ''
  }
}
const need = (cond, msg) => {
  if (!cond) bad.push(msg)
}

// 1. The migration: additive columns on the three drip tables, the cap ceiling at 30.
const mig = readdirSync('supabase/migrations').find((f) => /_space_drip_personal_mode\.sql$/.test(f))
need(!!mig, 'no space_drip_personal_mode migration')
const sql = mig ? read(`supabase/migrations/${mig}`) : ''
for (const col of ['mode text not null default', 'from_name text', 'daily_cap int', 'reply_in_thread boolean', 'conversation_id uuid', 'stop_reason text', 'personal_line text', "context jsonb not null default '{}'"]) {
  need(sql.includes(col), `migration does not add ${col}`)
}
need(/mode in \('marketing', 'personal'\)/.test(sql), 'migration does not check the mode values')
need(/daily_cap <= 30/.test(sql), 'migration does not cap daily_cap at 30')

// 2. The pure rules.
const personal = read('lib/spaces/drip-personal.ts')
need(/const ZONE = HOME_TZ\b/.test(personal) && /HOME_TZ = 'America\/Los_Angeles'/.test(read('lib/time/home-zone.ts')), 'the send window is not Pacific')
need(/WINDOW_DAYS = new Set\(\[2, 3, 4\]\)/.test(personal), 'the send window is not Tue to Thu')
need(/WINDOW_START_HOUR = 8\b/.test(personal) && /WINDOW_END_HOUR = 10\b/.test(personal), 'the send window is not 8 to 10am')
need(/PERSONAL_DAILY_CAP_DEFAULT = 30\b/.test(personal) && /PERSONAL_DAILY_CAP_MAX = 30\b/.test(personal), 'the daily cap is not 30')
need(personal.includes('PLATFORM_POSTAL_LINE') && personal.includes('Not for you? Reply "no thanks" and I won\\\'t write again.'), 'the personal footer is missing the postal line or the no thanks line')
need(/export function outreachFromAddress[\s\S]*?if \(!v\) return null/.test(personal), 'the outreach From does not fail closed when unset')

// 3. The runner sends personal steps through the conversation path, transactional bar, outreach domain.
const runner = read('lib/spaces/drip-runner.ts')
need(runner.includes("seqMode.mode === 'personal'"), 'the runner has no personal branch')
need(runner.includes("canEmailContact(email, 'transactional', spaceId)"), 'personal sends do not use the transactional consent bar')
need(runner.includes('startConversationMessage(') && runner.includes('plain: true'), 'personal sends do not go through the conversation path as plain notes')
need(runner.includes("envStringOrNull('OUTREACH_FROM_DOMAIN')"), 'personal sends do not read OUTREACH_FROM_DOMAIN')
need(/if \(!outreachAddress\)[\s\S]{0,200}kind: 'wait'/.test(runner), 'an unset outreach domain does not hold personal steps')
need(runner.includes('inPersonalSendWindow(now)') && runner.includes('personalCapRemaining('), 'personal sends skip the window or the cap')
need(runner.includes('step.reply_in_thread && row.conversation_id'), 'reply_in_thread steps do not answer in the stored conversation')
need(runner.includes('conversation_id: started.conversationId'), 'the enrollment does not keep its conversation')
need(/\.eq\('id', id\)\s*\.eq\('status', 'sending'\)/.test(runner), "advance does not guard on 'sending' (a stop could be undone)")
const compose = read('lib/comms/conversation-compose.ts')
need(/plain\?: boolean/.test(compose) && /!input\.plain\)/.test(compose), 'compose has no plain, unbatched mode')
need(compose.includes("'In-Reply-To': input.thread.inReplyTo"), 'compose cannot reply in a thread')

// 4. Stop rules: one helper, called from reply, booking, claim and suppression seams.
const enroll = read('lib/spaces/drip-enroll.ts')
need(/export async function stopDripEnrollments/.test(enroll), 'no stopDripEnrollments helper')
need(/stop_reason: target\.reason/.test(enroll), 'stops do not record a reason')
need(/stopDripEnrollments\([\s\S]{0,300}reason: 'replied'/.test(read('lib/comms/inbound.ts')), 'an inbound reply does not stop the drip')
need(/stopDripEnrollments\([\s\S]{0,300}reason: 'booked'/.test(read('lib/spaces/booking.ts')), 'a booking does not stop the drip')
const deal = read('lib/crm/creator-deal.ts')
need(/reason: 'booked'/.test(deal) && /reason: 'claimed'/.test(deal), 'a creator call booking or an event claim does not stop the drip')
need(/stopDripsForSuppression\(addr, reason, spaceId\)/.test(read('lib/suppression.ts')), 'an unsubscribe or bounce does not stop the drip')

// 5. The surface and the switch.
const panel = read('components/spaces/automation/sequences-panel.tsx')
need(panel.includes('Personal (one-to-one, from a person)') && panel.includes("from '@/components/ui/select'"), 'the sequences panel cannot pick personal mode')
need(!/<select\b/.test(panel), 'the sequences panel uses a raw select')
need(/updateSpaceSequenceSettings/.test(read('lib/spaces/automation-actions.ts')), 'a sequence mode cannot be edited')
need(/^OUTREACH_FROM_DOMAIN=$/m.test(read('.env.example')), 'OUTREACH_FROM_DOMAIN is not listed blank in .env.example')

if (bad.length) {
  console.error(`LIVE-2930 FAIL (${bad.length}):\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-2930 ok: personal drip sequences send one to one from the outreach domain, in the window, under the cap, and stop on reply, booking, claim or opt-out.')
