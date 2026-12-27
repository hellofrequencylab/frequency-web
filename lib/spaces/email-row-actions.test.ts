import { describe, expect, it } from 'vitest'
import { buildEmailRows, emailRowActions, EMAIL_ROW_ACTION_LABEL } from './email-list-core'

describe('the Emails row menu (EMAIL-157)', () => {
  const at = '2026-12-20T16:00:00Z'
  const rows = buildEmailRows(
    'cedar',
    [
      { id: 'd', subject: 'Draft one', status: 'draft', recipientCount: 0, scheduledFor: null, sentAt: null, createdAt: at },
      { id: 's', subject: 'Later', status: 'scheduled', recipientCount: 0, scheduledFor: at, sentAt: null, createdAt: at },
      { id: 'x', subject: 'Gone', status: 'sent', recipientCount: 9, scheduledFor: null, sentAt: at, createdAt: at },
      { id: 'f', subject: 'Broken', status: 'failed', recipientCount: 0, scheduledFor: null, sentAt: null, createdAt: at },
      { id: 'g', subject: 'Going', status: 'sending', recipientCount: 0, scheduledFor: null, sentAt: null, createdAt: at },
    ],
    [{ id: 'q', name: 'Welcome', enabled: true, steps: [{ id: 'st', order: 1, subject: 'Hi', enabled: true }] }],
    new Map(),
    null,
  )
  const menu = (key: string) => emailRowActions(rows.find((r) => r.key === key)!).map((a) => EMAIL_ROW_ACTION_LABEL[a])

  it('offers results and a copy for a sent email', () => {
    expect(menu('c-x')).toEqual(['See results', 'Duplicate'])
  })

  it('lets a scheduled email go back to drafts', () => {
    expect(menu('c-s')).toEqual(['Duplicate', 'Move to drafts'])
  })

  it('only lets a draft or a failed send be deleted', () => {
    expect(menu('c-d')).toEqual(['Duplicate', 'Delete'])
    expect(menu('c-f')).toEqual(['Duplicate', 'Delete'])
    expect(menu('c-g')).toEqual(['Duplicate'])
  })

  it('gives a sequence email no menu here', () => {
    expect(rows.find((r) => r.key === 's-st')?.campaignId).toBeNull()
    expect(menu('s-st')).toEqual([])
  })
})
