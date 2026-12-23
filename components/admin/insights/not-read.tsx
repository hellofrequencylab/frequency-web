import { EmptyState } from '@/components/ui/empty-state'

/** What a section shows when its numbers could not be read (LIVE-4815), so a failure never looks like a zero. */
export function NotRead({ what }: { what: string }) {
  return <EmptyState variant="error" title={`${what} could not be read just now`} description="This does not mean the numbers are zero. Reload the page to try again." />
}
