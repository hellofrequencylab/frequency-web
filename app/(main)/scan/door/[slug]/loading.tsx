import { Skeleton } from '@/components/ui/skeleton'

// Shown while the Scan tickets page checks the door role and reads the counts. Without it the page
// that linked here stayed on screen, on a phone at a door, with no sign that anything was happening.
export default function DoorScanLoading() {
  return (
    <div className="mx-auto w-full max-w-2xl" role="status" aria-label="Opening the scanner">
      <div className="space-y-2 pb-6">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-7 w-56" />
      </div>
      <Skeleton className="aspect-square w-full max-w-sm rounded-card" />
    </div>
  )
}
