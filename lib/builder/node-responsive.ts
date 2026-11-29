// THE STORED FORM OF A BLOCK'S BREAKPOINT OVERRIDES (PROG-E5). The inspector edits one value bag per device
// (InspectorDeviceValues). The document stores desktop as the node's `content` and tablet / phone as the node's
// sparse `responsive` bags. These two functions are the whole translation, so the inspector model stays the only
// place that decides inheritance and the node stays the only thing persisted.

import type { BlockNode } from '@/lib/entity-blocks/node-tree'
import { resolveInspectorValue, type InspectorDeviceValues } from './inspector-model'
import type { BuilderDevice } from './state'

/** A node as the inspector's per-device values: desktop from `content`, tablet and phone from `responsive`. */
export function nodeDeviceValues(node: Pick<BlockNode, 'content' | 'responsive'>): InspectorDeviceValues<Record<string, unknown>> {
  const out: Record<string, Readonly<Record<string, unknown>>> = { desktop: node.content ?? {} }
  if (node.responsive?.tablet) out.tablet = node.responsive.tablet
  if (node.responsive?.phone) out.phone = node.responsive.phone
  return out
}

/** Per-device values back onto a node. Empty device bags are not stored, so a reset leaves no residue. */
export function withDeviceValues<N extends BlockNode>(node: N, values: InspectorDeviceValues<Record<string, unknown>>): N {
  const next: N = { ...node }
  const desktop = values.desktop
  if (desktop && Object.keys(desktop).length) next.content = { ...desktop }
  else delete next.content
  const responsive: NonNullable<BlockNode['responsive']> = {}
  for (const device of ['tablet', 'phone'] as const) {
    const bag = values[device]
    if (bag && Object.keys(bag).length) responsive[device] = { ...bag }
  }
  if (Object.keys(responsive).length) next.responsive = responsive
  else delete next.responsive
  return next
}

/** The content a viewport draws: desktop content with that device's overrides laid over it. The editor canvas
 *  calls this, and so does a public Space page through `nodeDeviceVariants` below (PROG-E5C), only while
 *  SPACE_PAGE_DEVICE_OVERRIDES is on. */
export function resolveNodeContent(node: Pick<BlockNode, 'content' | 'responsive'>, device: BuilderDevice): Record<string, unknown> {
  const values = nodeDeviceValues(node)
  const keys = new Set([...Object.keys(node.content ?? {}), ...Object.keys(node.responsive?.[device as 'tablet' | 'phone'] ?? {})])
  const out: Record<string, unknown> = {}
  for (const key of keys) {
    const { value } = resolveInspectorValue(values, device, key)
    if (value !== undefined) out[key] = value
  }
  return out
}

// ── What a public page draws per device (PROG-E5C) ─────────────────────────────────────────────────
//
// A public Space page is rendered on the server and cached, so it cannot know the viewport. An override is a
// CONTENT field (other words, another picture, a switch), which no stylesheet can express, so a block that has
// overrides is drawn once per DIFFERENT resolved content and the page shows the right copy with CSS. Devices
// that resolve to the same content share one copy, so the usual phone override costs two copies, not three.
// A node with no `responsive` bags comes back as itself, untouched: that page renders exactly as before.

/** Every device, widest first. */
export const NODE_DEVICES: readonly BuilderDevice[] = ['desktop', 'tablet', 'phone']

/** The widest viewport that still counts as each narrower device, in CSS pixels. The same two lines the
 *  website builder's published pages break on (components/sites/website-document.tsx). */
export const NODE_DEVICE_MAX_WIDTH = { tablet: 1024, phone: 600 } as const

/** One copy of a block and the devices that show it. */
export interface NodeDeviceVariant<N> {
  devices: BuilderDevice[]
  node: N
}

/** Content as a comparable string, whatever order the keys were written in. */
function contentKey(content: Record<string, unknown>): string {
  return JSON.stringify(Object.keys(content).sort().map((key) => [key, content[key]]))
}

/** The copies a public page draws for one node, widest device first. A node without overrides, or whose
 *  overrides change nothing, is ONE variant holding the node itself (same reference). Otherwise each variant's
 *  node carries that device's resolved content and no `responsive` field, so a renderer that only reads
 *  `content` draws it right. */
export function nodeDeviceVariants<N extends Pick<BlockNode, 'content' | 'responsive'>>(node: N): NodeDeviceVariant<N>[] {
  const all = (): NodeDeviceVariant<N>[] => [{ devices: [...NODE_DEVICES], node }]
  if (!node.responsive?.tablet && !node.responsive?.phone) return all()
  const groups = new Map<string, { devices: BuilderDevice[]; content: Record<string, unknown> }>()
  for (const device of NODE_DEVICES) {
    const content = resolveNodeContent(node, device)
    const key = contentKey(content)
    const group = groups.get(key)
    if (group) group.devices.push(device)
    else groups.set(key, { devices: [device], content })
  }
  if (groups.size === 1) return all()
  return [...groups.values()].map(({ devices, content }) => {
    const copy: N = { ...node }
    delete copy.responsive
    if (devices.includes('desktop')) return { devices, node: copy }
    if (Object.keys(content).length) copy.content = content
    else delete copy.content
    return { devices, node: copy }
  })
}

/** Whether any node of a document carries overrides: lets a renderer skip the per-device work entirely. */
export function hasDeviceOverrides(rows: readonly { cells: readonly (readonly Pick<BlockNode, 'responsive'>[])[] }[]): boolean {
  return rows.some((row) => row.cells.some((stack) => stack.some((node) => !!node.responsive?.tablet || !!node.responsive?.phone)))
}
