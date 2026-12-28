import { notFound } from 'next/navigation'
import { formatPriceCents } from '@/lib/commerce/types'
import { readSiteGive } from '@/lib/sites/site-give'
import { SITE_CONTAINER } from '@/components/sites/site-chrome'
import { SiteGiveForm } from '@/components/sites/site-give-form'

// GIVE ON THE WEBSITE ITSELF (LIVE-4895, Theme Kit feature map: Donations -> Give). `/give` on a Space website draws the
// Space's fund (its name and the owner's words) beside the amount picker and the give form, inside the site's chrome.
// The visitor picks or types an amount, gives an email and pays in the on-page form; nothing sends them to Frequency.
// Only an ACTIVE fund that can take a gift is a page of the site (lib/sites/site-give.ts). The words are the owner's;
// the labels promise nothing on a schedule and state no count.

export async function SiteGive({ spaceId, spaceSlug, brandName }: { spaceId: string; spaceSlug: string; brandName: string }) {
  const give = await readSiteGive(spaceId)
  if (!give) notFound()
  const { ask } = give
  const paragraphs = (ask.description ?? '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
  const amounts = ask.suggestedAmountsCents.map((cents) => ({ cents, label: formatPriceCents(cents) }))

  return (
    <div className={`${SITE_CONTAINER} pb-16 pt-28 sm:pb-24`} data-site-give={ask.id}>
      <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <article className="hs-give-story max-w-prose">
          <p className="hs-eyebrow">Give</p>
          <h1 className="hs-h2 mt-3">{ask.fundLabel}</h1>
          {paragraphs.length > 0 ? (
            paragraphs.map((p, i) => <p key={i} className={i === 0 ? 'hs-lead mt-6' : 'mt-4 text-body'}>{p}</p>)
          ) : (
            <p className="hs-lead mt-6">Every gift goes straight to {brandName}.</p>
          )}
        </article>
        <aside data-site-checkout="" className="hs-event-join space-y-4 rounded-card border border-border bg-surface p-6" aria-label={`Give to ${ask.fundLabel}`}>
          <h2 className="hs-h4">Give to {brandName}</h2>
          <SiteGiveForm spaceSlug={spaceSlug} amounts={amounts} />
        </aside>
      </div>
    </div>
  )
}
