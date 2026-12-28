// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import type { Config } from '@/lib/page-editor/types'
import type { WebsiteEditorState } from '@/lib/sites/editor/state'
import { WebsiteEditorShell } from './shell'

// The same editor under the Frequency design (skin.ts): the design's layout and kit classes over the same
// document model. These assert the layout is the design's AND that the controls still drive the draft.
vi.mock('@/lib/theme/design', () => ({ SITE_DESIGN: 'frequency' }))
vi.mock('next/dynamic', () => ({ default: () => () => <div>canvas</div> }))
vi.mock('@/components/loom/loom-picker', () => ({ LoomPicker: () => null }))
vi.mock('@/components/spaces/site-menu-editor', () => ({ SiteMenuEditor: () => null }))
vi.mock('./editor.css', () => ({}))
beforeAll(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) })

const config: Config = { components: { Cards: { label: 'Cards', fields: { title: { type: 'text' } }, render: () => null } } }
const initial: WebsiteEditorState = { v: 1, revision: 0, published: null, versions: [], draft: { theme: 'Menswork', pages: [
  { slug: 'home', label: 'Home', seo: { title: '', description: '' }, comments: [{ id: 'c1', blockId: 'cards', x: 0.5, y: 0.5, text: 'Check the date', author: 'Audrey', createdAt: '2026-01-01T00:00:00Z', resolved: false }], doc: { root: {}, content: [{ type: 'Cards', props: { id: 'cards', title: 'Hello' } }] } },
  { slug: 'about', label: 'About', seo: { title: '', description: '' }, comments: [], doc: { root: {}, content: [] } },
] } }
const mounted: (() => void)[] = []
afterEach(() => { mounted.splice(0).forEach((cleanup) => cleanup()) })
function mount(options: { start?: WebsiteEditorState; config?: Config; onDraftInfographic?: import('./shell').WebsiteEditorShellProps['onDraftInfographic']; onPropose?: (request: string, value: string) => ReturnType<NonNullable<import('./shell').WebsiteEditorShellProps['onPropose']>> } = {}) {
  const node = document.createElement('div'); document.body.append(node); const root = createRoot(node)
  const start = options.start ?? initial
  const onSave = vi.fn(async (_revision: number, draft: typeof initial.draft, publish: boolean) => ({ ok: true as const, state: { ...start, revision: 1, draft, published: publish ? { ...draft, pages: draft.pages.map((p) => ({ ...p, comments: [] })) } : start.published } }))
  act(() => root.render(<WebsiteEditorShell host="hearts.example" brandName="Hearts" author="Owner Person" initial={structuredClone(start)} onPropose={options.onPropose} config={options.config ?? config} onDraftInfographic={options.onDraftInfographic} live={{ events: [], circles: [], journeys: [] }} links={{ origin: 'https://frequency.example', slug: 'hearts', siteBase: '', pages: ['home', 'about'], contactHref: null, bookHref: null, email: null }} origin="https://frequency.example" onSave={onSave} />))
  mounted.push(() => { act(() => root.unmount()); node.remove() })
  const button = (label: string) => Array.from((node.querySelector('[role=dialog]') ?? node).querySelectorAll('button')).find((b) => b.textContent === label || b.getAttribute('aria-label') === label || b.querySelector('span')?.textContent === label)
  const click = (label: string) => { const b = button(label); expect(b, label).toBeTruthy(); act(() => b!.click()) }
  return { node, click, button, onSave }
}

it('wears the design layout: kit root, top bar, rail tabs, stage, inspector', () => {
  const { node } = mount()
  const pe = node.querySelector('[data-kit="editor"] > .pe')
  expect(pe?.getAttribute('data-lf')).toBe('0')
  expect(pe?.getAttribute('data-rf')).toBe('0')
  expect(node.querySelector('.pe > header.top .pick')).toBeTruthy()
  expect(node.querySelector('.pe > aside.rail .tabs')?.textContent).toBe('PagesLayersAddThemeSite')
  expect(node.querySelector('.pe > main.stage .scroller')).toBeTruthy()
  expect(node.querySelector('.pe > aside.insp .ih b')?.textContent).toBe('Cards')
  expect(node.querySelector('.we-shell, .we-row, .we-top')).toBeNull()
})

