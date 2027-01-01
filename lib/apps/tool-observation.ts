import { observe } from '@/lib/analytics/observe'

// The two guest hosts have no member session or consent endpoint for the event buffer.
// Keep the existing consent and opt-out policy on the main site.
export function observeTool(...args: Parameters<typeof observe>) {
  if (typeof window !== 'undefined' &&
      ['qr.frequencylocal.com', 'mindmap.frequencylocal.com'].includes(window.location.hostname)) return
  observe(...args)
}
