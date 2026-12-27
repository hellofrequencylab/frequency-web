'use client'

import { useEffect, useRef } from 'react'
import type { Data } from '@/lib/page-editor/types'
import { isElementName } from '@/lib/sites/element-layout'
import { elementAt, elementLabel, findElement, sectionElements, type LayerElement } from '@/lib/sites/editor/element-sync'
import { sectionDeviceLayout } from '@/lib/sites/editor/layout'
import type { Device, SectionDisplay } from '@/lib/sites/editor/state'
import { isKitSectionKey, kitPlacementCss } from '@/lib/sites/theme-sections'
import { attachElementHandles } from './element-handles'

// KIT EDITING (LIVE-4638). The private theme sites (Daniel Tyack, Conscious Copper Armory, Alloy) are drawn by their own kit, not
// the block document, so the canvas's section wrapper never reaches them. This hook gives their kit sections the same picking
// and moving the registry sections have, straight on the drawn page: a click picks the kit section (`data-theme-section`) and
// the named element under it, the picked section reports its elements to the rail and gets the shared element handles
// (element-handles.ts), and the draft's placements are drawn by the same sheet the public page uses (lib/sites/theme-sections).
// `host` is where the kit is drawn: the canvas root for the Daniel Tyack preview, or the document of the real public page the
// Copper Armory and Alloy previews frame (same origin). Placements live on the home page's document (`kitDoc`).

/** Editor chrome inside a kit page. The kit frames carry none of the canvas tokens, so each colour falls back to a system colour. */
const KIT_EDIT_CSS = `
[data-theme-section]{cursor:pointer}
[data-theme-section]:hover{outline:1.5px dashed var(--th-accent,Highlight);outline-offset:-1.5px}
[data-theme-section][data-kit-selected=true]{outline:2px solid var(--th-accent,Highlight);outline-offset:-2px}
[data-theme-section] [data-site-el-selected=true]:not(:has(>.we-layout-handles)){outline:1px solid var(--th-accent,Highlight);outline-offset:3px}
[data-theme-section] [data-manipulating=true]{background-image:linear-gradient(to right,color-mix(in srgb,var(--th-accent,Highlight) 25%,transparent) 1px,transparent 1px),linear-gradient(to bottom,color-mix(in srgb,var(--th-accent,Highlight) 15%,transparent) 1px,transparent 1px);background-size:calc(100% / 12) 100%,100% 48px}
[data-theme-section] [data-manipulating=true],[data-theme-section] [data-manipulating=true] *{user-select:none;cursor:grabbing}
[data-theme-section] .we-layout-handles{position:absolute;inset:0;pointer-events:none;z-index:6;border:1px solid transparent}
[data-theme-section] .we-layout-handles[data-active=true],[data-theme-section] .we-layout-handles:focus-within{border-color:var(--th-accent,Highlight)}
[data-theme-section] .we-layout-handles[data-hover=true]{border-color:color-mix(in srgb,var(--th-accent,Highlight) 55%,transparent)}
[data-theme-section] .we-layout-handles:not([data-active=true]) button{opacity:0}
[data-theme-section] .we-layout-handles:hover button,[data-theme-section] .we-layout-handles:focus-within button,[data-theme-section] .we-layout-handles[data-hover=true] button{opacity:1}
[data-theme-section] .we-layout-handles button{pointer-events:auto;position:absolute;width:26px;height:26px;padding:0;background:var(--ed-field,Canvas);border:1px solid var(--th-accent,Highlight);color:var(--th-text,CanvasText);cursor:grab;touch-action:none}
[data-theme-section] .we-move-handle{top:-6px;left:0}
[data-theme-section] .we-resize-handle{bottom:-6px;right:0;cursor:nwse-resize!important}
@media(pointer:coarse){[data-theme-section] .we-layout-handles button{width:44px;height:44px}}
`

const isDocument = (node: Node): node is Document => node.nodeType === 9

export interface KitEditingOptions {
  /** Where the kit draws: an element of the canvas, or the framed page's document. */
  host: HTMLElement | Document | null
  /** The home page's document, which holds every kit placement. */
  kitDoc: Data
  device: Device
  selectedId: string | null
  selectedEl: string | null
  /** False in Preview: the draft's placements still draw, but nothing is picked or moved. */
  active: boolean
  onSelect: (key: string) => void
  onElementSelect?: (key: string, name: string | null) => void
  onElements?: (key: string, elements: LayerElement[]) => void
  onDisplay?: (key: string, value: SectionDisplay) => void
}

