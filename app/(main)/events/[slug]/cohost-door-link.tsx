import { ScanLine } from 'lucide-react'

// AN ACCEPTED COHOST'S WAY TO THE SCANNER. A cohost may run the door (lib/events/door-access.ts) and
// cannot open the Manage page, which held the only link to it. The event page shows them this one.
// Whoever can manage keeps the button on Manage, so this never shows twice.

export function showCohostDoorLink(v: { isCohost: boolean; canManage: boolean; isCancelled: boolean | null | undefined }): boolean {
  return v.isCohost && !v.canManage && v.isCancelled !== true
}

/** A plain <a>, not a Link: the scanner needs its own document to get the camera=(self) policy
 *  (next.config.ts CAMERA_ROUTES). The scanner page checks the door role again. */
export function CohostDoorLink({ slug, className }: { slug: string; className?: string }) {
  return (
    <a href={`/scan/door/${encodeURIComponent(slug)}`} className={className}>
      <ScanLine className="h-4 w-4" aria-hidden /> Scan tickets
    </a>
  )
}