it('switches pages from the top bar menu and folds the rails through data-lf / data-rf', () => {
  const { node, click } = mount()
  click('Home')
  expect(node.querySelector('.pick .menu')?.classList.contains('on')).toBe(true)
  act(() => (Array.from(node.querySelectorAll('.pick .menu button')).find((b) => b.textContent === 'About') as HTMLButtonElement).click())
  expect(node.querySelector('.pick > button')?.textContent).toBe('About')
  click('Fold left rail'); click('Fold inspector')
  expect(node.querySelector('.pe')?.getAttribute('data-lf')).toBe('1')
  expect(node.querySelector('.pe')?.getAttribute('data-rf')).toBe('1')
})

it('splits the inspector into Content, Design, Advanced and Notes over the same controls', () => {
  const { node, click } = mount()
  expect(node.querySelector('.fields')?.textContent).toContain('Title')
  expect(node.querySelector('.fields')?.textContent).not.toContain('Spacing')
  click('Design'); expect(node.querySelector('.fields')?.textContent).toContain('Background')
  expect(node.querySelector('.fields')?.textContent).toContain('Space above and below')
  click('Advanced'); expect(node.querySelector('.fields')?.textContent).toContain('Custom code')
  expect(node.querySelectorAll('.fields [role=switch]')).toHaveLength(3)
  click('Notes 1'); expect(node.querySelector('.fields')?.textContent).toContain('Check the date')
})

it('duplicates from the inspector footer and saves through the same draft', async () => {
  const start = structuredClone(initial)
  start.draft.pages[0].doc.root = { props: { websiteLayout: { cards: { desktop: { padding: 64, anchor: 'original' }, phone: { hidden: true } } } } }
  const { click, onSave } = mount({ start })
  click('Duplicate')
  await act(async () => { click('Save draft'); await Promise.resolve() })
  const doc = onSave.mock.calls.at(-1)![1].pages[0].doc
  expect(doc.content).toHaveLength(2)
  expect(doc.root.props!.websiteLayout[doc.content[1].props.id!]).toEqual({ desktop: { padding: 64 }, phone: { hidden: true } })
  click('Undo')
  await act(async () => { click('Save draft'); await Promise.resolve() })
  expect(onSave.mock.calls.at(-1)![1].pages[0].doc).toEqual(start.draft.pages[0].doc)
  click('Redo')
  await act(async () => { click('Save draft'); await Promise.resolve() })
  expect(onSave.mock.calls.at(-1)![1].pages[0].doc).toEqual(doc)
})

it('opens the publish modal with the change list and the now / schedule switch', () => {
  const { node, click } = mount()
  const publish = node.querySelector<HTMLButtonElement>('.top .btn.pa')!
  expect(publish.querySelector('.pub-badge')?.textContent).toBe('4')
  act(() => publish.click())
  const dialog = node.querySelector('.ov.on [role=dialog].modal')
  expect(dialog?.querySelector('h2')?.textContent).toBe('Ready to publish?')
  expect(dialog?.querySelector('.chg')?.textContent).toContain('Home')
  click('Schedule')
  expect(dialog?.querySelector('input[type=datetime-local]')).toBeTruthy()
})

it('lists the publish checks computed from the draft', () => {
  const { node } = mount()
  act(() => node.querySelector<HTMLButtonElement>('.top .btn.pa')!.click())
  const checks = Array.from(node.querySelectorAll('.modal .chk')).map((c) => c.textContent)
  expect(checks).toEqual(['✓Every image has alt text', '!Add a search description to Home, About', '!About page has unpublished changes that go live too'])
})

