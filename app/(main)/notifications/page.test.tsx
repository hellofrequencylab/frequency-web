import { expect, it, vi } from 'vitest'

// SCAN-1348: one Inbox. /notifications no longer draws its own list; it sends every old link to /inbox.
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`)
  },
}))

const { default: NotificationsPage } = await import('./page')

it('sends /notifications to the Inbox', () => {
  expect(() => NotificationsPage()).toThrow('redirect:/inbox')
})
