// Entry points moved onto Your codes (LIVE-3681, feature consolidation Wave A): one personal screen
// for every code a member shares. This route stays as a permanent (308) door so saved links, the
// sign-in `next=` bounce and old emails land on the section. The reads and the manager live on in
// ./entry-points-data.ts and ./entry-points-client.tsx, shared with /codes and /admin/entry-points.
import { permanentRedirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default function EntryPointsPage() {
  permanentRedirect('/codes#entry-points')
}
