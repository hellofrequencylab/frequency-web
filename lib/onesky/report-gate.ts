import 'server-only'
import { reportSpace } from './report-access'
import { clientReportsAddOnDecision } from './report-addon'

// THE CLIENT REPORT GATE. The page and both server actions ask this, on every request, and nothing
// else decides whether a client report may be prepared or stay on screen:
//   1. The role: reportSpace (report-access.ts) says this signed-in person may prepare reports for
//      this Space. If not, the answer is `closed` and the add-on is never asked.
//   2. The add-on: clientReportsAddOnDecision (report-addon.ts) says the Space holds client reports
//      right now. If not, or if that cannot be read, the answer is `addon`.
// Nothing is cached, so a role or an add-on that ends closes the next request and the open report.

type ReportSpace = { name: string; slug: string }
type ReportGate =
  | { status: 'open'; space: ReportSpace }
  | { status: 'addon'; space: ReportSpace }
  | { status: 'closed' }

export async function reportGate(slug: string): Promise<ReportGate> {
  const space = await reportSpace(slug)
  if (!space) return { status: 'closed' }
  let held = false
  try {
    held = (await clientReportsAddOnDecision({ spaceSlug: space.slug }))?.allowed === true
  } catch {
    held = false
  }
  return held ? { status: 'open', space } : { status: 'addon', space }
}