export function useKitEditing({ host, kitDoc, device, selectedId, selectedEl, active, onSelect, onElementSelect, onElements, onDisplay }: KitEditingOptions) {
  const latest = useRef({ onSelect, onElementSelect, onElements, onDisplay, kitDoc })
  useEffect(() => { latest.current = { onSelect, onElementSelect, onElements, onDisplay, kitDoc } })
  const focusKey = useRef<string | null>(null)
  const layout = kitDoc.root.props?.websiteLayout as Record<string, unknown> | undefined
  const kitLayout = Object.fromEntries(Object.entries(layout ?? {}).filter(([key]) => isKitSectionKey(key)))
  const layoutKey = JSON.stringify(kitLayout)

  // The draft's placements (and, while editing, the picking chrome) replace the published sheet the framed page carries.
  useEffect(() => {
    if (!host) return
    const doc = isDocument(host) ? host : host.ownerDocument
    const parent = isDocument(host) ? doc.head ?? doc.documentElement : host
    const published = Array.from(doc.querySelectorAll<HTMLStyleElement>('style[data-kit-placements]'))
    for (const sheet of published) sheet.media = 'not all'
    const style = doc.createElement('style')
    style.setAttribute('data-kit-draft', '')
    style.textContent = (active ? KIT_EDIT_CSS : '') + kitPlacementCss(JSON.parse(layoutKey))
    parent.appendChild(style)
    return () => { style.remove(); for (const sheet of published) sheet.media = '' }
  }, [host, layoutKey, active])

  // A click on a kit section picks it and the named element under the pointer; links and buttons inside do not fire.
  useEffect(() => {
    if (!host || !active) return
    const doc = isDocument(host) ? host : host.ownerDocument
    const click = (event: MouseEvent) => {
      const target = event.target as Element | null
      if (!target?.closest || target.closest('.we-layout-handles')) return
      const section = target.closest<HTMLElement>('[data-theme-section]')
      const key = section?.getAttribute('data-theme-section')
      if (!section || !isKitSectionKey(key) || (!isDocument(host) && !host.contains(section))) return
      event.preventDefault(); event.stopPropagation()
      latest.current.onSelect(key)
      latest.current.onElementSelect?.(key, elementAt(target, section))
    }
    doc.addEventListener('click', click, true)
    return () => doc.removeEventListener('click', click, true)
  }, [host, active])

  // The picked kit section: lit, its elements listed in the rail, and every named element given its move and resize handles.
  useEffect(() => {
    if (!host || !selectedId || !isKitSectionKey(selectedId)) return
    const section = host.querySelector<HTMLElement>(`[data-theme-section="${selectedId}"]`)
    latest.current.onElements?.(selectedId, section ? sectionElements(section) : [])
    if (!section || !active) return
    const cleanup: (() => void)[] = []
    section.setAttribute('data-kit-selected', 'true')
    cleanup.push(() => section.removeAttribute('data-kit-selected'))
    const write = latest.current.onDisplay
    if (write) {
      const display = sectionDeviceLayout(latest.current.kitDoc, selectedId, device)
      const named = Object.fromEntries(Object.entries(display.placements ?? {}).filter(([key]) => isElementName(key)))
      const others = Object.fromEntries(Object.entries(display.placements ?? {}).filter(([key]) => !isElementName(key)))
      const roots = section.matches('[data-el-root]') ? [section] : Array.from(section.querySelectorAll<HTMLElement>('[data-el-root]')).filter((root) => !root.parentElement?.closest('[data-el-root]'))
      for (const layoutRoot of roots) {
        cleanup.push(attachElementHandles({ section, layoutRoot, placements: named, align: display.elementAlign, label: (name) => elementLabel(name), focusKey, sectionId: selectedId, onPlace: (placements, align) => write(selectedId, { ...display, elementAlign: align, placements: { ...others, ...placements } }) }))
      }
    }
    const picked = selectedEl ? findElement(section, selectedEl) : null
    if (picked) {
      picked.setAttribute('data-site-el-selected', 'true')
      cleanup.push(() => picked.removeAttribute('data-site-el-selected'))
      for (const other of Array.from(section.querySelectorAll<HTMLElement>('.we-layout-handles'))) other.dataset.active = String(other.dataset.element === selectedEl)
    }
    return () => { for (const run of cleanup.reverse()) run() }
  }, [host, selectedId, selectedEl, device, layoutKey, active])
}