it('zooms the stage in tens between 50 and 100 percent, view only', () => {
  const { node, click, button } = mount()
  const stage = node.querySelector<HTMLElement>('main.stage')!
  expect(stage.style.getPropertyValue('--pe-zoom')).toBe('1')
  expect(button('Zoom in')?.disabled).toBe(true)
  click('Zoom out'); click('Zoom out')
  expect(node.querySelector('.zoom span')?.textContent).toBe('80%')
  expect(stage.style.getPropertyValue('--pe-zoom')).toBe('0.8')
})

it('shares the live website address', async () => {
  const writeText = vi.fn(async () => {})
  Object.assign(navigator, { clipboard: { writeText } })
  const { node, click } = mount()
  await act(async () => { click('Share'); await Promise.resolve() })
  expect(writeText).toHaveBeenCalledWith('https://hearts.example/')
  expect(node.querySelector('.toast')?.textContent).toContain('Website link copied')
})

it('shows the design empty inspector when nothing is selected, and the empty page note in Layers', () => {
  const { node } = mount()
  act(() => (Array.from(node.querySelectorAll('.pick .menu button')).find((b) => b.textContent === 'About') as HTMLButtonElement).click())
  expect(node.querySelector('.insp .empty')?.textContent).toContain('Nothing selected')
  expect(node.querySelector('.rail .body .note')?.textContent).toContain('This page is empty.')
})

it('numbers the selected section in the inspector header', () => {
  const { node } = mount()
  expect(node.querySelector('.insp .ih small')?.textContent).toBe('Section 1 of 1 · All devices')
})

it('previews with ⌘P from anywhere and leaves with Escape', () => {
  const { node } = mount()
  act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', metaKey: true, bubbles: true })) })
  expect(node.querySelector('.pe')?.getAttribute('data-preview')).toBe('1')
  expect(node.querySelector('.toast')?.textContent).toContain('Press Esc')
  act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  expect(node.querySelector('.pe')?.getAttribute('data-preview')).toBe('0')
})

it('moves a layer with Alt and an arrow key', async () => {
  const { node, click, onSave } = mount()
  click('Duplicate')
  const rows = () => Array.from(node.querySelectorAll<HTMLButtonElement>('.rail .row[aria-keyshortcuts]'))
  expect(rows()).toHaveLength(2)
  act(() => { rows()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true })) })
  await act(async () => { click('Save draft'); await Promise.resolve() })
  const ids = onSave.mock.calls.at(-1)?.[1].pages[0].doc.content.map((block: { props: { id?: string } }) => block.props.id)
  expect(ids?.[1]).toBe('cards')
})

it('counts the search title and description against the design limits', () => {
  const { node } = mount()
  act(() => (Array.from(node.querySelectorAll('.rail .tabs button')).find((b) => b.textContent === 'Site') as HTMLButtonElement).click())
  const labels = Array.from(node.querySelectorAll('.rail .body .fld > label')).map((l) => l.textContent)
  expect(labels).toEqual(['Page title 0 / 60', 'Description 0 / 160'])
})

it('closes the publish modal with Keep editing', () => {
  const { node, click } = mount()
  act(() => node.querySelector<HTMLButtonElement>('.top .btn.pa')!.click())
  click('Keep editing')
  expect(node.querySelector('[role=dialog]')).toBeNull()
})

// ── The handoff's "Done when" checklist (HANDOFF-PAGE-EDITOR.md §9), measured on the shell. ──
// A website whose draft matches what is live: no pending changes, so every badge below is this session's work.
const clean: WebsiteEditorState = { ...structuredClone(initial), published: { theme: 'Menswork', pages: structuredClone(initial.draft.pages).map((p) => ({ ...p, comments: [] })) } }
function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => { setter.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })) })
}
const titleInput = (node: HTMLElement) => node.querySelector<HTMLInputElement>('.fields input[type=text]')!
const badge = (node: HTMLElement) => node.querySelector('.top .btn.pa .pub-badge')?.textContent ?? null
const key = (target: EventTarget, init: KeyboardEventInit) => act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init })) })

