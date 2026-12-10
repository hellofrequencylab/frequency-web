'use client'

import { useEffect } from 'react'

// THE CELESTIAL TABLE PAGE'S BEHAVIOUR, ported from the export's bundle.js `hydrate` (its browser half; the sky is drawn on
// the server, celestial-table-public.tsx). The markup is the server's; this island only toggles state:
//   · the phone menu button opens and closes its sheet (aria-expanded, hidden);
//   · the mini bar shows once the masthead has scrolled away above the page;
//   · things marked data-wax wax into view as they enter it, and simply show under reduced motion.
export function CelestialTableBehaviour() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('[data-house-theme="celestial-table"].ct-root')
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
    const observers: IntersectionObserver[] = []
    if ('IntersectionObserver' in window) {
      for (const bar of root.querySelectorAll<HTMLElement>('[data-minibar]')) {
        const mast = (bar.closest('.ct-page') ?? root).querySelector('.ct-mast')
        if (!mast) continue
        const io = new IntersectionObserver((es) => { for (const e of es) bar.classList.toggle('is-on', !e.isIntersecting && e.boundingClientRect.bottom < 0) }, { threshold: 0 })
        io.observe(mast)
        observers.push(io)
      }
    }
    const items = root.querySelectorAll<HTMLElement>('[data-wax]')
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduce || !('IntersectionObserver' in window)) items.forEach((el) => el.classList.add('is-in'))
    else {
      const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target) } }, { threshold: 0.15 })
      items.forEach((el) => { el.classList.add('ct-wax'); io.observe(el) })
      observers.push(io)
    }
    return () => { offs.forEach((f) => f()); observers.forEach((o) => o.disconnect()) }
  }, [])
  return null
}
