import { Check, X, Sparkles, PenLine } from 'lucide-react'
import { WinbackCoachingReview } from '@/components/studio/winback-coaching-review'
import { isOperationalWinbackPayload } from '@/lib/studio/winback'
import { listActions } from '@/lib/studio/agent'
import { generateProposals, generateContentDrafts, approveAction, dismissAction } from './actions'
import { AdminTemplate, AdminSection } from '@/components/templates'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'

export const metadata = { title: 'Agent Console · Admin' }

export const dynamic = 'force-dynamic'

export default async function AgentPage() {
  const [proposed, executed] = await Promise.all([listActions('proposed'), listActions('executed')])

  return (
    <AdminTemplate
      eyebrow="Marketing"
      title="Agent Console"
      description="The operator proposes actions; you approve. Every approved action runs through the spine (consent + suppression + unsubscribe), so the agent can never bypass the guardrails. Winback invitations use an existing operational template. Coaching stays separate from messages."
    >
      <AdminSection title="Generate" description="Ask the operator to draft. Everything lands in the queue as a proposal.">
        <div className="flex flex-wrap gap-2">
          <form action={generateProposals}>
            <Button type="submit">
              <Sparkles className="w-4 h-4" />
              Generate winbacks
            </Button>
          </form>
          <form action={generateContentDrafts}>
            <Button type="submit" variant="secondary">
              <PenLine className="w-4 h-4" />
              Generate content drafts
            </Button>
          </form>
        </div>
      </AdminSection>

      <AdminSection title="Review your approach"><WinbackCoachingReview /></AdminSection>

      <AdminSection title="Action queue" description={`${proposed.length} awaiting your approval.`}>
        {proposed.length === 0 ? (
          <EmptyState
            variant="cleared"
            title="No proposals"
            description="Generate winbacks or content drafts above to fill the queue."
          />
        ) : (
          <div className="space-y-2 max-w-2xl">
          {proposed.map((a) => {
            const isDraft = a.kind === 'content_draft'
            const needsReplacement = a.kind === 'email_contact' && !isOperationalWinbackPayload(a.payload)
            return (
            <div key={a.id} className="rounded-card border border-border bg-surface lift-1 p-4">
              {isDraft ? (
                <>
                  <p className="eyebrow text-primary-strong">
                    {String(a.payload.channel ?? 'Content')} · {String(a.payload.painPoint ?? '')}
                  </p>
                  <p className="mt-1 text-body-sm font-bold text-text">{String(a.payload.hook ?? '')}</p>
                  <p className="mt-1 whitespace-pre-wrap text-body-sm text-muted">{String(a.payload.body ?? '')}</p>
                </>
              ) : (
                <>
                  <p className="text-body-sm font-medium text-text">
                    {a.kind === 'email_contact' ? 'Email' : a.kind}: {String(a.payload.subject ?? '')}
                  </p>
                  <p className="text-meta text-subtle mt-0.5">to {String(a.payload.email ?? '')}</p>
                  <p className="mt-2 whitespace-pre-wrap text-body-sm text-muted">{String(a.payload.body ?? '')}</p>
                  {needsReplacement && <p role="status">This older or edited draft needs a new human-reviewed operational template proposal. Dismiss it before creating a replacement.</p>}
                </>
              )}
              {a.rationale && <p className="text-meta text-muted mt-1.5">Why: {a.rationale}</p>}
              <div className="flex items-center gap-2 mt-3">
                {!needsReplacement && <form action={approveAction.bind(null, a.id)}>
                  <button type="submit" className="inline-flex items-center gap-1.5 rounded-control bg-success-bg text-success text-meta font-semibold px-3 py-1.5 hover:opacity-80 transition-opacity">
                    <Check className="w-3.5 h-3.5" /> {isDraft ? 'Approve (ready to post)' : 'Approve & send'}
                  </button>
                </form>}
                <form action={dismissAction.bind(null, a.id)}>
                  <button type="submit" className="inline-flex items-center gap-1.5 rounded-control bg-surface-elevated text-muted text-meta font-medium px-3 py-1.5 hover:text-danger transition-colors">
                    <X className="w-3.5 h-3.5" /> Dismiss
                  </button>
                </form>
              </div>
            </div>
            )
          })}
          </div>
        )}
      </AdminSection>

      <AdminSection title="Recently executed">
        {executed.length === 0 ? (
          <EmptyState variant="first-use" title="Nothing executed yet" description="Approved actions show up here once they run through the spine." />
        ) : (
          <div className="rounded-card border border-border bg-surface lift-1 divide-y divide-border/60">
            {executed.slice(0, 20).map((a) => (
              <div key={a.id} className="px-4 py-2.5 text-body-sm text-muted">
                {[a.payload.subject ?? a.kind.replaceAll('_', ' '), a.payload.email].filter(Boolean).map(String).join(' to ')}
              </div>
            ))}
          </div>
        )}
      </AdminSection>
    </AdminTemplate>
  )
}
