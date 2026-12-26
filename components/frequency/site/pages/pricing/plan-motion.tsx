// THE PRICING MOTION GRAPHICS (design handoff "Pricing page infographics redesign", 2026-10-21): three
// figures, now the one that explains Collective against Network (the ladder picture went with the plan
// ladder, LIVE-2950). Server
// Components, CSS only: motion is keyframes in app/themes/frequency/site-pages-b.css (`.pm-*`), hover and
// keyboard reveals are :hover / :focus-visible, and every animation stops under prefers-reduced-motion
// (the tooltips and the numbers stay).
//
// 🔴 NOTHING HERE IS TYPED MONEY. Prices come off the Offering model (lib/pricing/pricing-grid.ts), the
// Network base and location figures off NETWORK_PLAN, the fee percentages off each offering's rate. The
// colours are the kit's tokens (see `.pm` in the sheet); there is no hex in this file.
import Link from 'next/link'
import { ROUTES } from '@/lib/frequency/site-nav'
import { NETWORK_PLAN } from '@/lib/pricing/plans'

function vars(v: Record<string, string | number>): React.CSSProperties {
  return v as React.CSSProperties
}

/** One hover / focus note. The thing it hangs on is focusable, so a keyboard and a tap reach it; on a
 *  phone the sheet prints it under the figure instead of floating it. */
function Tip({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <span id={id} role="tooltip" className="pm-tip">
      <b>{title}</b>
      {children}
    </span>
  )
}


/** 02 · Collective or Network, as two living pictures. Collective: three separate owners on a dashed
 *  triangle with a dot travelling it and a shared calendar at the centre. Network: one organization with
 *  its locations in orbit; the locations your plan includes are lit, the ones you can add are dim. Hovering
 *  pauses the orbit. */
export function OwnersMotion({ includedChapters, maxChapters }: { includedChapters: number; maxChapters: number }) {
  // Location dots, spread over three orbits. The first `includedChapters` are lit.
  const orbits = [
    { k: 52.6, t: 46, n: 3 },
    { k: 70.9, t: 34, n: 4 },
    { k: 89.1, t: 24, n: 3 },
  ]
  let k = 0
  return (
    <div className="pm-own">
      <div className="pm-own-card" style={vars({ '--pm-c': 'var(--pm-pink)' })}>
        <p className="pm-own-h">
          <span className="ig-k">Collective</span>
          <b>Many owners, working together</b>
        </p>
        <div className="pm-own-art pm-coll" role="img" aria-label="Three Spaces with three different owners, linked by a shared calendar">
          <svg viewBox="0 0 340 300" aria-hidden="true">
            <path d="M170 78 L72 218 L268 218 Z" />
            <circle className="pm-trav" r="2.5" />
            <circle className="pm-trav b" r="2.5" />
          </svg>
          <div className="pm-node n1" tabIndex={0} aria-describedby="pm-o-me">
            <span className="pm-orb pm-orb-xl" />
            <Tip id="pm-o-me" title="Your Space">
              Keeps its own members, payouts and settings.
            </Tip>
            <em>Your Space</em>
          </div>
          <div className="pm-node n2" tabIndex={0} aria-describedby="pm-o-p1">
            <span className="pm-orb pm-orb-xl is-aqua" />
            <Tip id="pm-o-p1" title="Partner Space">
              A separate group with its own owner and its own members and payouts.
            </Tip>
            <em>Partner Space</em>
          </div>
          <div className="pm-node n3" tabIndex={0} aria-describedby="pm-o-p2">
            <span className="pm-orb pm-orb-xl is-mag" />
            <Tip id="pm-o-p2" title="Partner Space">
              Cross-lists Circles and Journeys with the rest of the hub.
            </Tip>
            <em>Partner Space</em>
          </div>
          <div className="pm-node cal" tabIndex={0} aria-describedby="pm-o-cal">
            <span className="pm-pulse" />
            <Tip id="pm-o-cal" title="Shared calendar">
              One calendar with every partner&apos;s events on it.
            </Tip>
          </div>
        </div>
        <p className="pm-own-p">Each keeps its own members, payouts and settings, and you share a calendar and cross-list each other&apos;s Circles and Journeys.</p>
      </div>

      <div className="pm-own-card" style={vars({ '--pm-c': 'var(--fq-x-magenta-neon)' })}>
        <p className="pm-own-h">
          <span className="ig-k">Network</span>
          <b>One owner, many locations</b>
        </p>
        <div
          className="pm-own-art pm-net"
          role="img"
          aria-label={`One organization with its locations in orbit. ${includedChapters} locations to start and you can add up to ${maxChapters}.`}
        >
          {orbits.map((o) => (
            <span key={o.k} className="pm-orbit" style={vars({ '--pm-k': o.k, '--pm-t': `${o.t}s` })}>
              {Array.from({ length: o.n }, () => {
                const i = k++
                const lit = i < includedChapters
                return (
                  <i
                    key={i}
                    className={lit ? 'pm-ch is-lit' : 'pm-ch'}
                    style={vars({ '--pm-a': `${(360 / o.n) * (i % o.n) + i * 17}deg` })}
                  />
                )
              })}
            </span>
          ))}
          <div className="pm-org" tabIndex={0} aria-describedby="pm-o-org">
            <b>1</b>
            <em>organization</em>
            <Tip id="pm-o-org" title="One organization">
              {`${includedChapters} locations to start, ${NETWORK_PLAN.centralAdmins} central admins included, one network calendar and home, and a roll-up report.`}
            </Tip>
          </div>
        </div>
        <p className="pm-own-p">One membership works in every location, central admins see the whole network, and each location leader runs their own.</p>
        <p className="pm-legend">
          <span className="is-lit">{`${includedChapters} locations to start`}</span>
          <span>{`Add up to ${maxChapters}`}</span>
        </p>
      </div>
    </div>
  )
}

/** The links under the figures. Kept here so the page file stays one list of sections. */
export function MotionLinks() {
  return (
    <p className="pb-note">
      <Link href="/networks">See how a Network works</Link>
      {' · '}
      <Link href="/help/spaces/collective">How a Collective works</Link>
      {' · '}
      <Link href="/help/spaces/plans-and-pricing">Plans and pricing, in detail</Link>
      {' · '}
      <Link href={ROUTES.features ?? ROUTES.help}>Every feature</Link>
    </p>
  )
}
