import type { ReactNode } from 'react'
import Link from 'next/link'
import { PrivatePageTracker } from '@/components/frequency/site/shell/private-page-tracker'
import { getBuildViewer } from '@/lib/build-access/store'
import { BuildShell } from '../_library/library-chrome'
import { chapters, type Chapter } from './chapters'
import { PrintButton } from './print-button'
import './ownership.css'

// A shelf editor may personalize the introduction. Never use private shelf copy for metadata.
export async function chapterIntro(slug: Chapter, fallback: string) {
  const viewer = await getBuildViewer()
  if (!viewer.isStaff && !viewer.openable.has(slug)) return fallback
  return viewer.library.items.find(item => item.slug === slug)?.summary?.trim() || fallback
}

// Only called after buildGate. The second viewer lookup uses the same request-cached result.
export async function renderChapter(active: Chapter, content: ReactNode) {
  const viewer = await getBuildViewer()
  const visible = chapters.filter(item => viewer.isStaff || viewer.openable.has(item.slug))
  const current = chapters.find(item => item.slug === active)!
  const next = visible[visible.indexOf(current) + 1]
  return (
    <BuildShell signedIn>
      <article className="seat" id={active}>
        <nav className="seat-nav" aria-label="The Fifth Seat">
          {visible.map(({ slug, href, label }) => (
            <Link key={slug} aria-current={active === slug ? 'page' : undefined} href={href}>{label}</Link>
          ))}
          <PrintButton />
        </nav>
        {content}
        <div className="seat-end">
          <Link className="seat-back" href="/build">Back to the library</Link>
          {next && <Link className="bl-btn bl-ghost" href={next.href}>{next.title}</Link>}
        </div>
      </article>
      <PrivatePageTracker page={current.href} />
    </BuildShell>
  )
}

export function ChapterHeader({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <header className="seat-topic">
      <span className="bl-tag">The Fifth Seat · Proposal</span>
      <h1>{title}</h1>
      <p>{children}</p>
    </header>
  )
}
