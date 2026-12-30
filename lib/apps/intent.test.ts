import { expect, it } from 'vitest'
import { resolveSpaceMenu } from '@/lib/admin/modules/space-menu'
import { intentFor, intentHref, publicIntent } from './intent'
import { myApps, spaceApps } from './products'
import { taskOrder } from './task-index'

const personal = myApps({ charts: true, team: true, trails: true })
const modules = resolveSpaceMenu({ canUse: () => true, canManageMenu: true })
const owner = (slug: string) =>
  spaceApps(slug, modules, {
    partners: true,
    chapters: true,
    reports: true,
    owner: true,
    profile: true,
    concierge: true,
    cards: true,
  })

it.each(taskOrder)('resumes the requested %s tool only from the freshly authorized account', (id) => {
  const limited = ['device', 'market', 'hunt', 'guide'].includes(id)
  const link = intentHref(id, 'second')
  const returned = new URLSearchParams('next=' + encodeURIComponent(link)).get('next')!
  const params = new URL(returned, 'https://example.org').searchParams
  expect(params.get('space')).toBe('second')
  expect(params.get('tool')).toBe(limited ? null : id)
  const first = intentFor(owner('first'), id)
  const second = intentFor(owner('second'), id)
  const mine = intentFor(personal, id)
  expect(intentFor([], id)).toBeUndefined()
  if (limited) {
    expect(first || second || mine).toBeUndefined()
  } else {
    expect((mine || second)?.id).toBe(id)
    if (second) {
      expect(first?.href).toMatch(/^\/spaces\/first\//)
      expect(second.href).toMatch(/^\/spaces\/second\//)
    }
  }
})
it('does not confuse personal cards, codes or restricted workspaces', () => {
  expect(intentFor(personal, 'qr')).toBeUndefined()
  expect(intentFor(owner('studio'), 'cards')).toBeUndefined()
  const seats = spaceApps(
    'studio',
    modules.filter((m) => m.id === 'space.crm'),
    { partners: false, chapters: false },
  )
  const relay = intentFor(seats, 'messages')
  expect(relay?.href).toBe('/spaces/studio/crm?view=pipeline')
  expect(relay?.links?.some((link) => link.label === 'Inbox')).toBe(false)
  expect(intentFor(seats, 'staff')).toBeUndefined()
})
it('never accepts a supplied URL, duplicate selector or prototype property', () => {
  for (const item of [
    ['qr', 'book'],
    ['qr'],
    'constructor',
    '__proto__',
    '/spaces/a',
    '//evil',
    'qr&space=x',
    'billing',
    null,
  ]) {
    expect(publicIntent(item)).toBeUndefined()
    expect(intentHref(publicIntent(item), '../other')).toBe('/apps')
  }
})
