import { Skeleton } from '@/components/ui/skeleton'

/** Shown while Mindmap Studio, a shared map or the to-do review reads saved maps. */
export default function MindmapLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading Mindmap Studio">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-10 w-1/2 rounded-card" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-64 w-full rounded-card" />
    </div>
  )
}
