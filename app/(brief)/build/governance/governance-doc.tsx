'use client'

import { useEffect, useRef } from 'react'

// Hydrates the generated markup of /build/governance and /build/governance/coo (governance-html.ts,
// coo/coo-html.ts). Server-rendered complete; this adds the two behaviours the design asks for:
//   1. "Who holds what" tabs as a real tablist: click, arrow keys / Home / End, the rail sub-links
//      (data-pick) and a ?tab=janitor|council|labs|foundation link each select a panel.
//   2. Scroll-spy on the "On this page" rail: the section in view gets the .on bar.
const TAB_KEYS: Record<string, string> = { janitor: 'j', council: 'c', labs: 'l', foundation: 'f' }

export function GovernanceDoc({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = ref.current
    if (!host) return
    const tabs = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="tab"][data-pick]'))
    const panels = Array.from(host.querySelectorAll<HTMLElement>('[role="tabpanel"][data-tab]'))

    const select = (key: string, focus = false) => {
      if (!tabs.some((t) => t.dataset.pick === key)) return
      for (const p of panels) p.hidden = p.dataset.tab !== key
      for (const t of tabs) {
        const on = t.dataset.pick === key
        t.classList.toggle('on', on)
        t.setAttribute('aria-selected', String(on))
        t.tabIndex = on ? 0 : -1
        if (on && focus) t.focus()
      }
    }

    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-pick]')
      if (el?.dataset.pick) select(el.dataset.pick)
    }
    const onKey = (e: KeyboardEvent) => {
      const t = (e.target as HTMLElement).closest<HTMLButtonElement>('[role="tab"]')
      if (!t) return
      const i = tabs.indexOf(t)
      const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null
      if (next === null) return
      e.preventDefault()
      const k = tabs[(next + tabs.length) % tabs.length]?.dataset.pick
      if (k) select(k, true)
    }
    host.addEventListener('click', onClick)
    host.addEventListener('keydown', onKey)

    const fromQuery = TAB_KEYS[new URLSearchParams(window.location.search).get('tab') ?? '']
    if (fromQuery) select(fromQuery)

    // Scroll-spy: the last rail target whose top has passed 40% of the viewport is "on".
    const links = Array.from(host.querySelectorAll<HTMLAnchorElement>('.toc a[href^="#"]:not(.sub)'))
    const targets = links
      .map((a) => ({ a, el: host.querySelector<HTMLElement>(a.getAttribute('href') ?? '') }))
      .filter((x): x is { a: HTMLAnchorElement; el: HTMLElement } => !!x.el)
    let raf = 0
    const spy = () => {
      raf = 0
      const line = window.innerHeight * 0.4
      let cur = targets[0]
      for (const t of targets) if (t.el.getBoundingClientRect().top <= line) cur = t
      for (const t of targets) {
        const on = t === cur
        t.a.classList.toggle('on', on)
        if (on) t.a.setAttribute('aria-current', 'location')
        else t.a.removeAttribute('aria-current')
      }
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(spy)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    spy()

    return () => {
      host.removeEventListener('click', onClick)
      host.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])

  return <div ref={ref} className="contents" dangerouslySetInnerHTML={{ __html: html }} />
}
