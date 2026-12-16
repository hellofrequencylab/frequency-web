import Link from 'next/link'
import { SectionHeader } from '@/components/ui/section-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/field'
import { formatDateMedium } from '@/lib/format-date'
import { dollars } from '@/lib/ops/money-core'
import { THEME_REFUND_WORDS, listThemeExclusiveSales, type ThemeRefundCode } from '@/lib/theme/exclusive-refund'
import { refundThemeSaleAction } from './theme-sale-actions'

// /admin/money, Own This Theme! sales (LIVE-4231): every $997 theme buyout, and a refund button while the owner's rule
// allows one (14 days, no published site wearing it). Site Admin and up can refund; the action checks that itself.

const TH = 'px-4 py-2.5 font-medium'
const TD = 'px-4 py-2.5 align-top'

export async function ThemeSalesSection({ notice }: { notice?: string }) {
  const sales = await listThemeExclusiveSales()
  const words = notice && notice in THEME_REFUND_WORDS ? THEME_REFUND_WORDS[notice as ThemeRefundCode] : null
  return (
    <section aria-labelledby="theme-sales">
      <SectionHeader id="theme-sales" title="Own This Theme! sales" count={sales.length} />
      {words ? (
        <p role="status" className="mb-3 text-body-sm text-text">
          {words}
        </p>
      ) : null}
      {sales.length === 0 ? (
        <p className="text-body-sm text-muted">No theme has been bought yet. Each sale is $997, refundable in full within 14 days while no published site wears it.</p>
      ) : (
        <div className="overflow-x-auto rounded-card border border-border bg-surface">
          <table className="w-full text-body-sm">
            <caption className="sr-only">Own This Theme! sales</caption>
            <thead className="bg-surface-elevated/60 text-left text-meta text-muted">
              <tr>
                <th className={TH}>Theme</th>
                <th className={TH}>Space</th>
                <th className={TH}>Sold</th>
                <th className={`${TH} text-right`}>Amount</th>
                <th className={TH}>Refund</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sales.map((s) => (
                <tr key={s.id}>
                  <td className={TD}>{s.themeId}</td>
                  <td className={TD}>
                    {s.spaceSlug ? (
                      <Link href={`/spaces/${s.spaceSlug}`} className="font-medium text-text underline-offset-2 hover:underline">
                        {s.spaceName ?? s.spaceSlug}
                      </Link>
                    ) : (
                      <span className="text-muted">Space removed</span>
                    )}
                  </td>
                  <td className={TD}>{formatDateMedium(s.soldAt)}</td>
                  <td className={`${TD} text-right tabular-nums`}>{dollars(s.amountCents)}</td>
                  <td className={TD}>
                    {s.status === 'refunded' ? (
                      <Badge>Refunded{s.refundedAt ? ` ${formatDateMedium(s.refundedAt)}` : ''}</Badge>
                    ) : s.blocked ? (
                      <span className="text-muted">{s.blocked}</span>
                    ) : (
                      <form action={refundThemeSaleAction} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="id" value={s.id} />
                        <label className="sr-only" htmlFor={`note-${s.id}`}>
                          Why
                        </label>
                        <Input id={`note-${s.id}`} name="note" maxLength={500} placeholder="Why (optional)" className="w-48" />
                        <Checkbox name="confirm" value="yes" label="Yes, refund $997" />
                        <Button type="submit" size="sm" variant="dangerOutline">
                          Refund
                        </Button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
