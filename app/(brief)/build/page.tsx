import type { Metadata, Viewport } from 'next'
import Link from 'next/link'
import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { PrivatePageTracker } from '@/components/frequency/site/shell/private-page-tracker'
import { BuildShell, BuildPanel, BUILD_CONTACT } from '@/app/(brief)/build/_library/library-chrome'
import { getBuildViewer } from '@/lib/build-access/store'
import type { BuildLibrary } from '@/lib/build-access/access'

type BuildItem = BuildLibrary['items'][number]

// /build: the Frequency library (owner 2026-11-18; gated 2026-12-13, LIVE-3691). Shelves of pages, PDFs and
// docs, each opened by an invite link (lib/build-access). A viewer sees only the shelves and items they hold;
// staff see everything and a Manage access link. Stage dark chrome (app/(brief)/build/_library/library.css). LINK-ONLY
// like every page it lists: noindex, out of the nav and app/sitemap.ts, NOT in app/robots.ts DISALLOW (a
// blocked page's noindex is never read). See docs/HOW-BRIEF.md.
const TITLE = 'Frequency library'
const DESCRIPTION = 'Governance, partner pages and the docs that run Frequency, opened by invite link.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  robots: LINK_ONLY_ROBOTS,
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/build', type: 'website', siteName: 'Frequency', images: ['/brand/frequency/photos/day-meditation-circle.jpg'] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
  referrer: 'strict-origin-when-cross-origin',
}

export const viewport: Viewport = { themeColor: '#0A0612', colorScheme: 'dark' } // token-ok: browser chrome colour is a meta tag value, it cannot read a CSS variable

// Per viewer: the shelves shown depend on what the signed-in viewer holds.
export const dynamic = 'force-dynamic'

const KIND_LABEL: Record<BuildItem['kind'], string> = { page: 'Page', pdf: 'PDF', doc: 'Doc', link: 'Link' }

function ItemCard({ item }: { item: BuildItem }) {
  return (
    <Link href={item.href} className="bl-card">
      <span className="bl-card-ph">
        {/* eslint-disable-next-line @next/next/no-img-element -- static photo routed through the optimizer below */}
        {item.image && <img src={`/_next/image?url=${encodeURIComponent(item.image)}&w=640&q=75`} alt={item.image_alt ?? ''} width={640} height={427} loading="lazy" decoding="async" />}
      </span>
      <span className="bl-card-b">
        {item.kicker && <span className="bl-kicker">{item.kicker}</span>}
        <span className="bl-card-t">{item.title}</span>
        {item.summary && <span className="bl-card-s">{item.summary}</span>}
        <span className={`bl-card-k ${item.kind}`}>{KIND_LABEL[item.kind]}</span>
      </span>
    </Link>
  )
}

export default async function BuildIndexPage() {
  const viewer = await getBuildViewer()
  const signedIn = !!viewer.profileId
  const { categories, items } = viewer.library
  const shelves = categories
    .map((c) => ({ ...c, items: items.filter((i) => i.category_slug === c.slug && (viewer.isStaff || viewer.openable.has(i.slug))) }))
    .filter((c) => c.items.length > 0)

  return (
    <>
      <BuildShell signedIn={signedIn} isStaff={viewer.isStaff}>
        {shelves.length === 0 ? (
          <BuildPanel
            tag="Frequency library"
            title="Nothing open"
            soft="for you yet."
            actions={
              signedIn ? (
                <a className="bl-btn bl-iri" href={BUILD_CONTACT}>Ask for a link</a>
              ) : (
                <>
                  <Link className="bl-btn bl-iri" href="/sign-in?next=%2Fbuild">Sign in</Link>
                  <a className="bl-btn bl-ghost" href={BUILD_CONTACT}>Ask for a link</a>
                </>
              )
            }
          >
            <p>
              {signedIn
                ? 'The library opens one invite link at a time. Open the link you were sent, or ask us for one.'
                : 'Governance, partner pages and the docs that run Frequency live here. Sign in, then open the invite link you were sent.'}
            </p>
          </BuildPanel>
        ) : (
          <>
            <section className="bl-hero" aria-labelledby="bl-title">
              <span className="bl-tag">Frequency library</span>
              <h1 id="bl-title" className="bl-h1">
                The pages behind <em className="bl-iri-text">Frequency</em>
              </h1>
              <p className="bl-lead">
                {viewer.isStaff
                  ? 'Every shelf, as staff see it. Send a role, shelf or page link from Manage access and the person who opens it keeps it.'
                  : 'Governance, partner pages and the docs that run Frequency. You see what your links opened.'}
              </p>
            </section>
            {shelves.map((c) => (
              <section key={c.slug} id={c.slug} className="bl-shelf" aria-labelledby={`shelf-${c.slug}`}>
                <div className="bl-shelf-h">
                  <h2 id={`shelf-${c.slug}`}>{c.title}</h2>
                  {c.summary && <p>{c.summary}</p>}
                </div>
                <div className="bl-grid">
                  {c.items.map((i) => (
                    <ItemCard key={i.slug} item={i} />
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
      </BuildShell>
      <PrivatePageTracker page="/build" />
    </>
  )
}
