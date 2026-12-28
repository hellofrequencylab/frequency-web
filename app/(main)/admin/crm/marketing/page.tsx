// CRM › Marketing: every email Frequency sends to people on purpose, arranged around the three questions the owner
// actually asks (2026-12-03, "This page is hella confusing" / "Where can I see the marketing emails that have gone
// out"): what went out (Sent, the default), what is waiting on me (approvals and emails the check held), and what I
// am still writing (Drafts). One view at a time, switched in place (components/admin/crm/marketing-workspace.tsx).
//
// Every number on the page comes from ONE reading of the delivery ledger (lib/email-studio/campaign-delivery.ts),
// so Sent agrees with the Control panel tab. The account-wide health strip and the best-practice playbook moved to
// a closed "Sending health" section at the bottom: useful, never in the way. Gate mirrors the messaging surface
// (admin floor OR the marketing capability). The approval spine still revalidates this route (LIVE-058).

import { Send } from 'lucide-react'
import { redirect } from 'next/navigation'
import { rootEmailAppSlug } from '@/lib/spaces/email-app'
import { emailWriteHref } from '@/lib/spaces/email-app-core'
import { AdminFamilyTabs } from '@/components/frequency/admin/admin-family-tabs'
import { AdminTemplate } from '@/components/templates'
import { requireAdmin } from '@/lib/admin/guard'
import { getMessagingConsole } from '@/lib/messaging/console'
import { getSentLog } from '@/lib/messaging/control-panel'
import { listSegmentOptions } from '@/lib/studio/campaigns'
import { getMarketingEmailOverview } from '@/lib/email-studio/analytics'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { listHeldDripEmails } from '@/lib/spaces/drip-held'
import { MarketingWorkspace } from '@/components/admin/crm/marketing-workspace'
import { isMarketingView } from '@/lib/messaging/marketing-view'
import { EmailPerformance } from '@/components/admin/crm/email-performance'
import { EmailBestPractices } from '@/components/admin/crm/email-best-practices'
import { ApprovalQueue, loadApprovalQueue } from '@/components/admin/crm/approval-queue'
import { HeldOutreachNotice } from '@/components/admin/crm/held-outreach-notice'

export const metadata = { title: 'Marketing · Admin' }

export const dynamic = 'force-dynamic'

async function heldOutreachCount(): Promise<number> {
  try {
    const rootId = await loadRootSpaceId()
    return rootId ? (await listHeldDripEmails(rootId)).length : 0
  } catch {
    return 0
  }
}

export default async function CrmMarketingPage({
  searchParams,
}: {
  // `open=<campaignId>` opens that draft straight into the composer (the guided generator routes here after Vera
  // drafts a single campaign). `view=` picks the view (sent, waiting, drafts, funnels). Heavily-modified Next.js:
  // searchParams is a Promise.
  searchParams: Promise<{ open?: string; view?: string }>
}) {
  await requireAdmin('admin', { staff: 'marketing' })
  const { open, view } = await searchParams
  // EMAIL-201: with the Email app on for the root Space, Frequency's own emails are written, sent and read there
  // (no old composer or lists). What is waiting on you (the approvals queue) and funnels stay on this page.
  const appSlug = await rootEmailAppSlug()
  if (view !== 'waiting' && view !== 'funnels') {
    if (appSlug) redirect(open && /^[0-9a-f-]{36}$/i.test(open) ? emailWriteHref(appSlug, { edit: open }) : `/spaces/${appSlug}/email/emails`)
  }
  const [{ campaigns, funnels }, segments, emailOverview, queue, held] = await Promise.all([
    getMessagingConsole(),
    listSegmentOptions(),
    getMarketingEmailOverview(),
    loadApprovalQueue(),
    heldOutreachCount(),
  ])
  const segmentNames = new Map(segments.map((s) => [s.key, s.label]))
  const { items: sent, audienceById } = await getSentLog(campaigns, segmentNames)
  // A deep link straight to a draft opens on Drafts, so the list behind the composer is the one it belongs to.
  const initialView = isMarketingView(view) ? view : open ? 'drafts' : 'sent'

  return (
    <AdminTemplate
      eyebrow="People & Messages"
      title="Marketing"
      icon={Send}
      width="wide"
      hideBackLink
      adminBar={false}
      contentSpacing="tight"
      description="Every email Frequency sends to people: what went out, what is waiting on you, and what you are still writing."
    >
      <AdminFamilyTabs page="/admin/crm/marketing" />

      <MarketingWorkspace
        campaigns={campaigns}
        funnels={funnels}
        segments={segments}
        sent={sent}
        audienceById={audienceById}
        waitingCount={queue.length + held}
        waiting={
          <>
            {held > 0 && <HeldOutreachNotice count={held} />}
            <ApprovalQueue />
          </>
        }
        initialView={initialView}
        openCampaignId={appSlug ? undefined : open}
        emailAppSlug={appSlug}
      />

      <details className="group rounded-card border border-border bg-surface">
        <summary className="cursor-pointer list-none px-4 py-3 text-body-sm font-semibold text-text">
          Sending health and tips
          <span className="ml-2 font-normal text-muted">All email we send, receipts and sign-in links included</span>
        </summary>
        <div className="space-y-6 border-t border-border px-4 py-4">
          <EmailPerformance overview={emailOverview} />
          <EmailBestPractices overview={emailOverview} />
        </div>
      </details>
    </AdminTemplate>
  )
}