it('makes one undo step per typing burst, and logs it as "Edited Cards" on the Publish badge', () => {
  const { node, button, click } = mount({ start: clean })
  expect(badge(node)).toBeNull()
  typeInto(titleInput(node), 'Hel'); typeInto(titleInput(node), 'Hell'); typeInto(titleInput(node), 'Hello there')
  expect(node.querySelector('.fields label em')?.textContent).toBe('11')
  expect(badge(node)).toBe('1')
  click('Undo')
  expect(titleInput(node).value).toBe('Hello')
  expect(button('Undo')?.disabled).toBe(true)
  expect(badge(node)).toBeNull()
})

it('starts a new undo step when focus leaves the field', () => {
  const { node, button, click } = mount({ start: clean })
  typeInto(titleInput(node), 'One')
  act(() => { titleInput(node).dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
  typeInto(titleInput(node), 'Two')
  click('Undo'); expect(titleInput(node).value).toBe('One')
  click('Undo'); expect(titleInput(node).value).toBe('Hello')
  expect(button('Undo')?.disabled).toBe(true)
})

it('keeps sixty undo steps', () => {
  const { button, click } = mount({ start: clean })
  for (let i = 0; i < 62; i++) click('Duplicate')
  let undone = 0
  while (!button('Undo')?.disabled) { click('Undo'); undone++ }
  expect(undone).toBe(60)
}, 120_000)

it('removes a section with a toast and no confirm, and ⌘Z brings it back unless focus is in a field', () => {
  const { node, click } = mount({ start: clean })
  const rows = () => node.querySelectorAll('.rail .row[aria-keyshortcuts]').length
  click('Duplicate'); expect(rows()).toBe(2)
  titleInput(node).focus()
  key(titleInput(node), { key: 'z', metaKey: true })
  expect(rows()).toBe(2)
  click('Delete')
  expect(node.querySelector('[role=dialog]')).toBeNull()
  expect(node.querySelector('.toast')?.textContent).toBe('Cards removed. Undo with ⌘Z.')
  expect(rows()).toBe(1)
  key(document.body, { key: 'z', metaKey: true })
  expect(rows()).toBe(2)
  key(document.body, { key: 'z', metaKey: true, shiftKey: true })
  expect(rows()).toBe(1)
})

it('focuses Vera with ⌘K and shows coaching without a draft edit or undo entry', async () => {
  const onPropose = vi.fn(async () => ({ ok: true as const, promptIds: ['reader' as const], text: 'Forged replacement headline' }))
  const { node, click, onSave } = mount({ start: clean, onPropose })
  key(document, { key: 'k', metaKey: true })
  expect(document.activeElement?.getAttribute('aria-label')).toBe('Ask Vera')
  expect(node.querySelector('.vera .ctx')?.textContent).toBe('Cards')
  await act(async () => { click('Review the heading'); await Promise.resolve() })
  expect(onPropose).toHaveBeenCalledWith(expect.stringContaining('heading'), 'Hello')
  expect(node.querySelector('.vera .reply')?.textContent).toContain('Who is this passage for')
  expect(node.textContent).not.toContain('Forged replacement headline')
  expect(Array.from(node.querySelectorAll('button')).some(button => button.textContent === 'Apply')).toBe(false)
  expect(titleInput(node).value).toBe('Hello')
  expect(badge(node)).toBeNull()
  expect(onSave).not.toHaveBeenCalled()
})

it('keeps manual edits made while coaching is in flight and adds no second undo step', async () => {
  let reply!: (value: { ok: true; promptIds: ['clarity'] }) => void
  const onPropose = vi.fn(() => new Promise<{ ok: true; promptIds: ['clarity'] }>(resolve => { reply = resolve }))
  const { node, click } = mount({ start: clean, onPropose })
  await act(async () => { click('Review the heading'); await Promise.resolve() })
  typeInto(titleInput(node), 'My own revised headline')
  const beforeReply = badge(node)
  await act(async () => { reply({ ok: true, promptIds: ['clarity'] }); await Promise.resolve() })
  expect(titleInput(node).value).toBe('My own revised headline')
  expect(badge(node)).toBe(beforeReply)
  click('Undo')
  expect(titleInput(node).value).toBe('Hello')
})

it('switches the frame by device and hides a section on that device only', async () => {
  const { node, click, onSave } = mount({ start: clean })
  click('Tablet')
  expect(node.querySelector('main.stage')?.getAttribute('data-device')).toBe('tablet')
  expect(node.querySelector('.seg.dev button[aria-label=Tablet]')?.getAttribute('aria-pressed')).toBe('true')
  click('Advanced')
  const tablet = node.querySelector<HTMLButtonElement>('[role=switch][aria-label="Show on tablet"]')!
  expect(tablet.getAttribute('aria-checked')).toBe('true')
  act(() => tablet.click())
  expect(node.querySelector('[role=switch][aria-label="Show on tablet"]')?.getAttribute('aria-checked')).toBe('false')
  expect(node.querySelector('.toast')?.textContent).toBe('Hidden on tablet')
  await act(async () => { click('Save draft'); await Promise.resolve() })
  const layout = onSave.mock.calls.at(-1)?.[1].pages[0].doc.root.props?.websiteLayout?.cards
  expect(layout?.tablet?.hidden).toBe(true)
  expect(layout?.desktop?.hidden).not.toBe(true)
})

it('inserts at an insert point from the Add tab and returns to Layers', () => {
  const { node } = mount({ start: clean })
  act(() => (Array.from(node.querySelectorAll('.rail .cap button')).find((b) => b.textContent === '+ Add') as HTMLButtonElement).click())
  expect(node.querySelector('.rail .tabs [aria-selected=true]')?.textContent).toBe('Add')
  expect(node.querySelector('.rail .body .note')?.textContent).toBe('Adding at position 2. Pick a block.')
  expect(Array.from(node.querySelectorAll('.rail .body .cap')).map((c) => c.textContent)).toEqual(['Sections'])
  act(() => node.querySelector<HTMLButtonElement>('.rail .blk')!.click())
  expect(node.querySelector('.rail .tabs [aria-selected=true]')?.textContent).toBe('Layers')
  expect(node.querySelectorAll('.rail .row[aria-keyshortcuts]')).toHaveLength(2)
  expect(node.querySelector('.toast')?.textContent).toBe('Cards added')
  expect(badge(node)).toBe('1')
})

it('sorts the Add tab into tabs and adds a ready-made infographic set as one step (ADR-1739 L2)', () => {
  const ig = (label: string) => ({ label, fields: { title: { type: 'text' as const } }, defaultProps: { title: label }, render: () => null })
  const withInfographics: Config = { components: { ...config.components, InfographicStats: ig('Infographic: Numbers'), InfographicBar: ig('Infographic: Bar chart'), InfographicQuote: ig('Infographic: Pull quote') }, categories: { sections: { title: 'Sections', components: ['Cards'] }, infographics: { title: 'Infographics', components: ['InfographicStats', 'InfographicBar', 'InfographicQuote'] } } }
  const { node } = mount({ config: withInfographics })
  act(() => (Array.from(node.querySelectorAll('.rail .cap button')).find((b) => b.textContent === '+ Add') as HTMLButtonElement).click())
  expect(Array.from(node.querySelectorAll('.rail [role=tablist][aria-label="What to add"] [role=tab]')).map((t) => t.textContent)).toEqual(['Sections', 'Infographics'])
  act(() => (Array.from(node.querySelectorAll('.rail [aria-label="What to add"] [role=tab]')).find((t) => t.textContent === 'Infographics') as HTMLButtonElement).click())
  const panel = node.querySelector('.rail [role=tabpanel][aria-label="Infographics"]')
  expect(panel?.querySelector('.row .t')?.textContent).toBe('Our year in numbersNumbers, Bar chart, Pull quote')
  act(() => panel!.querySelector<HTMLButtonElement>('.row')!.click())
  expect(node.querySelector('.rail .tabs [aria-selected=true]')?.textContent).toBe('Layers')
  expect(node.querySelectorAll('.rail .row[aria-keyshortcuts]')).toHaveLength(4)
  expect(node.querySelector('.toast')?.textContent).toContain('Our year in numbers added: 3 sections')
})

it('adds Vera\'s infographic draft from pasted notes as one section, empty numbers left to fill (LIVE-4947)', async () => {
  const ig = (label: string) => ({ label, fields: { title: { type: 'text' as const } }, defaultProps: { title: label, items: [] }, render: () => null })
  const withInfographics: Config = { components: { ...config.components, InfographicStats: ig('Infographic: Numbers') }, categories: { sections: { title: 'Sections', components: ['Cards'] }, infographics: { title: 'Infographics', components: ['InfographicStats'] } } }
  const draft = vi.fn(async () => ({ type: 'InfographicStats', props: { title: 'Our year', items: [{ value: '48', label: 'gatherings' }, { value: '', label: 'came back' }] }, cleared: 1 }))
  const { node } = mount({ config: withInfographics, onDraftInfographic: draft })
  act(() => (Array.from(node.querySelectorAll('.rail .cap button')).find((b) => b.textContent === '+ Add') as HTMLButtonElement).click())
  act(() => (Array.from(node.querySelectorAll('.rail [aria-label="What to add"] [role=tab]')).find((t) => t.textContent === 'Infographics') as HTMLButtonElement).click())
  const box = node.querySelector<HTMLTextAreaElement>('.rail textarea[aria-label="Your notes for Vera"]')!
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
  act(() => { setValue.call(box, 'We held 48 gatherings this year'); box.dispatchEvent(new Event('input', { bubbles: true })) })
  const go = Array.from(node.querySelectorAll<HTMLButtonElement>('.rail .row')).find((b) => b.textContent === 'Lay it out')!
  await act(async () => { go.click() })
  expect(draft).toHaveBeenCalledWith('We held 48 gatherings this year')
  expect(node.querySelectorAll('.rail .row[aria-keyshortcuts]')).toHaveLength(2)
  expect(node.querySelector('.toast')?.textContent).toContain('1 number was not in your notes')
})

it('draws its controls from the in-house sprite with state on every toggle', () => {
  const { node } = mount({ start: clean })
  expect(node.querySelector('.top use[href$="frequency-editor-icons.svg#undo"]')).toBeTruthy()
  expect(node.querySelector('.rail .tabs use[href$="frequency-icons.svg#page"]')).toBeTruthy()
  for (const area of ['.top', '.rail .tabs', '.zoom', '.ifoot', '.insp .ih']) expect(node.querySelector(`${area} svg.lucide`), area).toBeNull()
  for (const b of Array.from(node.querySelectorAll<HTMLButtonElement>('.top button, .zoom button, .ifoot button'))) expect(b.getAttribute('aria-label') || b.textContent?.trim(), b.outerHTML).toBeTruthy()
  expect(node.querySelector('.top [aria-label="Fold left rail"]')?.getAttribute('aria-pressed')).toBe('false')
})

it('lists the session change log in the publish modal and clears it on publish', async () => {
  const { node, onSave } = mount({ start: clean })
  typeInto(titleInput(node), 'Hello there')
  act(() => node.querySelector<HTMLButtonElement>('.top .btn.pa')!.click())
  expect(node.querySelector('.modal .chg')?.textContent).toBe('Edited Cards')
  await act(async () => { node.querySelector<HTMLButtonElement>('.modal .acts .btn.pa')!.click(); await Promise.resolve(); await Promise.resolve() })
  expect(onSave.mock.calls.at(-1)?.[2]).toBe(true)
  expect(badge(node)).toBeNull()
  expect(node.querySelector('.toast')?.textContent).toBe('Published to hearts.example')
})

it('puts a View live site link beside Publish once the site is published (LIVE-2321)', async () => {
  const { node } = mount({ start: clean })
  expect(node.querySelector('.top a[data-live-link]')).toBeNull()
  typeInto(titleInput(node), 'Hello there')
  act(() => node.querySelector<HTMLButtonElement>('.top .btn.pa')!.click())
  await act(async () => { node.querySelector<HTMLButtonElement>('.modal .acts .btn.pa')!.click(); await Promise.resolve(); await Promise.resolve() })
  const link = node.querySelector<HTMLAnchorElement>('.top a[data-live-link]')
  expect(link?.textContent).toBe('View live site')
  expect(link?.getAttribute('href')).toBe('https://hearts.example/')
  expect(link?.getAttribute('target')).toBe('_blank')
  expect(link?.getAttribute('rel')).toContain('noopener')
})

it('opens Change theme from the Theme tab and switches the draft theme as one undo step', () => {
  const { node, click, button } = mount({ start: clean })
  click('Theme')
  act(() => (Array.from(node.querySelectorAll('.rail .row')).find((b) => b.textContent?.startsWith('Change theme')) as HTMLButtonElement).click())
  const dialog = node.querySelector('[role=dialog]')!
  expect(dialog.getAttribute('aria-label')).toBe('Change theme')
  expect(dialog.textContent).toContain('Bold · Current')
  expect(dialog.textContent).toContain('Starter kits')
  act(() => (Array.from(dialog.querySelectorAll('.theme')).find((b) => b.querySelector('b')?.textContent === 'Nocturne') as HTMLButtonElement).click())
  expect(node.querySelector('[role=dialog]')?.textContent).toContain('Nocturne · Current')
  expect(node.querySelector('[role=dialog]')?.textContent).toContain('Starter kits')
  expect(button('Close dialog')).toBeTruthy()
})

it('keeps several theme drafts over the same pages and switches between them without touching the live style', () => {
  const { node, click, button } = mount({ start: clean })
  click('Theme')
  const rows = () => Array.from(node.querySelectorAll('.rail .row')).map((r) => r.textContent ?? '')
  expect(rows().some((t) => t.startsWith('Bold · Editing'))).toBe(true)
  click('New draft')
  const select = node.querySelector<HTMLSelectElement>('.rail select')!
  act(() => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, 'Midnight'); select.dispatchEvent(new Event('change', { bubbles: true })) })
  click('Add draft')
  expect(rows().some((t) => t.startsWith('Nocturne · Editing'))).toBe(true)
  expect(rows().some((t) => t.startsWith('Bold') && !t.includes('Editing'))).toBe(true)
  // Showing the first draft again brings its theme back; the pages are the same document throughout.
  act(() => (Array.from(node.querySelectorAll('.rail .row')).find((r) => r.textContent?.startsWith('Bold')) as HTMLButtonElement).click())
  expect(rows().some((t) => t.startsWith('Bold · Editing'))).toBe(true)
  expect(button('Remove draft')).toBeTruthy()
})

