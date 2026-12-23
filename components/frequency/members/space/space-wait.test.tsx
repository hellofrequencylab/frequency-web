import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ path: '' }))
vi.mock('next/navigation', () => ({ usePathname: () => h.path }))

import { SpaceWait } from './space-wait'

const at = (path: string) => {
  h.path = path
  return renderToStaticMarkup(<SpaceWait />)
}

describe('waiting for a Space (LIVE-4835)', () => {
  it.each(['/spaces/sample-studio', '/spaces/sample-studio/events', '/spaces/settings'])('%s waits behind the cover', (path) => {
    expect(at(path)).toContain('fqs-cover')
  })

  it.each(['/spaces/sample-studio/settings/shop', '/spaces/sample-studio/manage', '/spaces/sample-studio/crm/leads'])(
    '%s waits as a back office page, with no cover',
    (path) => {
      const html = at(path)
      expect(html).not.toContain('fqs-cover')
      expect(html).toContain('aria-busy="true"')
    },
  )
})
