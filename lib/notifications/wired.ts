// Which notification switches are WIRED to a reader.
//
// 🔴 TEN OF THE EIGHTEEN GRID SWITCHES WERE READ BY NOTHING (meta-scan B9 D1/D6 + B8 §5,
// 2026-09-04 — the SCAN-528 shape: written, displayed, enforced by nothing). Every switch persisted
// and rendered as saved, and the member had no way to tell which ones did anything:
//   • the five `inapp_*` switches other than `inapp_practice`: the 29 direct `notifications` inserts
//     across app/ + lib/ consult no preference, `shouldSend(…, 'inapp', …)` had zero call sites, and
//     the router (./router.ts) records the in-app channel as 'skipped' because no in-app outbox
//     handler exists yet;
//   • `mentions` and `comments` on every channel: no mention or reply email/push emitter exists
//     anywhere, and the three `type: 'mention'` in-app inserts check nothing — so the two rows read
//     as a live subscription (default ON) to mail that can never arrive;
//   • `email_practice`: the reminder cron reads `inapp_practice` and `push_practice` only.
//
// This map is the ONE declaration of which (category, channel) pairs a send site actually reads,
// and both preference surfaces (/settings#notifications and /manage-emails) render a switch ONLY
// for a wired pair; an unwired cell renders as a dash, and a topic with no wired cell earns no row.
// The stored columns stay: hiding a switch never discards a choice, and an emitter that ships later
// flips its pair here and the switch reappears in the same commit (the same shape as
// DIGEST_BATCHER_EXISTS in lib/notification-preferences.ts).
//
// It is held true by ./wired.test.ts, which walks app/ + lib/ + components/ for the real readers
// (gate calls, push sends, direct column reads, registry rows) and fails BOTH ways: a wired pair
// with no reader is a lying switch, a reader for a pair marked unwired is a hidden switch that
// should be back.
//
// A separate module, not lib/notification-preferences.ts, on purpose: the settings form is a client
// component, and the preferences module imports the admin Supabase client. Type imports only.

import type { NotificationCategory, NotificationChannel } from '@/lib/notification-preferences'

export const WIRED_PREFERENCE_CHANNELS: Record<NotificationCategory, readonly NotificationChannel[]> = {
  dispatches: ['email', 'push'],
  // The `event.notice` registry row (share, placement, host transfer, co-host invites) gates
  // in-app on inapp_events; email and push are read by the dispatch and reminder paths.
  events:     ['email', 'push', 'inapp'],
  // The `post.mention` registry row (feed @mentions) gates in-app on inapp_mentions, and the
  // `message.direct` row (EMAIL-055, a direct message) gates in-app, push and email.
  mentions:   ['email', 'push', 'inapp'],
  // In-app is read by the `community.joined` registry row (a new Circle member or Space follower, LIVE-2366).
  lifecycle:  ['email', 'push', 'inapp'],
  // The Guestbook sign notice (ADR-1279) reads inapp_comments directly and push_comments through
  // the registry row `guestbook.sign`. Email is read by the `item.comment` row: a reply in a thread
  // you follow, still unread after twenty minutes (EMAIL-191, behind COMMENT_REPLY_EMAIL_ENABLED).
  comments:   ['inapp', 'push', 'email'],
  // In-app + push are read by the practice.* registry rows (lib/practices/lifecycle.ts routes
  // them); email is not read anywhere.
  practice:   ['inapp', 'push'],
  // Read by the housing.match registry row (lib/notifications/registry.ts, ADR-1278): the router
  // gates email + push per member. No in-app outbox handler exists yet, so inapp stays unwired.
  matches:    ['email', 'push'],
}

/** True when a send site reads `<channel>_<category>` today, so a switch for it is honest. */
export function isPreferenceWired(channel: NotificationChannel, category: NotificationCategory): boolean {
  return WIRED_PREFERENCE_CHANNELS[category].includes(channel)
}

/** The categories that have at least one wired switch, i.e. the rows a preference grid shows. */
export function wiredCategories(categories: readonly NotificationCategory[]): NotificationCategory[] {
  return categories.filter((category) => WIRED_PREFERENCE_CHANNELS[category].length > 0)
}
