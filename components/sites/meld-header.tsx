'use client'

import { useEffect } from 'react'

// THE MELD HEADER'S BEHAVIOUR (LIVE-3383), ported from the export's bundle.js `headerOnScroll` and the Header template's
// phone sheet. The markup is the server's (meld-public.tsx); this island only toggles classes and the sheet. At the top the
// header sits clear (`is-top`); once scrolled it settles (`is-scrolled`); reading down past the hero it tucks away
// (`is-tucked`) and any scroll up brings it back. It never tucks while the sheet is open or focus is inside it.
export function MeldHeaderBehaviour() {
  useEffect(() => {
    const header = document.querySelector<HTMLElement>('[data-house-theme="meld"] .m-hdr')
    if (!header) return
    const button = header.querySelector<HTMLButtonElement>('.m-hdr__menu')
    const sheet = header.querySelector<HTMLElement>('.m-menu')
    const toggle = () => {
      const open = button?.getAttribute('aria-expanded') !== 'true'
      button?.setAttribute('aria-expanded', String(open))
      button?.setAttribute('aria-label', open ? 'Close menu' : 'Open menu')
      if (sheet) sheet.hidden = !open
    }
    button?.addEventListener('click', toggle)
    let last = window.scrollY
    let ticking = false
    const update = () => {
      const y = window.scrollY
      const d = y - last
      const open = button?.getAttribute('aria-expanded') === 'true' || header.contains(document.activeElement)
      header.classList.toggle('is-top', y < 8)
      header.classList.toggle('is-scrolled', y >= 8)
      if (open || y < 160 || d < -4) header.classList.remove('is-tucked')
      else if (d > 6) header.classList.add('is-tucked')
      last = y
      ticking = false
    }
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update) } }
    window.addEventListener('scroll', onScroll, { passive: true })
    update()
    return () => { button?.removeEventListener('click', toggle); window.removeEventListener('scroll', onScroll) }
  }, [])
  return null
}
