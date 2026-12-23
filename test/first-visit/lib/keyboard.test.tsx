// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { controlName, keyboardProblems, pressKey, pressTab, renderForKeyboard, tabOrder } from './keyboard'

let view: Awaited<ReturnType<typeof renderForKeyboard>> | undefined
const show = async (ui: ReactNode) => (view = await renderForKeyboard(ui))
afterEach(async () => {
  await view?.unmount()
  view = undefined
})

describe('tab order', () => {
  it('skips what a browser skips and puts one stop on a radio group', async () => {
    const { host } = await show(
      <>
        <a href="#x">Link</a>
        <button disabled>Off</button>
        <fieldset disabled><button>Off by fieldset</button></fieldset>
        <div hidden><button>Hidden</button></div>
        <div style={{ display: 'none' }}><button>Gone</button></div>
        <button tabIndex={-1}>Script only</button>
        <label><input type="radio" name="g" />One</label>
        <label><input type="radio" name="g" defaultChecked />Two</label>
        <details><summary>More</summary><button>Folded</button></details>
        <button>Last</button>
      </>,
    )
    expect(tabOrder(host).map(controlName)).toEqual(['Link', 'Two', 'More', 'Last'])
  })

  it('moves forward, back and around', async () => {
    await show(<><button>A</button><button>B</button></>)
    expect(controlName(await pressTab())).toBe('A')
    expect(controlName(await pressTab())).toBe('B')
    expect(controlName(await pressTab())).toBe('A')
    expect(controlName(await pressTab({ shift: true }))).toBe('B')
  })

  it('leaves focus alone when a handler takes Tab', async () => {
    await show(<><button onKeyDown={(e) => e.key === 'Tab' && e.preventDefault()}>Trap</button><button>Out</button></>)
    await pressTab()
    expect(controlName(await pressTab())).toBe('Trap')
  })
})

describe('activation', () => {
  it('fires a button on Enter and on Space, once each', async () => {
    const click = vi.fn()
    await show(<button onClick={click}>Go</button>)
    await pressTab()
    await pressKey('Enter')
    await pressKey(' ')
    expect(click).toHaveBeenCalledTimes(2)
  })

  it('does not activate a div that only looks like a button', async () => {
    const click = vi.fn()
    await show(<div role="button" tabIndex={0} onClick={click}>Fake</div>)
    await pressTab()
    await pressKey('Enter')
    await pressKey(' ')
    expect(click).not.toHaveBeenCalled()
  })

  it('submits a form from a text field, but not past a disabled submit', async () => {
    const submit = vi.fn((e: { preventDefault(): void }) => e.preventDefault())
    const form = (off: boolean) => <form onSubmit={submit}><input aria-label="Email" /><button disabled={off}>Send</button></form>
    const { rerender } = await show(form(true))
    await pressTab()
    await pressKey('Enter')
    expect(submit).not.toHaveBeenCalled()
    await rerender(form(false))
    await pressKey('Enter')
    expect(submit).toHaveBeenCalledTimes(1)
  })
})

describe('problems', () => {
  it('names each trap and stays quiet on a clean page', async () => {
    const { host, rerender } = await show(
      <><button tabIndex={3}>Jumps</button><button /><span role="button">Mouse only</span></>,
    )
    expect(keyboardProblems(host)).toEqual([
      'positive tabindex on button "Jumps"',
      'button takes focus but has no name',
      'role=button "Mouse only" cannot take focus',
    ])
    await rerender(<label>Email <input /></label>)
    expect(keyboardProblems(host)).toEqual([])
  })
})
