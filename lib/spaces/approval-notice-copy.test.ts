import { describe, expect, it } from 'vitest'
import { approvalBellBody, approvalNoticeCopy, cleanSubject } from '@/lib/spaces/approval-notice-copy'

describe('approval notice copy (EMAIL-141)', () => {
  it('is nothing when nothing waits', () => {
    expect(approvalNoticeCopy('Studio', [])).toBeNull()
  })
  it('names the subject for one, never the address', () => {
    const c = approvalNoticeCopy('Studio', [{ subject: 'Welcome, {{first_name}}!', to: 'a@b.test' }])
    expect(c).toEqual({ title: 'Studio: one email to OK', body: '"Welcome!" is ready. Send it, or read it first.' })
    expect(c?.body).not.toContain('a@b.test')
  })
  it('folds several into one notice', () => {
    const c = approvalNoticeCopy('Studio', [{ subject: 'a', to: 'x' }, { subject: 'b', to: 'y' }, { subject: 'c', to: 'z' }])
    expect(c?.title).toBe('Studio: 3 emails to OK')
  })
  it('bell names the person for one', () => {
    expect(approvalBellBody([{ subject: 'a', to: 'x@y.test' }])).toBe('An email to x@y.test is waiting for your OK.')
    expect(approvalBellBody([{ subject: 'a', to: 'x' }, { subject: 'b', to: 'y' }])).toBe('2 emails are waiting for your OK.')
  })
  it('cleans merge fields', () => {
    expect(cleanSubject('See you soon, {{first_name}}')).toBe('See you soon')
  })
})

describe('the notice buttons (EMAIL-142)', async () => {
  const { NOTIFICATION_REGISTRY } = await import('@/lib/notifications/registry')
  const base = { spaceId: 's', title: 't', body: 'b', bell: 'x', url: '/u', tag: 'g' }
  it('one email gets Send and Review', () => {
    const push = NOTIFICATION_REGISTRY['space.approval'].render({ ...base, enrollmentId: 'e' }).push
    expect(push?.actions?.map((a) => a.action)).toEqual(['send', 'review'])
    expect(push?.answer).toEqual({ spaceId: 's', enrollmentId: 'e' })
  })
  it('several get no Send', () => {
    expect(NOTIFICATION_REGISTRY['space.approval'].render({ ...base, enrollmentId: null }).push?.actions).toBeUndefined()
  })
})
