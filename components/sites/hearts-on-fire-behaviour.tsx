'use client'

import { useEffect } from 'react'

// THE HEARTS ON FIRE PAGES' BEHAVIOUR, ported from the export's React state (website/app). The markup is the server's
// (hearts-on-fire-public.tsx), with every state the export can show saved beside it as a <template>; this island only
// moves between them, morphing the live nodes in place so the export's own CSS transitions run:
//   · Program: a PULSE beat button shows that beat (Program.jsx `setBeat`).
//   · The Year: the season ring follows the reader down the page, turns, and recolours the page's accent; a season in the
//     ring or the list scrolls to it (Year.jsx: the 45% line, `jump` with a 110px offset).

const SEASONS = ['winter', 'spring', 'summer', 'fall'] as const

function morph(a: Node, b: Node) {
  if (a.nodeType === Node.TEXT_NODE || a.nodeType === Node.COMMENT_NODE) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return }
  if (a.nodeName !== b.nodeName || a.childNodes.length !== b.childNodes.length) { (a as Element).replaceWith(b.cloneNode(true)); return }
  const ea = a as Element, eb = b as Element
  for (const at of [...eb.attributes]) if (ea.getAttribute(at.name) !== at.value) ea.setAttribute(at.name, at.value)
  for (const at of [...ea.attributes]) if (!eb.hasAttribute(at.name)) ea.removeAttribute(at.name)
  a.childNodes.forEach((child, i) => morph(child, b.childNodes[i]))
}

function show(root: HTMLElement, part: string, state: string) {
  const live = root.querySelector(`[data-hof-var="${part}"]`)
  const tpl = root.querySelector<HTMLTemplateElement>(`template[data-hof-state="${part}-${state}"]`)
  const next = tpl?.content.firstElementChild
  if (live && next) morph(live, next)
}

export function HofBehaviour() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('[data-house-theme="hearts-on-fire"].hof-page')
    if (!root) return
    const onClick = (e: MouseEvent) => {
      const t = e.target as Element
      const beatBtn = t.closest('[data-hof-var="beat"] button')
      if (beatBtn) {
        const all = [...root.querySelectorAll('[data-hof-var="beat"] button')]
        show(root, 'beat', String(all.indexOf(beatBtn)))
        return
      }
      const season = t.closest('[data-hof-season]')?.getAttribute('data-hof-season')
      const article = season && document.getElementById(`season-${season}`)
      if (article) {
        e.preventDefault()
        window.scrollTo({ top: article.getBoundingClientRect().top + window.scrollY - 110, behavior: 'smooth' })
      }
    }
    root.addEventListener('click', onClick)
    let raf = 0
    let active = ''
    const year = root.querySelector('[data-hof-var="year"]')
    const update = () => {
      raf = 0
      const line = window.innerHeight * 0.45
      let cur: string = SEASONS[0]
      for (const id of SEASONS) { const el = document.getElementById(`season-${id}`); if (el && el.getBoundingClientRect().top <= line) cur = id }
      if (cur === active) return
      active = cur
      show(root, 'year', cur)
      root.dataset.season = cur
    }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update) }
    if (year) {
      window.addEventListener('scroll', onScroll, { passive: true })
      window.addEventListener('resize', onScroll)
      update()
    }
    return () => {
      root.removeEventListener('click', onClick)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (raf) cancelAnimationFrame(raf)
      if (root.dataset.seasonNow) root.dataset.season = root.dataset.seasonNow
    }
  }, [])
  return null
}
