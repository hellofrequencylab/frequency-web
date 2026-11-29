// THE QUICK BUILDER DRAFT REMINDERS (SCAN-1368): the three short notes a person gets after they ask for the sign-in
// link on one of the four quick builders and never open it, one hour, one day and three days after the save. PURE, so
// the test and the cron build the same payload. When one is owed is the Create a Space rule
// (lib/create-space/draft-recovery.ts, the same 1h, 1d, 3d, 8am to 8pm local, at most three); who it goes to is
// draft-recovery-io.ts. This file only says it.
//
// VOICE (docs/CONTENT-VOICE.md): plain and warm, no guilt, no hard claims, no em dashes. The only specifics are what
// the draft holds (the name they typed) and the builder's own name. One button per email, to the finish route.
// A draft has no account, so the footer carries the draft's own unsubscribe link (/unsubscribe?d=, the same door a Create a Space draft link uses).

import { emailButton, emailShell, escapeHtml, EMAIL_H1, EMAIL_MUTED, EMAIL_P, type EmailPayload } from '@/lib/email'
import { palette } from '@/lib/theme/palette'
import type { DraftReminderKind } from '@/lib/create-space/draft-recovery'
import type { FeatureId } from './catalog'

interface FeatureReminderParts {
  kind: DraftReminderKind
  to: string
  feature: FeatureId
  /** What the finished thing is called (catalog `made`: Spotlight, Space, website, first email). */
  made: string
  /** The name they typed, or null. */
  name: string | null
  /** The finish route, /finish/<feature>: sign in with the same address and the draft is saved. */
  finishUrl: string
  unsubscribeUrl: string
}

interface Copy {
  subject: (p: FeatureReminderParts) => string
  preheader: string
  heading: (p: FeatureReminderParts) => string
  lead: (p: FeatureReminderParts) => string[]
  cta: (p: FeatureReminderParts) => string
}

const your = (p: FeatureReminderParts) => (p.name ? p.name : `Your ${p.made}`)

const COPY: Record<DraftReminderKind, Copy> = {
  draft_1h: {
    subject: (p) => `${your(p)} is saved`,
    preheader: 'One click and it is yours.',
    heading: (p) => `${your(p)} is saved.`,
    lead: (p) => [
      `You built your ${p.made} and we kept it for you. Nobody can see it until you finish.`,
      'Open the link below and sign in with this email address. It is saved to your account in one step.',
    ],
    cta: () => 'Finish it',
  },
  draft_1d: {
    subject: (p) => `Your ${p.made} is still waiting`,
    preheader: 'Everything you typed is still there.',
    heading: (p) => `Your ${p.made} is still here.`,
    lead: () => [
      'Everything you typed is still there. It takes one click to keep it.',
      'Change anything you like later. Nothing is locked in.',
    ],
    cta: () => 'Pick up where I left off',
  },
  draft_3d: {
    subject: (p) => `Still want your ${p.made}?`,
    preheader: 'This is the last note.',
    heading: (p) => `Still want your ${p.made}?`,
    lead: () => [
      'It is saved for a few more weeks, then we clear it.',
      'This is the last note we will send about it. If now is not the time, that is completely fine.',
    ],
    cta: () => 'Keep it',
  },
}

export function buildFeatureReminderEmail(parts: FeatureReminderParts): EmailPayload {
  const c = COPY[parts.kind]
  const why = 'You are getting this because you started building on Frequency. We send at most three of these, then we stop.'
  const p = (s: string) => `<p data-fq="fq-p" style="${EMAIL_P}color:${palette.text};">${escapeHtml(s)}</p>`
  const footer = `${escapeHtml(why)} <a href="${escapeHtml(parts.unsubscribeUrl)}" style="color:${EMAIL_MUTED};">Turn these off</a>.`
  const html = emailShell(
    [
      `<h1 data-fq="fq-h1" style="${EMAIL_H1}">${escapeHtml(c.heading(parts))}</h1>`,
      p('Hi,'),
      ...c.lead(parts).map(p),
      emailButton(escapeHtml(c.cta(parts)), parts.finishUrl),
    ].join('\n'),
    { text: footer, unsubscribe: false },
    { preheader: c.preheader, title: c.subject(parts) },
  )
  const text = [
    c.heading(parts),
    '',
    'Hi,',
    '',
    ...c.lead(parts).flatMap((s) => [s, '']),
    `${c.cta(parts)}: ${parts.finishUrl}`,
    '',
    why,
    `Turn these emails off: ${parts.unsubscribeUrl}`,
  ].join('\n')
  return { to: parts.to, subject: c.subject(parts), html, text }
}
