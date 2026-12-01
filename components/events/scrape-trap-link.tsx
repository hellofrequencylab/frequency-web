import { TRAP_PATH } from '@/lib/security/event-scrape-guard'

// THE SCRAPER TRAP LINK (SEC-049, lib/security/event-scrape-guard.ts). A link no person meets: `hidden`
// keeps it off the screen and out of the accessibility tree, tabIndex -1 keeps it off the keyboard path,
// and rel nofollow plus the robots.txt Disallow keep every polite crawler (Googlebot, Bingbot) away. A
// plain <a>, never next/link, so the router never prefetches it for a person. Only a program reading the
// raw HTML and ignoring robots.txt follows it, and its address is then refused on event pages for a day.
export function ScrapeTrapLink() {
  return (
    <a href={TRAP_PATH} hidden aria-hidden="true" tabIndex={-1} rel="nofollow noopener">
      All events
    </a>
  )
}
