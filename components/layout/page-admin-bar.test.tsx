import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

let pathname = '/'
vi.mock('next/navigation', () => ({ usePathname: () => pathname }))
vi.mock('@/components/layout/page-admin-context', () => ({ usePageAdmin: () => ({ role: 'member', staffRole: null }) }))
vi.mock('@/modules/qr/client', () => ({ QrShareDropdown: () => null }))
import { PageAdminBar } from './page-admin-bar'

const at = (path: string) => {
  pathname = path
  return renderToStaticMarkup(<PageAdminBar asDivider />)
}

describe('an event page for a signed-in member', () => {
  beforeEach(() => { pathname = '/' })

  it('draws the same bar at the rewritten address and the one in the browser', () => {
    expect(at('/events/trail-walk/full')).toBe(at('/events/trail-walk'))
    expect(at('/events/trail-walk/full')).not.toContain('Settings')
  })

  it('keeps the Settings button on pages with no settings entry of their own', () => {
    expect(at('/events')).toContain('Settings')
    expect(at('/events/trail-walk/manage')).toContain('Settings')
  })
})
