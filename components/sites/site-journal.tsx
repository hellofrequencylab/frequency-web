import { notFound } from 'next/navigation'
import { safeImageSrc } from '@/lib/safe-image-src'
import { safeImageUrl } from '@/lib/entity-blocks/block-content'
import { SITE_CONTAINER } from '@/components/sites/site-chrome'
import { readSiteJournalEntry } from '@/lib/sites/site-journal-load'
import { SITE_JOURNAL_PATH } from '@/lib/sites/site-journal'
import { SiteJournalDoor } from '@/components/sites/site-journal-door'

// A JOURNAL PIECE ON THE WEBSITE ITSELF (LIVE-3883). The Library role block on a Space website links each piece to
// `/journal/<slug>` on the site, and the visitor reads it there in the site's own chrome, never sent to Frequency
// (ADR-1723, "the website stands alone"). A team post is read in full. A Journey or a Practice is done with an
// account, so its page is the summary and the next step: the site's own sign-in, which returns to this page.
// Only this Space's own published pieces resolve; any other slug is not found.

export async function SiteJournal({
  spaceId,
  spaceSlug,
  slug,
  origin,
  siteBase,
  backHref,
}: {
  spaceId: string
  spaceSlug: string
  slug: string
  /** Frequency's own origin: the sign-in door and a member's own copy of a Journey live there. */
  origin: string
  /** The path the site's links hang off: `` on the site's own host. */
  siteBase: string
  /** The site page the reader came from: its journal page when it has one, else Home. */
  backHref: string
}) {
  const entry = await readSiteJournalEntry(spaceId, slug)
  if (!entry) notFound()
  const here = `${siteBase}/${SITE_JOURNAL_PATH}/${entry.slug}`
  const image = safeImageSrc(safeImageUrl(entry.image) || null)
  const noun = entry.kind === 'journey' ? 'Journey' : 'Practice'
  const facts = [entry.meta, entry.date].filter(Boolean)

  return (
    <article className={`${SITE_CONTAINER} pb-16 pt-28 sm:pb-24`} data-site-journal={entry.kind}>
      <div className={entry.kind === 'post' ? 'hs-journal mx-auto max-w-prose' : 'hs-journal grid gap-12 lg:grid-cols-[minmax(0,1fr)_22rem]'}>
        <div>
          <p className="hs-eyebrow hs-journal-kind">{entry.category}</p>
          <h1 className="hs-h2 hs-journal-title mt-3">{entry.title}</h1>
          {facts.length > 0 && (
            <p className="hs-journal-meta mt-4 text-meta text-muted">
              {entry.iso && entry.date ? (
                <>
                  {entry.meta && <span>{entry.meta} · </span>}
                  <time dateTime={entry.iso}>{entry.date}</time>
                </>
              ) : (
                facts.join(' · ')
              )}
            </p>
          )}
          {image && (
            <figure className="hs-journal-media mt-8 overflow-hidden rounded-card">
              {/* eslint-disable-next-line @next/next/no-img-element -- owner photo on an arbitrary host */}
              <img src={image} alt="" className="h-auto w-full" />
            </figure>
          )}
          {entry.kind === 'post' ? (
            <div className="hs-journal-body mt-10 space-y-5 text-body">
              {entry.paragraphs.map((p, i) => (
                <p key={i} className="whitespace-pre-line">{p}</p>
              ))}
            </div>
          ) : (
            entry.excerpt && <p className="hs-lede hs-journal-body mt-8">{entry.excerpt}</p>
          )}
          <p className="mt-12">
            <a href={backHref} className="font-medium underline underline-offset-4">Back to the journal</a>
          </p>
        </div>
        {entry.kind !== 'post' && entry.appPath && (
          <aside className="hs-journal-door h-fit space-y-4 rounded-card border border-border bg-surface p-6" aria-label={`Start this ${noun}`}>
            <SiteJournalDoor
              noun={noun}
              signInHref={`${origin}/auth/site-login?slug=${encodeURIComponent(spaceSlug)}&next=${encodeURIComponent(here)}`}
              openHref={`${origin}${entry.appPath}`}
            />
          </aside>
        )}
      </div>
    </article>
  )
}
