'use client'

import { Monitor, Smartphone, Tablet, type LucideIcon } from 'lucide-react'
import { fieldsForBlock } from '@/lib/entity-blocks/block-content'
import type { BlockNode } from '@/lib/entity-blocks/node-tree'
import { editDeviceFor, nodeFieldSources } from '@/lib/builder/node-device-edit'
import type { BuilderDevice } from '@/lib/builder/state'
import { breakpointSourceLabel } from '@/lib/sites/editor/breakpoint-source'
import { SegmentedControl } from '@/components/ui/segmented-control'

// THE DEVICE CONTROLS OF THE SPACE PAGE BUILDER (PROG-E5D). Two small pieces the settings rail mounts, only
// while SPACE_PAGE_DEVICE_OVERRIDES is on (the server says so in the rail data), so an owner can never set
// something the public page will not draw:
//
//   • DeviceSwitcher: Desktop, Tablet, Phone. It sets the node store's `device`; the page beside the rail
//     then draws every block for that device at that device's width, and an edit writes that device only.
//   • NodeDeviceNotes: for the selected block on tablet or phone, where each setting comes from, in the
//     website builder's own words (breakpointSourceLabel: Set for phone, Set for tablet, Inherited from
//     desktop), with a Reset to desktop on each setting the device changed.
//
// Kit tokens only. The switcher is the kit's SegmentedControl at its touch size; the reset is a real button
// with a name, at least 44px tall. Nothing needs a hover.

const DEVICES: readonly { id: BuilderDevice; label: string; Icon: LucideIcon }[] = [
  { id: 'desktop', label: 'Desktop', Icon: Monitor },
  { id: 'tablet', label: 'Tablet', Icon: Tablet },
  { id: 'phone', label: 'Phone', Icon: Smartphone },
]

/** What the rail says under the switcher for the device in view. */
export function deviceHint(device: BuilderDevice): string {
  if (device === 'desktop') return 'Desktop is the base. Tablet and phone use it unless you change them.'
  return `You are editing the ${device} version. A change here shows on ${device === 'phone' ? 'phones' : 'tablets'} only.`
}

export function DeviceSwitcher({ device, onDevice }: { device: BuilderDevice; onDevice: (device: BuilderDevice) => void }) {
  return (
    <div className="space-y-1.5" data-device-switcher="">
      <SegmentedControl
        label="Device"
        value={device}
        onChange={onDevice}
        segments={DEVICES.map(({ id, label, Icon }) => ({
          value: id,
          label: (
            <>
              <Icon className="h-4 w-4" aria-hidden />
              {label}
            </>
          ),
          className: 'gap-1.5',
        }))}
      />
      <p className="text-2xs text-muted" role="status" aria-live="polite">
        {deviceHint(device)}
      </p>
    </div>
  )
}

export function NodeDeviceNotes({
  node,
  device,
  onReset,
}: {
  node: BlockNode
  device: BuilderDevice
  /** Take one setting back to desktop on this device. */
  onReset: (key: string) => void
}) {
  if (device === 'desktop') return null
  if (editDeviceFor(node.type, device) === 'desktop') {
    return (
      <p className="rounded-control bg-surface-elevated p-2 text-2xs text-muted" data-device-notes="same">
        This block is the same on every device.
      </p>
    )
  }
  const fields = fieldsForBlock(node.type)
  const rows = nodeFieldSources(node, device, fields.map((f) => f.key))
    .map((row, i) => ({ ...row, label: fields[i]!.label }))
    .filter((row) => row.source !== null)
  if (rows.length === 0) return null
  return (
    <ul className="space-y-1 rounded-control bg-surface-elevated p-2" aria-label={`Settings on ${device}`} data-device-notes={device}>
      {rows.map(({ key, label, source }) => (
        <li key={key} className="flex min-h-11 items-center justify-between gap-2 text-2xs" data-breakpoint-source={key} data-source={source}>
          <span className="min-w-0">
            <span className="block truncate font-bold text-text">{label}</span>
            <span className="block text-muted">{breakpointSourceLabel(device, source)}</span>
          </span>
          {source === device ? (
            <button
              type="button"
              aria-label={`Reset ${label} to desktop`}
              onClick={() => onReset(key)}
              className="min-h-11 shrink-0 px-2 font-bold text-primary-strong hover:underline"
            >
              Reset to desktop
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  )
}
