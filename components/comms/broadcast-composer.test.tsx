// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { BroadcastSendInput } from './broadcast-types'
import { BroadcastComposer } from './broadcast-composer'

// LIVE-4646. When one channel failed, the composer kept every channel picked, so pressing Send again
// emailed the whole list a second time. And a dropped connection threw, taking the draft with it.

beforeAll(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }) })
const mounted: (() => void)[] = []
afterEach(() => { mounted.splice(0).forEach((undo) => undo()) })

function mount(send: React.ComponentProps<typeof BroadcastComposer>['send'], extra: Partial<React.ComponentProps<typeof BroadcastComposer>> = {}) {
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  act(() => root.render(
    <BroadcastComposer segments={[{ key: 'all', label: 'Everyone', profileIds: ['a', 'b'] }]} channels={[{ key: 'email', enabled: true }, { key: 'dm', enabled: true }]} send={send} {...extra} />,
  ))
  mounted.push(() => { act(() => root.unmount()); node.remove() })
  const button = (label: string) => [...node.querySelectorAll('button')].find((b) => b.textContent === label)!
  const type = (selector: string, value: string) => act(() => {
    const field = node.querySelector(selector) as HTMLInputElement
    const proto = field.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const press = (label: string) => act(async () => { button(label).click() })
  return { node, button, type, press }
}
async function compose(ui: ReturnType<typeof mount>) {
  ui.type('input', 'Hello')
  ui.type('textarea', 'See you at six')
  await ui.press('Direct Message')
}

describe('sending again after one channel failed', () => {
  it('goes only to the channel that fell short', async () => {
    const send = vi.fn(async (input: BroadcastSendInput) => ({
      data: { results: input.channels.map((channel) => ({ channel, ok: channel === 'email', detail: channel })) },
    }))
    const ui = mount(send)
    await compose(ui)
    await ui.press('Send')
    expect(send.mock.calls[0][0].channels).toEqual(['email', 'dm'])
    expect(ui.button('Email').getAttribute('aria-pressed')).toBe('false')
    await ui.press('Send')
    expect(send.mock.calls[1][0]).toMatchObject({ channels: ['dm'], body: 'See you at six' })
  })
})

describe('a send that never answers', () => {
  it('keeps the draft and warns that it may have gone out', async () => {
    const ui = mount(async () => { throw new Error('Failed to fetch') })
    await compose(ui)
    await ui.press('Send')
    expect(ui.node.textContent).toContain('this may already have gone out')
    expect((ui.node.querySelector('textarea') as HTMLTextAreaElement).value).toBe('See you at six')
  })
  it('does the same for an invitation to the next event', async () => {
    const ui = mount(vi.fn(), { locked: {
      message: 'Messages are closed.', upsell: { text: 'See plans', href: '/plans' },
      reinvite: { targets: [{ id: 'n', title: 'Next', startsAt: null }], send: async () => { throw new Error('Failed to fetch') }, emptyNote: '' },
    } })
    await ui.press('Invite to your next event')
    expect(ui.node.textContent).toContain('this may already have gone out')
  })
})
