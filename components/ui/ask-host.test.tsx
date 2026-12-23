// @vitest-environment jsdom
import { act, startTransition } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { askConfirm, askText, hasAskHost } from '@/lib/ui/ask'
import { AskHost } from './ask-host'
import { ConfirmSubmitButton } from './confirm-submit-button'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let box: HTMLDivElement
let root: Root
let sent = 0
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 5)) })
const dialog = () => document.querySelector<HTMLElement>('[role=dialog]')
const button = (name: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === name)!
const press = (name: string) => act(async () => button(name).click())

beforeEach(async () => {
  sent = 0
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
  await act(async () => root.render(
    <>
      <form onSubmit={(e) => { e.preventDefault(); sent += 1 }}><ConfirmSubmitButton confirm="Delete this listing? It cannot come back." label="Delete listing" /></form>
      <AskHost />
    </>,
  ))
})
afterEach(async () => {
  await act(async () => root.unmount())
  box.remove()
})

describe('AskHost', () => {
  it('is empty at rest: no dialog until something asks', () => {
    expect(hasAskHost()).toBe(true)
    expect(dialog()).toBeNull()
  })

  it('answers yes from the named button and closes', async () => {
    const answer = askConfirm('Remove this step? It is gone for everyone.')
    await tick()
    expect(dialog()!.textContent).toContain('It is gone for everyone.')
    await press('Remove')
    expect(await answer).toBe(true)
    expect(dialog()).toBeNull()
  })

  it('puts focus on the way out when the answer destroys something', async () => {
    const answer = askConfirm('Delete this code?')
    await tick()
    expect(document.activeElement).toBe(button('Cancel'))
    await press('Cancel')
    expect(await answer).toBe(false)
  })

  it('takes Escape as a no and keeps it from whatever is underneath', async () => {
    let leaked = 0
    const under = () => { leaked += 1 }
    document.addEventListener('keydown', under)
    const answer = askConfirm('Delete this code?')
    await tick()
    await act(async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    document.removeEventListener('keydown', under)
    expect(await answer).toBe(false)
    expect(leaked).toBe(0)
  })

  it('asks for text with the current value in the field', async () => {
    const answer = askText('Rename collection', 'Yoga')
    await tick()
    expect(dialog()!.querySelector('input')!.value).toBe('Yoga')
    await press('Save')
    expect(await answer).toBe('Yoga')
  })

  it('shows two asks one after the other', async () => {
    const first = askConfirm('Delete one?')
    const second = askConfirm('Delete two?')
    await tick()
    expect(dialog()!.textContent).toContain('Delete one?')
    await press('Delete')
    expect(dialog()!.textContent).toContain('Delete two?')
    await press('Cancel')
    expect([await first, await second]).toEqual([true, false])
  })

  it('still paints while the asker is in a pending transition', async () => {
    let answered: boolean | null = null
    await act(async () => { startTransition(async () => { answered = await askConfirm('Send this now?') }); await new Promise((r) => setTimeout(r, 5)) })
    expect(dialog()).not.toBeNull()
    await press('Send')
    await tick()
    expect(answered).toBe(true)
  })
})

describe('ConfirmSubmitButton with the dialog mounted', () => {
  it('holds the form until the answer, then sends it once', async () => {
    await press('Delete listing')
    await tick()
    expect(sent).toBe(0)
    await press('Delete')
    await tick()
    expect(sent).toBe(1)
  })
  it('sends nothing on a no', async () => {
    await press('Delete listing')
    await tick()
    await press('Cancel')
    await tick()
    expect(sent).toBe(0)
  })
})
