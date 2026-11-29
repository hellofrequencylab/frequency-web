import type { ReactNode } from 'react'
import { NODE_DEVICES, nodeDeviceVariants, type NodeDeviceVariant } from '@/lib/builder/node-responsive'
import type { BlockNode } from '@/lib/entity-blocks/node-tree'
import type { BuilderDevice } from '@/lib/builder/state'

// PER-DEVICE COPIES OF ONE BLOCK ON A PUBLIC SPACE PAGE (PROG-E5C).
//
// The page is rendered on the server and cached, so it does not know the viewport. A block whose tablet or
// phone settings differ from desktop is drawn once per different content, and CSS shows the one copy that
// fits the screen. The other copies are `display: none`: not painted, not focusable, not in the accessibility
// tree. Only the copy desktop shows may feed a search snippet (`data-nosnippet` on the rest), so the words a
// crawler quotes are the page's base words, once.
//
// The widths are viewport widths (media queries), the same two the website builder's published pages break
// on: a "phone" setting means a phone. Each copy still sits inside the page's `@container/profile`, so a
// block's own container queries keep working inside it.
//
// Tailwind's `max-[N]` means "narrower than N" and `min-[N]` means "N or wider", so each pair below uses ONE
// number and splits the widths with no gap and no overlap: under 601px is a phone, under 1025px a tablet.
//
// The classes only ever HIDE. The wrapper adds no display of its own, so a copy lays out as the bare block.
// The strings are whole literals so the Tailwind compiler sees them; the numbers are NODE_DEVICE_MAX_WIDTH
// plus one (lib/builder/node-responsive.ts), pinned by components/entity-blocks/device-variants.test.tsx.

/** The class that hides a copy on every device it is not for, keyed by the devices it IS for. */
export const DEVICE_COPY_CLASS: Readonly<Record<string, string>> = {
  desktop: 'max-[1025px]:hidden',
  tablet: 'max-[601px]:hidden min-[1025px]:hidden',
  phone: 'min-[601px]:hidden',
  'desktop tablet': 'max-[601px]:hidden',
  'tablet phone': 'min-[1025px]:hidden',
  'desktop phone': 'min-[601px]:max-[1025px]:hidden',
}

/** A variant's devices as the key of DEVICE_COPY_CLASS: widest first, space separated. */
export function deviceCopyKey(devices: readonly BuilderDevice[]): string {
  return NODE_DEVICES.filter((d) => devices.includes(d)).join(' ')
}

/**
 * Draw one node for every device. A node without overrides (or whose overrides change nothing) is handed
 * to `render` as it is and its result returned bare, so that block's markup is what it always was. A node
 * with overrides becomes one wrapper holding a copy per different content.
 */
export function renderDeviceVariants<N extends BlockNode>(node: N, render: (node: N) => ReactNode): ReactNode {
  const variants: NodeDeviceVariant<N>[] = nodeDeviceVariants(node)
  if (variants.length === 1) return render(variants[0]!.node)
  const copies = variants.map((variant) => ({ variant, drawn: render(variant.node) }))
  if (copies.every((copy) => copy.drawn == null)) return null
  return (
    <div key={node.nid} data-device-copies="">
      {copies.map(({ variant, drawn }) => {
        if (drawn == null) return null
        const key = deviceCopyKey(variant.devices)
        return (
          <div
            key={key}
            data-device-copy={key}
            className={DEVICE_COPY_CLASS[key]}
            {...(variant.devices.includes('desktop') ? {} : { 'data-nosnippet': '' })}
          >
            {drawn}
          </div>
        )
      })}
    </div>
  )
}
