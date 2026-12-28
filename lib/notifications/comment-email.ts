import { envFlag } from '@/lib/env/string'

// THE REPLY EMAIL SWITCH (EMAIL-191). A plain word in a thread you follow (item.comment) used to stop
// at the push; with this switch on it climbs one more rung, like a tag does: if it is still unread
// after twenty minutes, one email for that thread per half hour, gated by the member's own Comments
// email switch (email_comments). Off by default. Activation gate: docs/RUNBOOKS.md.
export function commentReplyEmailEnabled(): boolean {
  return envFlag('COMMENT_REPLY_EMAIL_ENABLED')
}
