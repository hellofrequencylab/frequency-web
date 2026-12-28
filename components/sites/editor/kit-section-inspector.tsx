'use client'

import type { Data } from '@/lib/page-editor/types'
import type { LayerElement } from '@/lib/sites/editor/element-sync'
import { sectionDeviceLayout } from '@/lib/sites/editor/layout'
import type { Device, SectionDisplay } from '@/lib/sites/editor/state'
import { kitSectionLabel } from '@/lib/sites/theme-sections'
import { ElementPositionFields } from './inspector'
import { k, on } from './skin'

// THE KIT SECTION INSPECTOR (LIVE-4638). A section of a private theme kit (Daniel Tyack, Conscious Copper Armory, Alloy) has no
// block fields: its words come from the kit. What it does have is the element layout every section has, so the inspector lists
// the section's named elements, opens Position and size for the picked one, and can put the section back as the kit drew it.

const DEVICE_WORD: Record<Device, string> = { desktop: 'desktop', tablet: 'tablet', phone: 'phone' }

export function KitSectionInspector({ sectionKey, doc, device, elements, element, onPick, onDisplay }: {
  sectionKey: string
  /** The home page's document, which holds the kit placements. */
  doc: Data
  device: Device
  elements: LayerElement[]
  element: string | null
  onPick: (name: string) => void
  onDisplay: (value: SectionDisplay | null) => void
}) {
  const display = sectionDeviceLayout(doc, sectionKey, device)
  const moved = Object.keys(display.placements ?? {}).length > 0 || Object.keys(display.pins ?? {}).length > 0
  const picked = element ? elements.find((el) => el.name === element) : null
  return <div className={k('we-kit-inspector')} data-kit-inspector={sectionKey}>
    <div className={k('we-caption')}>{kitSectionLabel(sectionKey)}</div>
    <p className={k('we-note')}>This section comes from your theme, so its words are set in the theme. You can move and resize what is in it: drag an element on the page, or pick one here.</p>
    {elements.length > 0
      ? <div className={k('we-layer-els')} role="group" aria-label="Elements in this section">{elements.map((el) => <button key={el.name} type="button" className={`${k('we-row')}${on(element === el.name)}`} aria-pressed={element === el.name} onClick={() => onPick(el.name)}>{el.label}</button>)}</div>
      : <p className={k('we-note')}>Nothing in this section can be moved yet.</p>}
    {picked && <details className={k('we-drawer')} open><summary>Position and size</summary><ElementPositionFields element={{ name: picked.name, label: picked.label }} display={display} device={device} onDisplay={onDisplay} /></details>}
    {moved && <button type="button" className={k('we-row')} onClick={() => onDisplay(null)}>Put this section back as the theme drew it on {DEVICE_WORD[device]}</button>}
  </div>
}
