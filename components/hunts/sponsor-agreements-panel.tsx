import { Button } from '@/components/ui/button'
import { Input, labelClasses } from '@/components/ui/field'
import { SPONSOR_ADMIN_MESSAGE, type SponsorAdminRefusal, type SponsorAgreementItem } from '@/lib/hunts/sponsor-admin'
import {
  approveSponsorAgreementAction,
  issueSponsorInvoiceAction,
  proposeSponsorAgreementAction,
  voidSponsorAgreementAction,
} from '@/app/(main)/hunts/finance/actions'

/**
 * Trail sponsor agreements for platform staff (FH-047T): propose one, record the approval, void it, and
 * send the sponsor the invoice once the threshold froze. Frequency sends the invoice and pays the cause
 * after it settles (owner ruling 2026-11-30). Server-rendered; each change is a form.
 */
const STATUS: Record<SponsorAgreementItem['status'], string> = {
  draft: 'Waiting for approval',
  active: 'Approved',
  void: 'Void',
}

const usd = (c: number) => `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`

function saidLine(said: string | null): string | null {
  if (!said) return null
  if (said === 'saved') return 'Saved.'
  return Object.hasOwn(SPONSOR_ADMIN_MESSAGE, said) ? SPONSOR_ADMIN_MESSAGE[said as SponsorAdminRefusal] : null
}

function settlementLine(s: NonNullable<SponsorAgreementItem['settlement']>): string {
  if (s.status === 'paid') return `${usd(s.amountCents)} owed and paid.`
  if (s.status === 'void') return `${usd(s.amountCents)} was owed; the settlement is void.`
  return s.invoiceRef ? `${usd(s.amountCents)} owed. Invoice sent, waiting for payment.` : `${usd(s.amountCents)} owed. No invoice sent yet.`
}

function AgreementButton({ id, action, label, variant }: { id: string; action: (formData: FormData) => Promise<void>; label: string; variant: 'primary' | 'warningOutline' }) {
  return (
    <form action={action}>
      <input type="hidden" name="agreementId" value={id} />
      <Button type="submit" variant={variant}>{label}</Button>
    </form>
  )
}

export function HuntSponsorAgreementsPanel({ agreements, said }: { agreements: readonly SponsorAgreementItem[]; said: string | null }) {
  const line = saidLine(said)
  return (
    <section aria-labelledby="hunt-sponsors" className="mt-8 space-y-4 border-t border-border pt-6">
      <h2 id="hunt-sponsors" className="text-body font-medium">Trail sponsors</h2>
      <p className="text-body-sm text-muted">
        A sponsor pledges an amount for each person who finishes a Trail, up to a cap, once enough people finish. Nothing counts until someone here approves it, and your name is recorded as the approver. When the amount is set, Frequency sends the sponsor the invoice and pays the cause once it is paid.
      </p>
      {line && <p role="status" className="text-body-sm text-text">{line}</p>}
      {agreements.length === 0 ? (
        <p className="text-body-sm text-muted">No Trail has a sponsor yet.</p>
      ) : (
        <ul className="space-y-3">
          {agreements.map((a) => {
            const canInvoice = a.status === 'active' && a.settlement?.status === 'invoiced' && !a.settlement.invoiceRef
            const canVoid = a.status !== 'void' && !a.settlement?.invoiceRef
            return (
              <li key={a.id} className="space-y-3 rounded-card border border-border bg-surface p-4">
                <div className="space-y-1 text-body-sm">
                  <p className="font-medium text-text">{a.sponsorLabel} on {a.huntTitle}</p>
                  <p className="text-muted">
                    {usd(a.pledgeCentsPerPerson)} per finisher once {a.threshold} finish, up to {usd(a.capCents)}. {STATUS[a.status]}{a.approvedAt ? ` since ${a.approvedAt.slice(0, 10)}` : ''}.
                  </p>
                  {a.settlement && <p className="text-muted">{settlementLine(a.settlement)}</p>}
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  {a.status === 'draft' && <AgreementButton id={a.id} action={approveSponsorAgreementAction} label="Approve" variant="primary" />}
                  {canInvoice && (
                    <form action={issueSponsorInvoiceAction} className="flex flex-wrap items-end gap-3">
                      <input type="hidden" name="agreementId" value={a.id} />
                      <div>
                        <label htmlFor={`sponsor-email-${a.id}`} className={labelClasses}>Sponsor billing email</label>
                        <Input id={`sponsor-email-${a.id}`} name="billingEmail" type="email" required maxLength={254} />
                      </div>
                      <Button type="submit" variant="primary">Send the invoice</Button>
                    </form>
                  )}
                  {canVoid && <AgreementButton id={a.id} action={voidSponsorAgreementAction} label="Void" variant="warningOutline" />}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <form action={proposeSponsorAgreementAction} className="grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="sponsor-hunt" className={labelClasses}>Trail id</label>
          <Input id="sponsor-hunt" name="huntId" required maxLength={36} />
        </div>
        <div>
          <label htmlFor="sponsor-label" className={labelClasses}>Sponsor name</label>
          <Input id="sponsor-label" name="sponsorLabel" required maxLength={120} />
        </div>
        <div>
          <label htmlFor="sponsor-threshold" className={labelClasses}>Finishers before it counts</label>
          <Input id="sponsor-threshold" name="threshold" inputMode="numeric" required maxLength={7} />
        </div>
        <div>
          <label htmlFor="sponsor-pledge" className={labelClasses}>Cents per finisher</label>
          <Input id="sponsor-pledge" name="pledgeCents" inputMode="numeric" required maxLength={9} />
        </div>
        <div>
          <label htmlFor="sponsor-cap" className={labelClasses}>Cap in dollars</label>
          <Input id="sponsor-cap" name="capDollars" inputMode="decimal" required maxLength={13} />
        </div>
        <div className="sm:col-span-3">
          <Button type="submit" variant="secondary">Propose a sponsor</Button>
        </div>
      </form>
    </section>
  )
}