it('maps the Theme and Site tabs onto the real site settings', () => {
  const { node } = mount({ start: clean })
  act(() => (Array.from(node.querySelectorAll('.rail .tabs button')).find((b) => b.textContent === 'Theme') as HTMLButtonElement).click())
  expect(Array.from(node.querySelectorAll('.rail .theme b')).map((b) => b.textContent)).toEqual(['New World', 'Designer', 'Bold', 'Wildheart', 'Network', 'Temple', 'Nocturne', 'Honey', 'Services', 'CyberWitch', 'Mindless', 'Craftsman', 'Travel', 'Co-Work', 'Boutique', 'Celestial', 'Alloy'])
  expect(node.querySelector('.rail .theme[aria-pressed=true] b')?.textContent).toBe('Bold')
  expect(node.querySelector('.rail .type-aa + .t small')?.textContent).toBe('Comes with the Bold theme')
  act(() => (Array.from(node.querySelectorAll('.rail .tabs button')).find((b) => b.textContent === 'Site') as HTMLButtonElement).click())
  expect(node.querySelector('.rail .tg')?.textContent).toContain('Custom domainNot set up')
  expect(node.querySelector('.rail [aria-label="Website address"]')?.getAttribute('value')).toBe('hearts.example')
})

it('puts Vera away, remembers it on this device, and brings it back with ⌘K or the orb', () => {
  window.localStorage.removeItem('fq.editor.vera-hidden')
  const { node, click } = mount()
  expect(node.querySelector('.stage .vera')).toBeTruthy()
  click('Hide Vera')
  expect(node.querySelector('.stage .vera')).toBeNull()
  expect(node.querySelector('.stage .vera-orb')).toBeTruthy()
  expect(window.localStorage.getItem('fq.editor.vera-hidden')).toBe('1')
  act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true })) })
  expect(node.querySelector('.stage .vera')).toBeTruthy()
  expect(document.activeElement?.getAttribute('aria-label')).toBe('Ask Vera')
  expect(window.localStorage.getItem('fq.editor.vera-hidden')).toBe('0')
  click('Hide Vera'); click('Show Vera')
  expect(node.querySelector('.stage .vera')).toBeTruthy()
})

