// EDITING A BLOCK FOR ONE DEVICE IN THE SPACE PAGE BUILDER (PROG-E5D). The builder has three places that write
// a block's content (the settings rail, the on-page editor and the in-place fields on the live grid). Each
// used to write the node's `content`. With a device chosen they all go through here, so there is one rule:
//
//   • desktop writes `content`, exactly as before;
//   • tablet and phone write only what DIFFERS from desktop into that device's `responsive` bag, so desktop
//     stays the base and a document that never uses a device setting never gains the field.
//
// Inheritance is the inspector model's (resolveInspectorValue, resetInspectorOverride) through
// lib/builder/node-responsive.ts, the same model the website builder's notes read. Pure: no React, no I/O.

import { getNode, setNodeContent, setNodeResponsive } from '@/lib/entity-blocks/node-ops'
import type { BlockNode, NodeLayout } from '@/lib/entity-blocks/node-tree'
import { fieldsForBlock, isAuthoredListField } from '@/lib/entity-blocks/block-content'
import { entityBlockById } from '@/lib/entity-blocks/registry'
import { resetInspectorOverride, resolveInspectorValue } from './inspector-model'
import { nodeDeviceValues, resolveNodeContent, withDeviceValues } from './node-responsive'
import type { BuilderDevice } from './state'

type ChildDevice = Exclude<BuilderDevice, 'desktop'>
type Bag = Record<string, unknown>

/** The device a block of `type` is edited and previewed on. A block that draws live data (Events, Team) is
 *  drawn by the server from its desktop settings, so the builder cannot preview a device setting on it: it
 *  stays the same on every device. Every other block follows the device the owner chose. */
export function editDeviceFor(type: string, device: BuilderDevice): BuilderDevice {
  if (device === 'desktop') return 'desktop'
  return entityBlockById(type)?.category === 'data' ? 'desktop' : device
}

/** The content the builder shows for a node on a device. Desktop, and a node with no setting for that
 *  device, give back the node's own bag (the same reference), so the desktop builder is untouched. */
export function nodeContentFor(node: Pick<BlockNode, 'type' | 'content' | 'responsive'>, device: BuilderDevice): Bag {
  const on = editDeviceFor(node.type, device)
  if (on === 'desktop' || !node.responsive?.[on]) return node.content ?? {}
  return resolveNodeContent(node, on)
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

/** What a device bag must hold so the device draws `props`: only the fields that differ from desktop. A word
 *  field cleared on the device is stored blank (a real choice: "no subtitle on a phone"), and so is a list a
 *  person fills item by item (links, images, features, cards) emptied on the device: stored as an empty list,
 *  so the phone shows none instead of the desktop list (LIVE-4634). Any other field cleared on the device goes
 *  back to desktop. */
function deviceBag(type: string, desktop: Bag, props: Bag): Bag {
  const lists = new Set(fieldsForBlock(type).filter(isAuthoredListField).map((field) => field.key))
  const bag: Bag = {}
  for (const key of new Set([...Object.keys(desktop), ...Object.keys(props)])) {
    const raw = props[key]
    const value = Array.isArray(raw) && raw.length === 0 ? undefined : raw
    const base = desktop[key]
    if (value === undefined) {
      if (typeof base === 'string' && base !== '') bag[key] = ''
      else if (lists.has(key) && Array.isArray(base) && base.length > 0) bag[key] = []
    } else if (!same(value, base)) bag[key] = value
  }
  return bag
}

/** Replace what a node draws on `device` with `props` (the whole bag the editor holds). */
export function setNodeDeviceContent(layout: NodeLayout, nid: string, device: BuilderDevice, props: Bag): NodeLayout {
  const node = getNode(layout, nid)
  if (!node) return layout
  const on = editDeviceFor(node.type, device)
  if (on === 'desktop') return setNodeContent(layout, nid, Object.keys(props).length ? props : undefined)
  const bag = deviceBag(node.type, node.content ?? {}, props)
  if (same(bag, node.responsive?.[on] ?? {})) return layout
  const responsive: NonNullable<BlockNode['responsive']> = { ...node.responsive }
  if (Object.keys(bag).length) responsive[on] = bag
  else delete responsive[on]
  return setNodeResponsive(layout, nid, Object.keys(responsive).length ? responsive : undefined)
}

/** Write one field of a node on `device`. An empty value (undefined, blank, an empty list) clears the field,
 *  the rule the builder's field writers already had. */
export function setNodeDeviceField(layout: NodeLayout, nid: string, device: BuilderDevice, key: string, value: unknown): NodeLayout {
  const node = getNode(layout, nid)
  if (!node) return layout
  const props = { ...nodeContentFor(node, device) }
  const empty = value === undefined || value === '' || (Array.isArray(value) && value.length === 0)
  if (empty) delete props[key]
  else props[key] = value
  return setNodeDeviceContent(layout, nid, device, props)
}

/** Take one field of a node back to desktop on `device`. Every other setting on that device stays. */
export function resetNodeDeviceField(layout: NodeLayout, nid: string, device: ChildDevice, key: string): NodeLayout {
  const node = getNode(layout, nid)
  if (!node?.responsive?.[device] || !Object.hasOwn(node.responsive[device], key)) return layout
  return setNodeResponsive(layout, nid, withDeviceValues(node, resetInspectorOverride(nodeDeviceValues(node), device, key)).responsive)
}

/** Where each of a node's fields comes from on `device`: the device itself, desktop, or nowhere (null). */
export function nodeFieldSources(node: Pick<BlockNode, 'content' | 'responsive'>, device: BuilderDevice, keys: readonly string[]): { key: string; source: BuilderDevice | null }[] {
  const values = nodeDeviceValues(node)
  return keys.map((key) => ({ key, source: resolveInspectorValue(values, device, key).source }))
}
