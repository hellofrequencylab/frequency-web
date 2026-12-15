import Link from 'next/link'

// JOURNEY NAV (design part JourneyNav, 2026-12-15 "Frequency Journeys"): Course and About are two
// tabs on one page, because they are two views of one Journey. This replaces the four-tab dock on the
// rebuilt views: Library opens a Journey, Continue opens Focus, and each has one way back. On a
// phone the only bottom bar is the app's own tab bar (the StepBar in Focus, the price bar on About).

export function JourneyTabs({ active, courseHref, aboutHref }: { active: 'course' | 'about'; courseHref: string; aboutHref: string }) {
  return (
    <nav className="tabs" aria-label="This Journey">
      <Link href={courseHref} className={active === 'course' ? 'on' : undefined} aria-current={active === 'course' ? 'page' : undefined}>
        Course
      </Link>
      <Link href={aboutHref} className={active === 'about' ? 'on' : undefined} aria-current={active === 'about' ? 'page' : undefined}>
        About
      </Link>
    </nav>
  )
}
