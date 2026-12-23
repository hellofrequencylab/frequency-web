import { expect, it } from 'vitest'
import { resolveSpaceMenu } from '@/lib/admin/modules/space-menu'
import { spaceApps, searchApps } from './products'

const modules = resolveSpaceMenu({ canUse: () => true, canManageMenu: true })
const gates = { chapters: false, partners: false }
it('offers Concierge only where visitors can use it and the viewer can answer', () => {
  const on = spaceApps('studio', modules, { ...gates, concierge: true })
  const entry = on.find(row => row.id === 'guide')
  expect(entry).toMatchObject({ name: 'Concierge', section: 'Business', href: '/spaces/studio/crm/conversations?source=concierge' })
  expect(entry?.links?.map(link => link.href)).toEqual([
    '/spaces/studio/crm/conversations?source=concierge', '/spaces/studio/manage?section=settings#space-faq-heading', '/spaces/studio/contact',
  ])
  expect(searchApps(on, 'front desk', 'Apps', []).map(row => row.id)).toEqual(['guide'])
  expect(spaceApps('studio', modules, gates).some(row => row.id === 'guide')).toBe(false)
  const salesOnly = modules.filter(module => module.id === 'space.crm')
  expect(spaceApps('studio', salesOnly, { ...gates, concierge: true }).some(row => row.id === 'guide')).toBe(false)
})
