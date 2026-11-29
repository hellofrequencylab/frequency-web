import { Button } from '@/components/ui/button'
import { Input, labelClasses } from '@/components/ui/field'
import { GIFT_ADMIN_MESSAGE, type GiftAdminRefusal, type GiftAskItem } from '@/lib/hunts/gift-admin'
import { approveGiftAskAction, proposeGiftAskAction, withdrawGiftAskAction } from '@/app/(main)/hunts/finance/actions'

/**
 * Trail gift asks for platform staff (FH-046T): propose one, record the approval, withdraw it.
 * Approving writes the signed-in staff member as the approver. Server-rendered; each change is a form.
 */
const STATE: Record<GiftAskItem['state'], string> = {
  proposed: 'Waiting for approval',
  open: 'Approved and open',
  withdrawn: 'Withdrawn',
}

function saidLine(said: string | null): string | null {
  if (!said) return null
  if (said === 'saved') return 'Saved.'
  return Object.hasOwn(GIFT_ADMIN_MESSAGE, said) ? GIFT_ADMIN_MESSAGE[said as GiftAdminRefusal] : null
}

function AskButton({ askId, action, label, variant }: { askId: string; action: (formData: FormData) => Promise<void>; label: string; variant: 'primary' | 'warningOutline' }) {
  return (
    <form action={action}>
      <input type="hidden" name="askId" value={askId} />
      <Button type="submit" variant={variant}>{label}</Button>
    </form>
  )
}

export function HuntGiftAsksPanel({ asks, said }: { asks: readonly GiftAskItem[]; said: string | null }) {
  const line = saidLine(said)
  return (
    <section aria-labelledby="hunt-gift-asks" className="mt-8 space-y-4 border-t border-border pt-6">
      <h2 id="hunt-gift-asks" className="text-body font-medium">Trail gift asks</h2>
      <p className="text-body-sm text-muted">
        A Trail can ask players for an optional gift to one Space. An ask stays hidden until someone here approves it, and your name is recorded as the approver. Playing stays free either way.
      </p>
      {line && <p role="status" className="text-body-sm text-text">{line}</p>}
      {asks.length === 0 ? (
        <p className="text-body-sm text-muted">No Trail has a gift ask yet.</p>
      ) : (
        <ul className="space-y-3">
          {asks.map((ask) => (
            <li key={ask.id} className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface p-4">
              <div className="space-y-1 text-body-sm">
                <p className="font-medium text-text">{ask.huntTitle}</p>
                <p className="text-muted">Gifts go to {ask.beneficiaryName}. {STATE[ask.state]}{ask.approvedAt ? ` since ${ask.approvedAt.slice(0, 10)}` : ''}.</p>
                {ask.headline && <p className="text-muted">{ask.headline}</p>}
              </div>
              {ask.state === 'proposed' && <AskButton askId={ask.id} action={approveGiftAskAction} label="Approve and open" variant="primary" />}
              {ask.state === 'open' && <AskButton askId={ask.id} action={withdrawGiftAskAction} label="Withdraw" variant="warningOutline" />}
            </li>
          ))}
        </ul>
      )}
      <form action={proposeGiftAskAction} className="grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="gift-ask-hunt" className={labelClasses}>Trail id</label>
          <Input id="gift-ask-hunt" name="huntId" required maxLength={36} />
        </div>
        <div>
          <label htmlFor="gift-ask-space" className={labelClasses}>Space address that receives gifts</label>
          <Input id="gift-ask-space" name="beneficiarySlug" required maxLength={80} />
        </div>
        <div>
          <label htmlFor="gift-ask-headline" className={labelClasses}>Headline (optional)</label>
          <Input id="gift-ask-headline" name="headline" maxLength={120} />
        </div>
        <div className="sm:col-span-3">
          <Button type="submit" variant="secondary">Propose a gift ask</Button>
        </div>
      </form>
    </section>
  )
}
