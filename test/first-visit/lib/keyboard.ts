import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

// Keyboard and focus helpers for a component rendered in jsdom. jsdom has no layout and does not
// move focus on Tab or click on Enter, so these follow the browser's rules by hand. They prove
// order, reachability and activation. They cannot prove that a focus ring is VISIBLE, that a control
// is on screen, or anything about touch: that needs a real browser.

const CANDIDATES =
  'a[href], area[href], button, input, select, textarea, summary, iframe, audio[controls], video[controls], [contenteditable=""], [contenteditable="true"], [tabindex]'

function hidden(el: Element): boolean {
  for (let n: Element | null = el; n; n = n.parentElement) {
    if (n.hasAttribute('hidden') || n.hasAttribute('inert')) return true
    const style = getComputedStyle(n)
    if (style.display === 'none') return true
    // A closed <details> shows its own first <summary> and nothing else.
    const parent: Element | null = n.parentElement
    if (parent?.tagName === 'DETAILS' && !parent.hasAttribute('open') && n !== parent.querySelector(':scope > summary')) return true
  }
  return ['hidden', 'collapse'].includes(getComputedStyle(el).visibility)
}

/** Everything Tab stops on, in the order it stops there. */
export function tabOrder(root: ParentNode = document): HTMLElement[] {
  const all = [...root.querySelectorAll<HTMLElement>(CANDIDATES)].filter(
    (el) => el.tabIndex >= 0 && !el.matches(':disabled') && !(el instanceof HTMLInputElement && el.type === 'hidden') && !hidden(el),
  )
  const radios = all.filter((el) => {
    if (!(el instanceof HTMLInputElement) || el.type !== 'radio' || !el.name) return true
    const group = all.filter((o): o is HTMLInputElement =>
      o instanceof HTMLInputElement && o.type === 'radio' && o.name === el.name && o.form === el.form)
    return el === (group.find((o) => o.checked) ?? group[0])
  })
  const positive = radios.filter((el) => el.tabIndex > 0).sort((a, b) => a.tabIndex - b.tabIndex)
  return [...positive, ...radios.filter((el) => el.tabIndex === 0)]
}

const target = (): HTMLElement => (document.activeElement as HTMLElement | null) ?? document.body

function keyEvent(type: 'keydown' | 'keyup', key: string, init: KeyboardEventInit = {}) {
  return new KeyboardEvent(type, { key, bubbles: true, cancelable: true, ...init })
}

/** Press Tab. Respects a handler that takes the key over, such as a focus trap. Wraps at the end. */
export async function pressTab(opts: { shift?: boolean } = {}): Promise<HTMLElement> {
  await act(async () => {
    const from = target()
    const proceed = from.dispatchEvent(keyEvent('keydown', 'Tab', { shiftKey: !!opts.shift }))
    if (proceed) {
      const order = tabOrder()
      if (order.length === 0) return
      const at = order.indexOf(from)
      const next = opts.shift ? (at <= 0 ? order.length - 1 : at - 1) : (at + 1) % order.length
      order[next]!.focus()
    }
    target().dispatchEvent(keyEvent('keyup', 'Tab', { shiftKey: !!opts.shift }))
  })
  return target()
}

const TEXT_INPUT = /^(?:text|email|search|url|tel|password|number|date|time|datetime-local|month|week)$/

/** Press a key on the focused element, with the browser's own Enter and Space behaviour. */
export async function pressKey(key: string, init: KeyboardEventInit = {}): Promise<void> {
  await act(async () => {
    const el = target()
    const down = el.dispatchEvent(keyEvent('keydown', key, init))
    const toggles = el instanceof HTMLInputElement && /^(?:checkbox|radio)$/.test(el.type)
    const presses = el.matches('button, summary') || (el instanceof HTMLInputElement && /^(?:button|submit|reset)$/.test(el.type))
    if (down && key === 'Enter') {
      if (presses || el.matches('a[href]')) el.click()
      else if (el instanceof HTMLInputElement && (toggles || TEXT_INPUT.test(el.type)) && el.form) {
        const submit = el.form.querySelector<HTMLElement>('button:not([type]), [type="submit"]')
        if (!submit) el.form.requestSubmit()
        else if (!submit.matches(':disabled')) submit.click()
      }
    }
    const up = target().dispatchEvent(keyEvent('keyup', key, init))
    if (down && up && key === ' ' && (presses || toggles)) el.click()
  })
}

/** A short name for a control, for readable failures. Not a full accessible-name computation. */
export function controlName(el: Element): string {
  const labelled = el.getAttribute('aria-labelledby')?.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
  const label = 'labels' in el ? [...((el as HTMLInputElement).labels ?? [])].map((l) => l.textContent).join(' ') : ''
  return (labelled || el.getAttribute('aria-label') || label || el.textContent || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim()
}

/** Problems a keyboard user would hit. Empty means none of these were found, not that it is accessible. */
export function keyboardProblems(root: ParentNode): string[] {
  const problems: string[] = []
  for (const el of tabOrder(root)) {
    const tag = el.tagName.toLowerCase()
    if (el.tabIndex > 0) problems.push(`positive tabindex on ${tag} "${controlName(el)}"`)
    if (!controlName(el)) problems.push(`${tag} takes focus but has no name`)
  }
  for (const el of root.querySelectorAll<HTMLElement>('[role="button"], [role="link"], [role="switch"], [role="checkbox"]')) {
    if (!hidden(el) && el.tabIndex < 0 && !el.hasAttribute('tabindex') && el.getAttribute('aria-disabled') !== 'true') {
      problems.push(`role=${el.getAttribute('role')} "${controlName(el)}" cannot take focus`)
    }
  }
  return problems
}

/** Render into the real document (focus needs it) and clean up after. */
export async function renderForKeyboard(ui: ReactNode) {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  await act(async () => root.render(ui))
  return {
    host,
    rerender: (next: ReactNode) => act(async () => root.render(next)),
    async unmount() {
      await act(async () => root.unmount())
      host.remove()
    },
  }
}