it('starts with Vera away when this device put it away last time', () => {
  window.localStorage.setItem('fq.editor.vera-hidden', '1')
  const { node } = mount()
  expect(node.querySelector('.stage .vera')).toBeNull()
  expect(node.querySelector('.stage .vera-orb')).toBeTruthy()
  window.localStorage.removeItem('fq.editor.vera-hidden')
})

it('docks Vera as a tab at the bottom right that opens and closes', () => {
  window.localStorage.removeItem('fq.editor.vera-hidden')
  const { node, click } = mount()
  const panel = node.querySelector<HTMLElement>('.stage section.vera[aria-label="Vera"]')!
  expect(panel.firstElementChild?.className).toBe('vera-head')
  expect(panel.querySelector('.vera-head [aria-label="Hide Vera"]')?.getAttribute('aria-expanded')).toBe('true')
  expect(panel.querySelector('.bar [aria-label="Hide Vera"]')).toBeNull()
  click('Hide Vera')
  const tab = node.querySelector<HTMLButtonElement>('.stage .vera-tab')!
  expect(tab.textContent).toBe('Vera')
  expect(tab.getAttribute('aria-expanded')).toBe('false')
  click('Show Vera')
  expect(node.querySelector('.stage .vera-tab')).toBeNull()
  expect(document.activeElement?.getAttribute('aria-label')).toBe('Ask Vera')
})

