import { describe, expect, it } from 'vitest'
import { approvalBellBody, approvalNoticeCopy, cleanSubject } from '@/lib/spaces/approval-notice-copy'

describe('approval notice copy (EMAIL-141)', () => {
  it('is nothing when nothing waits', () => {
    expect(approvalNoticeCopy('Studio', [])).toBeNull()
  })
  it('names the subject for one, never the address', () => {
    const c = approvalNoticeCopy('Studio', [{ subject: 'Welcome, {{first_name}}!', to: 'a@b.test' }])
    expect(c).toEqual({ title: 'Studio: one email to OK', body: '"Welcome!" is ready. Send it, or skip it.' })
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
