import Link from 'next/link'
import { FqIcon } from '@/components/frequency/icon'
import { MembersBody, SerifTail } from '@/components/frequency/members/shared/members-body'
import { phStyle } from '@/components/frequency/members/shared/avatar'
import type { JourneyTree, Phase } from '@/lib/journeys/tree'
import type { JourneyFaqItem } from '@/lib/journeys/faq'
import { JourneyCover } from './journey-cover'
import { JourneyTabs } from './journey-tabs'
import { ProductReviews } from '@/components/marketplace/product-reviews'

// THE ABOUT PAGE, rebuilt (design parts AboutDesktop / AboutPhone / PriceCard, 2026-12-15 "Frequency
// Journeys"; behind JOURNEY_V3, lib/journeys/v3.ts). Its job: help someone decide, and let them say yes
// without leaving the page.
//
//   left    the eyebrow, the title, the promise, a clean photo (no wash, no words on it), what it is,
//           week by week, the guide, reviews (plainly "None yet" when there are none), questions, Q&A
//   right   the price card, in view from the first screen and staying there: price, the Run or "On
//           your own time", ONE action (the page's own till: BuyButton opens the card fields inside the
//           card), what's included and the refund plan. An enrolled member sees the way to Course.
//   narrow  the card follows the story, and the buy bar rides the bottom with the price and a jump to it.
// The card renders ONCE (one till, one id). Classes are the design's About parts (members-journey.css).
//
// It never shows progress or done marks: that is what keeps it apart from Course.

type Unit = 'week' | 'month'
const unitWord = (u: Unit) => (u === 'month' ? 'Month' : 'Week')

/** A week's own name without its label: "Week 1 · The Engine" and "The Engine" both read "The Engine". */
function phaseName(p: Phase, i: number, u: Unit): string | null {
  const label = `${unitWord(u)} ${i + 1}`
  const own = p.title?.trim()
  if (!own || own.toLowerCase() === label.toLowerCase()) return null
  if (own.toLowerCase().startsWith(label.toLowerCase())) return own.slice(label.length).replace(/^[\s·:,.-]+/, '').trim() || null
  return own
}

export interface AboutLead {
  href: string
  name: string
  sub: string
  avatarUrl: string | null
}

