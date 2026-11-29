import { describe, expect, it } from 'vitest'
import { DRAFT_REMINDER_KINDS } from '@/lib/create-space/draft-recovery'
import { DRAFT_EMAIL_BANNED_WORDS } from '@/lib/create-space/draft-recovery-email'
import { LIFECYCLE_EMAILS } from '@/lib/lifecycle/registry'
import { FEATURES } from './catalog'
import { buildFeatureReminderEmail } from './draft-reminder-email'

// SCAN-1368: the three quick builder notes, one per kind, for every builder.

const base = { to: 'a@b.co', finishUrl: 'https://frequencylocal.com/finish/spotlight', unsubscribeUrl: 'https://frequencylocal.com/unsubscribe?d=x' }

describe('the quick builder draft reminders', () => {
  it('say each builder by its own name, with one button to the finish route and a way to turn them off', () => {
    for (const f of FEATURES) {
      for (const kind of DRAFT_REMINDER_KINDS) {
        const e = buildFeatureReminderEmail({ ...base, kind, feature: f.id, made: f.made, name: null })
        expect(e.subject, `${f.id} ${kind}`).toContain(kind === 'draft_1h' ? `Your ${f.made}` : f.made)
        expect(e.html).toContain(base.finishUrl)
        expect(e.html).toContain(base.unsubscribeUrl)
        expect(e.text).toContain(`Turn these emails off: ${base.unsubscribeUrl}`)
        const words = `${e.subject} ${e.text}`
        expect(words).not.toMatch(/[–—]/)
        for (const w of DRAFT_EMAIL_BANNED_WORDS) expect(words.toLowerCase(), w).not.toMatch(new RegExp(`\\b${w}\\b`))
      }
    }
  })

  it('use the name the visitor typed, escaped', () => {
    const e = buildFeatureReminderEmail({ ...base, kind: 'draft_1h', feature: 'space', made: 'Space', name: 'Tide <Club>' })
    expect(e.subject).toBe('Tide <Club> is saved')
    expect(e.html).toContain('Tide &lt;Club&gt;')
    expect(e.html).not.toContain('<Club>')
  })

  it('are a registered lifecycle kind, so the cross-email cap ranks them', () => {
    expect(LIFECYCLE_EMAILS.find((e) => e.kind === 'feature_draft')?.file).toBe('lib/feature-builder/draft-reminder-email.ts')
  })
})
