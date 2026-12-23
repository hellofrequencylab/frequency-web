// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MindmapStudio } from './studio'
import { mapAction, saveTeamMapAction } from '@/app/(main)/apps/mindmap-studio/actions'
import { parseNotes } from '@/lib/mindmap-studio/model'

vi.mock('@/app/(main)/apps/mindmap-studio/actions', () => ({ mapAction: vi.fn(), saveTeamMapAction: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
const request = vi.mocked(mapAction)
const capacity = { maps: 12, versions: 8 }
let host: HTMLDivElement
let root: ReturnType<typeof createRoot>
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  request.mockReset()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<MindmapStudio profileId="current" />))
})
afterEach(() => {
  act(() => root.unmount()); host.remove()
  vi.unstubAllGlobals(); vi.restoreAllMocks()
})

function button(label: string) {
  const found = [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === label || b.getAttribute('aria-label') === label)
  expect(found, label).toBeTruthy()
  return found!
}
async function click(label: string) {
  const target = button(label)
  await act(async () => target.click())
}
async function type(selector: string, value: string) {
  const el = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('Mindmap workspace', () => {
  it('builds a styled map from answers, saves it as an ordinary map and lets the answers change', async () => {
    expect(host.textContent).toContain('What do you want to map?')
    await click('ProjectFrom the first idea to the finished thing.')
    await click('Next')
    // A map needs a name before the next question.
    expect(button('Next').disabled).toBe(true)
    await type('form input', 'Community garden')
    await click('Next'); await click('Next')
    await click('Remove Launch')
    await click('Budget')
    await click('Next')
    await type('form textarea', 'Walk the site\nAsk the neighbors')
    for (let part = 0; part < 4; part++) await click('Next')
    expect(host.textContent).toContain('Which colors should it use?')
    await click('Finish my map')
    expect(host.querySelector('iframe')?.title).toBe('Community garden map')
    expect(host.querySelector('iframe')?.getAttribute('sandbox')).not.toContain('allow-same-origin')
    request.mockResolvedValueOnce({ type: 'error', message: 'Not saved.' })
    await click('Save map')
    const sent = JSON.stringify(request.mock.calls[0])
    for (const text of ['Community garden', 'Walk the site', 'Ask the neighbors', 'Budget']) expect(sent).toContain(text)
    expect(sent).not.toContain('Launch')
    await click('Change my answers')
    expect(host.querySelector<HTMLInputElement>('form input')!.value).toBe('Community garden')
    await type('form input', 'Corner garden')
    for (let step = 0; step < 7; step++) await click('Next')
    await click('Finish my map')
    expect(host.querySelector('iframe')?.title).toBe('Corner garden map')
    await click('Edit details')
    expect(host.querySelector('iframe')).toBeNull()
    await click('View styled map')
    expect(host.querySelector('iframe')).toBeTruthy()
  })
  it('previews a map before saving, edits, folds, undoes, redoes and keeps an export on failure', async () => {
    await click('Start from notes')
    await click('Try an example')
    expect(host.textContent).toContain('2 connections')
    await click('Use this map')
    await click('Meet nearby')
    await click('Collapse')
    expect(host.querySelector('[data-idea="n2"]')).toBeNull()
    await click('Undo')
    expect(host.querySelector('[data-idea="n2"]')).toBeTruthy()
    await click('Redo')
    expect(host.querySelector('[data-idea="n2"]')).toBeNull()
    await click('Expand')
    const input = host.querySelector<HTMLInputElement>('input[name="label"]')!
    input.value = 'Neighborhood table'
    await click('Apply edits')
    expect(host.querySelector('[data-idea="n1"]')?.textContent).toContain('Neighborhood table')
    await click('Outline')
    expect(host.textContent).toContain('Neighborhood table')
    expect(request).not.toHaveBeenCalled()
    request.mockRejectedValueOnce(new Error('offline'))
    await click('Save map')
    expect(request).toHaveBeenCalledWith('current', expect.objectContaining({ type: 'save', head: null }))
    expect(host.textContent).toContain('Export a copy')
    expect(host.textContent).toContain('Unsaved changes')
  })
  it('follows a link into a folded branch without opening unrelated branches', async () => {
    await click('Start from notes')
    await click('Try an example')
    await click('Use this map')
    await click('Open the doors')
    await click('Collapse')
    await click('Stay connected')
    await click('Collapse')
    await click('Pick a date')
    await click('Go to Book the room')
    expect(host.querySelector<HTMLInputElement>('input[name="label"]')!.value).toBe('Book the room')
    expect(host.querySelector('[data-idea="n5"]')).toBeTruthy()
    expect(host.querySelector('[data-idea="n8"]')).toBeNull()
    await click('Undo')
    expect(host.querySelector('[data-idea="n5"]')).toBeNull()
    expect(request).not.toHaveBeenCalled()
  })
  it('previews a prior revision, then appends against the current head only after Save', async () => {
    const map = parseNotes('Older', 'Ideas')
    const current = { slot: 4, revision: 2, token: 'latest' }
    const savedAt = '2026-12-20T12:00:00.000Z'
    request.mockResolvedValueOnce({ type: 'list', items: [{ ...current, title: 'Current', savedAt, revisions: [2, 1], shared: false, team: null }], capacity, spaces: [] })
      .mockResolvedValueOnce({ type: 'read', entry: { slot: 4, token: 'earlier', revision: 1, map, savedAt, mapId: null } })
      .mockResolvedValueOnce({ type: 'save', entry: { ...current, token: 'new', revision: 3, map, savedAt, mapId: null }, trimFailed: false })
    await click('My maps')
    const picker = host.querySelector<HTMLSelectElement>('select[aria-label="History of Current"]')!
    await act(async () => { picker.value = '1'; picker.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(request).toHaveBeenCalledTimes(2)
    expect(host.textContent).toContain('Previewing revision 1')
    await click('Save map')
    expect(request).toHaveBeenLastCalledWith('current', { type: 'save', map, head: current })
    expect(host.textContent).toContain('Saved revision 3')
  })
  it('imports notes, reorders a branch, edits a connection and round-trips the export', async () => {
    const exports: Blob[] = []
    vi.stubGlobal('confirm', () => true)
    // jsdom has no object URLs. Capture what the Export button would have downloaded.
    Object.assign(URL, { createObjectURL: (blob: Blob) => { exports.push(blob); return 'blob:local' }, revokeObjectURL: () => {} })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await click('Start from notes')
    await type('input[placeholder="My next project"]', 'Dinner')
    await type('textarea', '# Venue\n- Book the room\n# Guests\n- Invite friends\nBook the room -> Invite friends')
    expect(host.textContent).toContain('4 ideas · 1 connections')
    await click('Use this map')
    const order = () => [...host.querySelectorAll('[data-idea]')].map(b => b.textContent)
    expect(order()).toEqual(['Dinner', 'Venue', 'Book the room', 'Guests', 'Invite friends'])
    await click('Guests')
    expect(host.textContent).toContain('2 of 2 around this branch')
    await click('Move earlier')
    expect(order()).toEqual(['Dinner', 'Guests', 'Invite friends', 'Venue', 'Book the room'])
    expect(button('Move earlier').disabled).toBe(true)
    await click('Book the room')
    expect(button('Go to Invite friends').textContent).toContain('→ Invite friends')
    await click('Reverse connection with Invite friends')
    expect(button('Go to Invite friends').textContent).toContain('← Invite friends')
    host.querySelector<HTMLInputElement>('input[aria-label="Label for connection with Invite friends"]')!.value = 'after'
    await click('Relabel connection with Invite friends')
    expect(button('Go to Invite friends').textContent).toContain('· after')
    await click('Export map')
    const first = await exports[0].text()
    expect(JSON.parse(first).links).toEqual([{ from: 'n4', to: 'n2', label: 'after' }])
    await click('New')
    await click('Start from notes')
    const picker = host.querySelector<HTMLInputElement>('input[type="file"]')!
    Object.defineProperty(picker, 'files', { value: [new File([first], 'Dinner.json')], configurable: true })
    await act(async () => { picker.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 20)) })
    expect(order()).toEqual(['Dinner', 'Guests', 'Invite friends', 'Venue', 'Book the room'])
    await click('Export map')
    expect(await exports[1].text()).toBe(first)
    expect(request).not.toHaveBeenCalled()
  })
  it('recovers a save that lost to another tab without dropping either copy', async () => {
    const savedAt = '2026-12-20T12:00:00.000Z'
    const mapId = '33333333-3333-4333-8333-333333333333'
    const theirs = parseNotes('Neighborhood gathering', 'Saved in the other tab')
    const other = { slot: 2, revision: 5, token: 'theirs', savedAt, map: theirs, mapId }
    await click('Start from notes')
    await click('Try an example')
    await click('Use this map')
    request.mockResolvedValueOnce({ type: 'save', entry: { ...other, revision: 4, token: 'base' }, trimFailed: false })
    await click('Save map')
    await click('Meet nearby')
    await click('Collapse')
    request.mockResolvedValueOnce({ type: 'error', message: 'Changed elsewhere.', conflict: { latest: other } })
    await click('Save map')
    expect(request).toHaveBeenLastCalledWith('current', expect.objectContaining({ head: { slot: 2, revision: 4, token: 'base' } }))
    const alert = host.querySelector('[role="alert"]')!
    expect(alert.textContent).toContain('Nothing was overwritten')
    expect(host.textContent).toContain('Unsaved changes')
    expect(host.querySelector('[data-idea="n2"]')).toBeNull()
    // Look at the other copy, then come back to this one.
    await click('Open the other version')
    expect(host.textContent).toContain('Saved in the other tab')
    expect(host.textContent).toContain('Saved · v5')
    await click('Undo')
    expect(host.textContent).not.toContain('Saved in the other tab')
    expect(host.textContent).toContain('Unsaved changes')
    request.mockResolvedValueOnce({ type: 'save', entry: { ...other, revision: 6, token: 'mine' }, trimFailed: false })
    await click('Save map')
    const sent = request.mock.calls.at(-1)![1]
    expect(sent).toMatchObject({ type: 'save', head: { slot: 2, revision: 5, token: 'theirs' } })
    expect(sent.type === 'save' && sent.map.ideas.find(n => n.id === 'n1')?.folded).toBe(true)
    expect(host.textContent).toContain('Saved revision 6')
    expect(host.querySelector('[role="alert"]')).toBeNull()
  })
  it('offers the next revision, a separate map or a new map straight from the conflict notice', async () => {
    const savedAt = '2026-12-20T12:00:00.000Z'
    const map = parseNotes('Plan', 'Idea')
    const entry = { slot: 3, revision: 1, token: 'base', savedAt, map, mapId: null }
    await click('Start from notes')
    await click('Try an example')
    await click('Use this map')
    request.mockResolvedValueOnce({ type: 'save', entry, trimFailed: false })
    await click('Save map')
    await click('Meet nearby')
    await click('Collapse')
    request.mockResolvedValueOnce({ type: 'error', message: 'Changed elsewhere.', conflict: { latest: { ...entry, revision: 2, token: 'theirs' } } })
    await click('Save map')
    request.mockResolvedValueOnce({ type: 'error', message: 'You have 12 saved maps. Export a copy before removing a map to make room.' })
    await click('Save mine as a separate map')
    expect(request).toHaveBeenLastCalledWith('current', expect.objectContaining({ type: 'save', head: null }))
    expect(host.querySelector('[role="alert"]')).toBeTruthy()
    request.mockResolvedValueOnce({ type: 'error', message: 'Changed elsewhere.', conflict: { latest: null } })
    await click('Save mine as revision 3')
    expect(request).toHaveBeenLastCalledWith('current', expect.objectContaining({ head: { slot: 3, revision: 2, token: 'theirs' } }))
    expect(host.querySelector('[role="alert"]')!.textContent).toContain('removed somewhere else')
    expect(host.textContent).toContain('Unsaved changes')
    request.mockResolvedValueOnce({ type: 'save', entry: { ...entry, slot: 1 }, trimFailed: false })
    await click('Save as a new map')
    expect(request).toHaveBeenLastCalledWith('current', expect.objectContaining({ type: 'save', head: null }))
    expect(host.querySelector('[role="alert"]')).toBeNull()
    expect(host.textContent).toContain('Saved · v1')
  })
  it('states the allowance the server reports for this account, and the base numbers until it has', async () => {
    const status = () => host.querySelector('[role=status]')!.textContent
    expect(status()).toBe('Private to your account. Keep up to 12 maps and the last 8 saved revisions of each.')
    request.mockResolvedValueOnce({ type: 'list', items: [], capacity: { maps: 24, versions: 16 }, spaces: [] })
    await click('My maps')
    expect(status()).toBe('Private to your account. Keep up to 24 maps and the last 16 saved revisions of each.')
    await click('Close maps')
    request.mockResolvedValueOnce({ type: 'list', items: [], capacity, spaces: [] })
    await click('My maps')
    expect(status()).toBe('Private to your account. Keep up to 12 maps and the last 8 saved revisions of each.')
  })
  it('creates a view link once and turns it off from My maps', async () => {
    const item = { slot: 4, revision: 2, token: 'latest', title: 'Current', savedAt: '2026-12-20T12:00:00.000Z', revisions: [2], shared: false, team: null }
    request.mockResolvedValueOnce({ type: 'list', items: [item], capacity, spaces: [] })
      .mockResolvedValueOnce({ type: 'share', slot: 4, link: 'S'.repeat(43) })
      .mockResolvedValueOnce({ type: 'unshare', slot: 4 })
    await click('My maps')
    await click('Create view link for Current')
    expect(request).toHaveBeenLastCalledWith('current', { type: 'share', head: { slot: 4, revision: 2, token: 'latest' } })
    const shown = host.querySelector<HTMLInputElement>('input[readonly]')!
    expect(shown.value).toBe(location.origin + '/apps/mindmap-studio?shared=' + 'S'.repeat(43))
    expect(host.textContent).toContain('until you turn it off')
    await click('Turn off view link for Current')
    expect(request).toHaveBeenLastCalledWith('current', { type: 'unshare', slot: 4 })
    expect(host.querySelector('input[readonly]')).toBeNull()
    expect(host.textContent).toContain('no longer opens this map')
    expect(button('Create view link for Current')).toBeTruthy()
  })
  it('replaces a view link from My maps and shows only the new one, with no account id in the address', async () => {
    const item = { slot: 4, revision: 2, token: 'latest', title: 'Current', savedAt: '2026-12-20T12:00:00.000Z', revisions: [2], shared: true, team: null }
    const next = 'N'.repeat(43)
    request.mockResolvedValueOnce({ type: 'list', items: [item], capacity, spaces: [] })
      .mockResolvedValueOnce({ type: 'share', slot: 4, link: next })
      .mockResolvedValueOnce({ type: 'error', message: 'Could not confirm the old link is off. Reopen My maps to check.' })
    await click('My maps')
    // A link made earlier is never shown again, so there is nothing to copy until it is replaced.
    expect(host.querySelector('input[readonly]')).toBeNull()
    await click('Replace view link for Current')
    expect(request).toHaveBeenLastCalledWith('current', { type: 'rotate', head: { slot: 4, revision: 2, token: 'latest' } })
    const shown = host.querySelector<HTMLInputElement>('input[readonly]')!
    expect(shown.value).toBe(location.origin + '/apps/mindmap-studio?shared=' + next)
    expect(shown.value).not.toContain('current')
    expect(host.textContent).toContain('The old link no longer opens this map')
    expect(button('Turn off view link for Current')).toBeTruthy()
    // A replacement that could not be confirmed says so and keeps the buttons to try again.
    await click('Replace view link for Current')
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Could not confirm the old link is off')
    expect(button('Replace view link for Current')).toBeTruthy()
  })
  it('offers a to-do from a branch only once the map is saved, and from each saved map in My maps', async () => {
    await click('Start from notes')
    await click('Try an example')
    await click('Use this map')
    await click('Meet nearby')
    // Unsaved work would be lost by leaving, so there is no link yet, only what to do first.
    expect(host.textContent).toContain('Save this map to propose a to-do from this branch.')
    expect(host.querySelector('a[href*="/to-dos"]')).toBeNull()
    const entry = { slot: 3, revision: 1, token: 'saved', savedAt: '2026-12-20T12:00:00.000Z', mapId: 'm', map: parseNotes('x', 'y') }
    request.mockResolvedValueOnce({ type: 'save', entry, trimFailed: false })
    await click('Save map')
    const link = host.querySelector<HTMLAnchorElement>('a[href*="/to-dos"]')!
    expect(link.textContent).toBe('Propose a to-do')
    expect(link.getAttribute('href')).toBe('/apps/mindmap-studio/to-dos?map=3&idea=n1')
    expect(host.textContent).not.toContain('Save this map to propose')
    const item = { slot: 3, revision: 1, token: 'saved', title: 'Current', savedAt: '2026-12-20T12:00:00.000Z', revisions: [1], shared: false, team: null }
    request.mockResolvedValueOnce({ type: 'list', items: [item], capacity, spaces: [] })
    await click('My maps')
    expect(host.querySelector('a[aria-label="Review to-dos from Current"]')?.getAttribute('href')).toBe('/apps/mindmap-studio/to-dos?map=3')
  })
  it('shares a saved map with a Space only after a plain confirmation, and stops from the same row', async () => {
    const head = { slot: 4, revision: 2, token: 'latest' }
    const item = { ...head, title: 'Current', savedAt: '2026-12-20T12:00:00.000Z', revisions: [2], shared: false, team: null }
    const space = { id: 's1', name: 'Sample Studio' }
    request.mockResolvedValueOnce({ type: 'list', items: [item], capacity, spaces: [space] })
      .mockResolvedValueOnce({ type: 'team', slot: 4, space: { ...space, access: 'edit' } })
      .mockResolvedValueOnce({ type: 'team', slot: 4, space: null })
    await click('My maps')
    expect(host.querySelector('a[href="/apps/mindmap-studio/team"]')).toBeTruthy()
    const pick = async () => {
      const el = host.querySelector<HTMLSelectElement>('select[aria-label="Share Current with a Space"]')!
      await act(async () => { el.value = 'edit:s1'; el.dispatchEvent(new Event('change', { bubbles: true })) })
    }
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await pick()
    expect(ask.mock.calls[0][0]).toContain('their saves change your map')
    expect(request).toHaveBeenCalledTimes(1)
    ask.mockReturnValue(true)
    await pick()
    expect(request).toHaveBeenLastCalledWith('current', { type: 'team', head, spaceId: 's1', access: 'edit' })
    expect(host.querySelector('[role="status"]')?.textContent).toContain('team of Sample Studio can now edit')
    await click('Stop sharing Current with Sample Studio, team can edit')
    expect(request).toHaveBeenLastCalledWith('current', { type: 'unteam', slot: 4 })
    expect(host.querySelector('select[aria-label="Share Current with a Space"]')).toBeTruthy()
  })
  it('edits a map its owner shared, saving to that map and offering nothing that is only the owner’s', async () => {
    const doc = parseNotes('Shared plan', 'Team'), head = { slot: 2, revision: 5, token: 'five' }
    const saveTeam = vi.mocked(saveTeamMapAction).mockReset()
    const team = { space: { id: 's1', name: 'Sample Studio' }, mapId: 'm1', map: doc, head }
    act(() => root.render(<MindmapStudio key="team" profileId="current" team={team} />))
    expect(host.textContent).toContain('Only the owner can delete it or stop sharing')
    const labels = [...host.querySelectorAll('button')].map(b => b.textContent?.trim())
    for (const gone of ['My maps', 'New', 'Save copy']) expect(labels).not.toContain(gone)
    await click('Team')
    expect(host.querySelector('a[href*="/to-dos"]')).toBeNull()
    host.querySelector<HTMLInputElement>('input[name="label"]')!.value = 'Everyone'
    await click('Apply edits')
    saveTeam.mockResolvedValueOnce({ type: 'error', message: 'Changed', conflict: { latest: null } })
      .mockResolvedValueOnce({ type: 'save', entry: { ...head, revision: 6, token: 'six', savedAt: '2026-12-20T12:00:00.000Z', mapId: 'm1', map: doc }, trimFailed: false })
    await click('Save map')
    expect(saveTeam).toHaveBeenLastCalledWith('s1', 'm1', head, expect.objectContaining({ ideas: expect.arrayContaining([expect.objectContaining({ label: 'Everyone' })]) }))
    expect(host.textContent).toContain('Export your copy to keep them')
    expect([...host.querySelectorAll('button')].map(b => b.textContent?.trim())).not.toContain('Save as a new map')
    await click('Save map')
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Saved revision 6. Its owner and the team of Sample Studio see it now.')
    expect(request).not.toHaveBeenCalled()
  })
})