// ── PROG-E6 item 6: the Layers tree is one tab stop, arrows walk it, and the row shortcuts act. ──
it('keeps one tab stop in Layers and walks it with the arrow keys', () => {
  const { node, click } = mount()
  click('Duplicate')
  const rows = () => Array.from(node.querySelectorAll<HTMLButtonElement>('.rail .row[data-layer-id]'))
  expect(rows()).toHaveLength(2)
  expect(rows().map((row) => row.tabIndex).filter((t) => t === 0)).toHaveLength(1)
  const first = rows()[0]
  act(() => first.focus())
  act(() => { first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })) })
  expect(document.activeElement).toBe(rows()[1])
  expect(rows()[1].tabIndex).toBe(0)
  expect(rows()[0].tabIndex).toBe(-1)
  act(() => { rows()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true })) })
  expect(document.activeElement).toBe(rows()[0])
})

it('duplicates and removes the focused layer from the keyboard', async () => {
  const { node, click, onSave } = mount()
  const rows = () => Array.from(node.querySelectorAll<HTMLButtonElement>('.rail .row[data-layer-id]'))
  expect(rows()).toHaveLength(1)
  act(() => { rows()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'd', ctrlKey: true, bubbles: true })) })
  expect(rows()).toHaveLength(2)
  act(() => { rows()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })) })
  expect(rows()).toHaveLength(1)
  await act(async () => { click('Save draft'); await Promise.resolve() })
  const ids = onSave.mock.calls.at(-1)?.[1].pages[0].doc.content.map((block: { props: { id?: string } }) => block.props.id)
  expect(ids).toHaveLength(1)
  expect(ids?.[0]).not.toBe('cards')
})
