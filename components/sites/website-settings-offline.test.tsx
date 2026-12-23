// @vitest-environment jsdom
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// LIVE-4818. A dropped connection while saving a website setting threw out of the form: the button came back
// and nothing was said. A menu or a photo library that did not load was drawn as nothing at all.

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
const calls = vi.hoisted(() => ({
  setSiteHero: vi.fn(), setSiteBadge: vi.fn(), setWebsitePublished: vi.fn(), uploadSpaceImage: vi.fn(),
  getSiteMenuEditorData: vi.fn(), saveSiteMenu: vi.fn(), resetSiteMenu: vi.fn(), saveHeaderLogo: vi.fn(),
  images: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/app/(main)/spaces/[slug]/manage/layout/actions', () => calls)
vi.mock('@/app/(main)/spaces/[slug]/manage/layout/menu-actions', () => calls)
vi.mock('@/lib/loom/picker-actions', () => ({
  loomScopes: async () => ({ scopes: [{ key: 'mine', label: 'My uploads', kind: 'mine' }], config: { tabs: { images: true, icons: false, elements: false, tags: false, spaces: true, airwaves: false }, defaultScope: 'mine' } }),
  loomScope: vi.fn(), loomImages: calls.images, uploadLoomImage: vi.fn(),
}))
vi.mock('@/lib/loom/site-icons-client', () => ({ fetchSiteIcons: async () => [] }))

const { WebsiteHeadlineForm } = await import('./website-headline-form')
const { WebsiteCreditForm } = await import('./website-credit-form')
const { WebsitePublishControls } = await import('./website-publish-controls')
const { SiteMenuEditor } = await import('@/components/spaces/site-menu-editor')
const { LoomPicker } = await import('@/components/loom/loom-picker')

let root: Root
let host: HTMLElement
beforeEach(() => { Object.values(calls).forEach((f) => f.mockReset()); host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove(); document.body.style.overflow = '' })
const settle = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve() })
const show = async (node: ReactNode) => { await act(async () => root.render(node)); await settle() }
const button = (label: string) => [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!
const press = async (label: string) => { await act(async () => button(label).click()); await settle() }
const offline = () => Promise.reject(new TypeError('Failed to fetch'))
const menu = { canEdit: true, saved: true, menu: { v: 1, items: [{ id: 'a', label: 'About', visibility: 'both', target: { kind: 'url', href: '/about' } }] },
  options: [], logo: { mode: 'name', logoUrl: 'https://x.example/logo.png' }, image: null, brandName: 'Oak', hasWebsite: true }

it('the publish switch says the change did not go through', async () => {
  calls.setWebsitePublished.mockImplementation(offline)
  await show(<WebsitePublishControls slug="oak" published={false} siteUrl="https://oak.example" />)
  await press('Publish website')
  expect(host.querySelector('[role=alert]')?.textContent).toContain('did not go through')
  expect(button('Publish website').disabled).toBe(false)
})

it('the footer credit keeps its old choice and says so', async () => {
  calls.setSiteBadge.mockImplementation(offline)
  await show(<WebsiteCreditForm slug="oak" initial="badge" removalHeld />)
  await press('Text line')
  expect(host.querySelector('[role=alert]')?.textContent).toContain('did not go through')
  expect(button('Frequency Partner badge').getAttribute('aria-pressed')).toBe('true')
})

it('the headline form keeps the words and says so; a refusal still shows its own reason', async () => {
  calls.setSiteHero.mockImplementationOnce(offline).mockResolvedValueOnce({ error: 'That link does not work.' })
  await show(<WebsiteHeadlineForm slug="oak" initial={{} as never} />)
  const input = host.querySelector('input')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Hello')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await press('Save hero')
  expect(host.querySelector('[role=alert]')?.textContent).toContain('did not go through')
  expect(input.value).toBe('Hello')
  await press('Save hero')
  expect(host.querySelector('[role=alert]')?.textContent).toBe('That link does not work.')
})

it('a menu that did not load says so and can be asked for again', async () => {
  calls.getSiteMenuEditorData.mockImplementationOnce(offline).mockResolvedValueOnce(menu)
  await show(<SiteMenuEditor slug="oak" />)
  expect(host.textContent).toContain('Your menu did not load.')
  await press('Try again')
  expect(host.textContent).toContain('Website menu')
})

it('a menu reset that did not reach the server says so and keeps the menu', async () => {
  calls.getSiteMenuEditorData.mockResolvedValue(menu)
  calls.resetSiteMenu.mockImplementation(offline)
  await show(<SiteMenuEditor slug="oak" />)
  await press('Use the automatic menu')
  expect(host.textContent).toContain('did not go through')
  expect(host.querySelectorAll('ol > li')).toHaveLength(1)
})

it('a logo choice that was not saved goes back', async () => {
  calls.getSiteMenuEditorData.mockResolvedValue(menu)
  calls.saveHeaderLogo.mockImplementation(offline)
  await show(<SiteMenuEditor slug="oak" />)
  await act(async () => host.querySelector<HTMLInputElement>('input[value=logo]')!.click())
  await settle()
  expect(host.textContent).toContain('did not go through')
  expect(host.querySelector<HTMLInputElement>('input[value=name]')!.checked).toBe(true)
})

it('a photo library that did not load is not an empty one', async () => {
  calls.images.mockImplementationOnce(offline).mockResolvedValue({ assets: [], tags: [] })
  await show(<LoomPicker open onClose={() => {}} />)
  expect(document.body.textContent).toContain('This library did not load.')
  await press('Try again')
  expect(document.body.textContent).toContain('Nothing here yet.')
})
