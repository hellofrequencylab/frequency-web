'use client'

import { useEffect } from 'react'

// THE CELESTIAL DESIGN PAGES' BEHAVIOUR (public, LIVE-4348): the same three states the private Celestial Table island keeps
// (components/sites/celestial-table-behaviour.tsx, which only looks for its own root), on the public root. The phone menu opens
// and closes its sheet, the mini bar shows once the masthead has scrolled away, and things marked data-wax ease into view (they
// simply show under reduced motion).
export function CelestialBehaviour() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('[data-house-theme="celestial"].ct-root')
    if (!root) return
    const offs: (() => void)[] = []
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-menu-toggle]')) {
      const toggle = () => {
        const sheet = document.getElementById(b.getAttribute('aria-controls') ?? '')
        if (!sheet) return
        const open = b.getAttribute('aria-expanded') === 'true'
        b.setAttribute('aria-expanded', String(!open))
        sheet.hidden = open
      }
      b.addEventListener('click', toggle)
      offs.push(() => b.removeEventListener('click', toggle))
    }
    const watchers: IntersectionObserver[] = []
    const canWatch = 'IntersectionObserver' in window
    const mast = root.querySelector('.ct-mast')
    if (canWatch && mast) {
      const bars = root.querySelectorAll<HTMLElement>('[data-minibar]')
      const io = new IntersectionObserver((es) => { for (const e of es) bars.forEach((bar) => bar.classList.toggle('is-on', !e.isIntersecting && e.boundingClientRect.bottom < 0)) })
      io.observe(mast)
      watchers.push(io)
    }
    const waxed = root.querySelectorAll<HTMLElement>('[data-wax]')
    if (!canWatch || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) waxed.forEach((el) => el.classList.add('is-in'))
    else {
      const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target) } }, { threshold: 0.15 })
      waxed.forEach((el) => { el.classList.add('ct-wax'); io.observe(el) })
      watchers.push(io)
    }
    return () => { offs.forEach((f) => f()); watchers.forEach((o) => o.disconnect()) }
  }, [])
  return null
}
