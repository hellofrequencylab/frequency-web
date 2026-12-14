// THE DASHBOARD CARD CATALOG (LIVE-3730, owner 2026-12-14: "I want to create dashboards for different roles").
// Every card a role dashboard on console Today can hold, by key. PURE and client-safe: this file names and
// gates the cards; each card's panel lives in components/dashboards/cards/ under the same key.
//
// TO ADD A CARD: add a def here, add its panel to CARD_PANELS (components/dashboards/cards/index.tsx), and
// it shows in the card picker on /admin/dashboards. No database change: a dashboard stores card keys, and a
// key that no longer exists is dropped when read.

import type { Access, StaffDomain } from '@/lib/core/staff-roles'

/** Where a card sits in the picker. */
type CardShelf = 'everyone' | 'critical' | 'operations' | 'money'

export interface DashboardCardDef {
  key: string
  label: string
  /** One line for the picker: what the card answers. */
  desc: string
  shelf: CardShelf
  /** Who may see the card's data. Unset: anyone who can open console Today. 'janitor': the Executive Admin
   *  only. A staff domain: that domain at that level (Owner and Admin span every domain). */
  need?: 'janitor' | { domain: StaffDomain; level: Access }
  /** Columns on a wide screen (1 to 3). */
  span?: 1 | 2 | 3
}

export const CARD_SHELVES: ReadonlyArray<{ key: CardShelf; label: string }> = [
  { key: 'everyone', label: 'Everyday' },
  { key: 'critical', label: 'Critical' },
  { key: 'operations', label: 'Operations' },
  { key: 'money', label: 'Money' },
]

export const DASHBOARD_CARDS: readonly DashboardCardDef[] = [
  // Everyday
  { key: 'week-events', label: 'This week', desc: 'Events in the next seven days and their RSVPs.', shelf: 'everyone', span: 2 },
  { key: 'signups', label: 'New people', desc: 'Accounts made in the last seven days against the week before.', shelf: 'everyone' },
  { key: 'activity', label: 'Latest activity', desc: 'Sales, new content and new people from the last day.', shelf: 'everyone', span: 2 },
  { key: 'messages', label: 'Unread', desc: 'Your unread notifications and mentions.', shelf: 'everyone' },
  { key: 'my-onboarding', label: 'Your onboarding', desc: 'Your next onboarding task. Shows only while you are in your core tracks or layers.', shelf: 'everyone', span: 2 },
  // Critical
  { key: 'site-watch', label: 'Site Watch', desc: 'Open findings, worst first: traffic, search, speed, email, payments and crons.', shelf: 'critical', span: 2 },
  { key: 'payments-trouble', label: 'Payment trouble', desc: 'Failed payments and disputes in the last seven days.', shelf: 'critical', need: { domain: 'finance', level: 'read' } },
  { key: 'support-queue', label: 'Support queue', desc: 'Open tickets and the oldest one waiting.', shelf: 'critical', need: { domain: 'members', level: 'read' } },
  { key: 'reports-queue', label: 'Reports', desc: 'Member reports waiting for a moderator.', shelf: 'critical', need: { domain: 'community', level: 'write' } },
  { key: 'email-health', label: 'Email health', desc: 'Emails held by the email check, bounces and complaints this week.', shelf: 'critical', need: { domain: 'marketing', level: 'read' } },
  { key: 'onboarding-stuck', label: 'Team onboarding', desc: 'Anyone with an open onboarding task and no check-off for three days or more.', shelf: 'critical', need: 'janitor', span: 2 },
  // Operations
  { key: 'coo-scoreboard', label: 'Year-one scoreboard', desc: 'The COO year-one outcomes against their targets.', shelf: 'operations', span: 3 },
  { key: 'host-health', label: 'Hosts and RSVPs', desc: 'Upcoming events with no RSVPs, by host.', shelf: 'operations', span: 2 },
  { key: 'deals', label: 'Deals', desc: 'Open deals by stage and follow-ups due.', shelf: 'operations', need: { domain: 'marketing', level: 'read' } },
  { key: 'new-spaces', label: 'New Spaces', desc: 'Spaces made in the last 30 days and which have no event yet.', shelf: 'operations' },
  // Money
  { key: 'sales', label: 'Sales', desc: 'Paid shop orders today, in the last 7 days and in the last 30 days.', shelf: 'money', need: { domain: 'finance', level: 'read' } },
]

const BY_KEY = new Map(DASHBOARD_CARDS.map((c) => [c.key, c]))

export function cardDef(key: string): DashboardCardDef | undefined {
  return BY_KEY.get(key)
}
