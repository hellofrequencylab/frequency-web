import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { notReachedNote } from './send-limit-note'

describe('notReachedNote', () => {
  it('says nothing when everyone was tried', () => {
    expect(notReachedNote(undefined)).toBe('')
    expect(notReachedNote(0)).toBe('')
  })
  it('names the people left out and what to do', () => {
    expect(notReachedNote(1)).toContain('1 more was not emailed')
    expect(notReachedNote(1200)).toContain('1,200 more were not emailed')
    expect(notReachedNote(2)).not.toContain('\u2014')
  })
  it.each([
    'components/spaces/email/composer-shell.tsx',
    'components/frequency/email/send-queue.tsx',
    'app/(main)/journeys/[slug]/launch/actions.ts',
    'app/(main)/events/[slug]/manage/broadcast-actions.ts',
    'lib/spaces/campaigns-send-due.ts',
  ])('%s says it', (file) => {
    expect(readFileSync(file, 'utf8')).toMatch(/notReachedNote\((sent|res)\.data\.notReached\)|notReachedNote\(notReached\)/)
  })
  it('the event broadcast logs a touch for mail that is queued, which is what every send is at first', () => {
    expect(readFileSync('app/(main)/events/[slug]/manage/broadcast-actions.ts', 'utf8')).toContain(".in('status', ['queued', 'sent', 'delivered'])")
  })
})