export function AboutBody({
  slug,
  title,
  summary,
  eyebrow,
  coverImage,
  coverFocus,
  tree,
  unit,
  stepLine,
  price,
  metaLine,
  action,
  enrolled,
  includes,
  refundLine,
  leads,
  outcomes,
  reviewProps,
  faq,
  qna,
  credits,
  manage,
  notice,
  showTabs,
}: {
  slug: string
  title: string
  summary: string | null
  eyebrow: string
  coverImage: string | null
  coverFocus: string | null
  tree: JourneyTree
  unit: Unit
  /** "3 steps · 25 min" per week, by phase id. */
  stepLine: Record<string, string>
  /** "$398", or "Free". */
  price: string
  /** The Run's dates, or "On your own time · 4 weeks". */
  metaLine: string | null
  /** The one action: the till, the free door, the tier gate, or the author's edit. */
  action: React.ReactNode
  /** An enrolled member: the card shows the way to Course instead of the action. */
  enrolled: boolean
  includes: string[]
  refundLine: string
  leads: AboutLead[]
  outcomes: string[]
  /** The product's reviews, or null when nothing sells this Journey. With none yet (and no way to write
   *  one) the section says so plainly instead of drawing an empty block. */
  reviewProps: React.ComponentProps<typeof ProductReviews> | null
  faq: JourneyFaqItem[]
  qna: React.ReactNode
  credits: React.ReactNode
  manage: React.ReactNode
  notice: React.ReactNode
  /** Course | About, for someone already on this Journey (an enrolled member or its author). */
  showTabs: boolean
}) {
  const weeks = tree.phases.length
  const courseHref = `/journeys/${slug}/learn`

  const card = (
    <aside className="jy-price" id="price" aria-label="Price">
      {enrolled ? (
        <>
          <span className="k">You’re on this Journey</span>
          {metaLine ? <span className="t2">{metaLine}</span> : null}
          <Link href={courseHref} className="btn pa lg">
            Go to Course
            <FqIcon name="arrow" />
          </Link>
        </>
      ) : (
        <>
          <span className="amt">{price}</span>
          {metaLine ? <span className="t2">{metaLine}</span> : null}
          <div className="act">{action}</div>
          {includes.length > 0 && (
            <ul className="jy-facts">
              {includes.map((line) => (
                <li key={line}>
                  <FqIcon name="check" />
                  {line}
                </li>
              ))}
            </ul>
          )}
          {refundLine ? <p className="t2 rf">{refundLine}</p> : null}
        </>
      )}
    </aside>
  )

  return (
    <MembersBody>
      <div className="jy-root">
        <div className="jy-page">
          <Link className="jy-crumb" href="/journeys/library">
            <FqIcon name="chevron" /> Library
          </Link>
          {notice}
          {showTabs && <JourneyTabs active="about" courseHref={courseHref} aboutHref={`/journeys/${slug}?preview=1`} />}
          {manage ? (
            <section className="jy-note" aria-label="Manage this Journey">
              <span className="grow">You run this Journey.</span>
              <span className="jy-mng">{manage}</span>
            </section>
          ) : null}

          <div className="jy-about">
            <div className="story">
              <div className="jy-pitch">
                <span className="k">{eyebrow}</span>
                <h1 className="h1">
                  <SerifTail text={title} />
                </h1>
                {summary ? <p className="lead">{summary}</p> : null}
                {credits}
              </div>
              {coverImage ? (
                <span className="ph jy-photo" aria-hidden="true" style={{ ...phStyle(coverImage), backgroundPosition: coverFocus ?? undefined }} />
              ) : (
                <div className="jy-photo none">
                  <JourneyCover weeks={weeks} steps={tree.totalRequired} />
                </div>
              )}

              {outcomes.length > 0 && (
                <section aria-labelledby="jy-gets">
                  <h2 className="h2" id="jy-gets">What you walk away with</h2>
                  <ul className="jy-facts">
                    {outcomes.map((o) => (
                      <li key={o}>
                        <FqIcon name="check" />
                        {o}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {weeks > 0 && (
                <section aria-labelledby="jy-weeks">
                  <h2 className="h2" id="jy-weeks">{weeks > 1 ? `${unitWord(unit)} by ${unit}` : 'What’s inside'}</h2>
                  <ol className="jy-curr">
                    {tree.phases.map((p, i) => (
                      <li key={p.id}>
                        <span className="k">{`${unitWord(unit)} ${i + 1}`}</span>
                        <div>
                          <h3 className="h3">{phaseName(p, i, unit) ?? `${unitWord(unit)} ${i + 1}`}</h3>
                          {stepLine[p.id] ? <p>{stepLine[p.id]}</p> : null}
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {leads.length > 0 && (
                <section aria-labelledby="jy-guide">
                  <h2 className="h2" id="jy-guide">{leads.length > 1 ? 'Your guides' : 'Your guide'}</h2>
                  {leads.map((l) => (
                    <Link key={l.href} href={l.href} className="jy-guide">
                      <span className="av" aria-hidden="true" style={l.avatarUrl ? phStyle(l.avatarUrl) : undefined} />
                      <div>
                        <span className="h3">{l.name}</span>
                        <p>{l.sub}</p>
                      </div>
                    </Link>
                  ))}
                </section>
              )}

              <section aria-labelledby="jy-reviews">
                <h2 className="h2" id="jy-reviews">Reviews</h2>
                {reviewProps && (reviewProps.reviews.count > 0 || reviewProps.canReview) ? (
                  <ProductReviews {...reviewProps} />
                ) : (
                  <p className="t2">None yet. What people say after they finish will show up here.</p>
                )}
              </section>

              {faq.length > 0 && (
                <section aria-labelledby="jy-faq">
                  <h2 className="h2" id="jy-faq">Questions</h2>
                  <div className="jy-qa">
                    {faq.map((f) => (
                      <details key={f.q}>
                        <summary>
                          {f.q}
                          <FqIcon name="chevron" />
                        </summary>
                        <p>{f.a}</p>
                      </details>
                    ))}
                  </div>
                </section>
              )}

              {qna}
            </div>
            {card}
          </div>

          {!enrolled && (
            <div className="jy-buybar">
              <b>{price}</b>
              <a className="btn pa" href="#price">
                {price === 'Free' ? 'Start' : 'Save my spot'}
              </a>
            </div>
          )}
        </div>
      </div>
    </MembersBody>
  )
}
