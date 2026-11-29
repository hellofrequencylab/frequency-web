import { redirect } from 'next/navigation'

// /notifications folded into /inbox (SCAN-1348, owner ruling 2026-11-25: One Inbox). Both pages listed
// the same notices; the Inbox sorts them, snoozes them and now carries "Mark all as read". The address
// stays answered because old push notices, emails and bookmarks still point here.
export default function NotificationsPage() {
  redirect('/inbox')
}
