import Link from 'next/link'
import type { EmailHome } from '@/lib/spaces/email-home'
import type { EmailMoment } from '@/lib/spaces/email-moments-core'
import { comingUpWhen, emailNeedsCount, emailSequenceHref, emailTabHref, emailWriteHref, plural } from '@/lib/spaces/email-app-core'
import { Icon } from './icons'
import { EmailStarts, EmailVeraAsk } from './vera-ask'
import { HomeMoments } from './home-moments'
import { EmailSpaceSheetButton, type SwitchSpace } from './space-switch'
import { EmailRetry } from './retry'

// EMAIL HOME (EMAIL-190, canvas D1 + its states a to f, P1 + its states a to g). Ask Vera or pick a start, then
// what needs you, what is coming up, the last 30 days and the sequences running. The desktop and the phone are
// drawn as the canvas draws them (two `main`s, one shown per width); every row links to a page that exists.

export interface HomeLast30 {
  signedUp: number
  clicked: number
  replied: number | null
  sent: number
}

export interface EmailHomeProps {
  spaceId: string
  slug: string
  spaces: SwitchSpace[]
  home: EmailHome
  last30: HomeLast30 | null
  moments: EmailMoment[] | null
  vera: boolean
  /** EMAIL-206: this month's sends when they near the plan's allowance (server rendered; null below 80%). */
  meter?: React.ReactNode
  readOnly: boolean
  timeZone: string | null
  nowMs: number
  /** The Space's email switch is off: nothing sends until the owner turns it on and agrees to the rules. */
  emailOff?: boolean
}

const ASK_HINT = 'Invite last month\u2019s guests to Sunday circle'

function failedLine(f: NonNullable<EmailHome['failed']>): string {
  return `${f.reason ? `${f.reason.replace(/\.$/, '')}.` : 'It stopped before everyone got it.'} Nobody will get it twice.`
}

/** The phone header (P1): the Space avatar opens the switcher, the gear opens Settings, the round plus writes. */
function PhoneHead({ slug, spaces, needs, readOnly }: { slug: string; spaces: SwitchSpace[]; needs: number; readOnly: boolean }) {
  return (
    <header className="f sb em-phead">
      <div className="f">
        <EmailSpaceSheetButton spaces={spaces} needs={needs} />
        <h1 className="h1">Email</h1>
      </div>
      <div className="f">
        <Link className="ib t" href={emailTabHref(slug, 'settings')} aria-label="Email settings"><Icon name="gear" /></Link>
        {!readOnly && <Link className="ib t em-new" href={emailWriteHref(slug)} aria-label="New email"><Icon name="plus" /></Link>}
      </div>
    </header>
  )
}

/** Sending stays off until the owner turns email on and agrees to the anti-spam rules. The old page holds that
 *  consent box until the Settings screen lands in the app. */
function EmailOffNote({ slug }: { slug: string }) {
  return (
    <p className="note wait" role="status">
      <Icon name="alert" />
      <span>Email is off for this Space, so nothing sends yet. <Link className="lnk" href={`/spaces/${slug}/email/settings`}>Turn on email</Link></span>
    </p>
  )
}

function DeskHead({ slug, readOnly }: { slug: string; readOnly: boolean }) {
  return (
    <header className="head">
      <div className="v em-hv"><h1 className="h1">Email</h1></div>
      {!readOnly && (
        <div className="f">
          <Link className="btn ink" href={emailWriteHref(slug)}><Icon name="plus" />New email</Link>
        </div>
      )}
    </header>
  )
}

function Last30({ last30, slug, failed, phone }: { last30: HomeLast30; slug: string; failed: boolean; phone?: boolean }) {
  const stats = [
    { label: 'Signed up', value: last30.signedUp },
    { label: 'Clicked', value: last30.clicked },
    ...(last30.replied !== null ? [{ label: 'Replied', value: last30.replied }] : []),
  ]
  if (phone) {
    return (
      <section className="card" aria-labelledby="em-plast">
        <div className="f sb em-ch"><h2 className="h2" id="em-plast">Last 30 days</h2></div>
        <dl className="em-stats">
          {stats.map((s) => (
            <div key={s.label}><dd className="num">{s.value.toLocaleString('en-US')}</dd><dt className="t2">{s.label}</dt></div>
          ))}
        </dl>
      </section>
    )
  }
  return (
    <section className="card open v em-last" aria-labelledby="em-last">
      <div className="f sb"><h2 className="h2" id="em-last">Last 30 days</h2><Link className="t2 lnk" href={emailTabHref(slug, 'results')}>Results</Link></div>
      <dl className="em-stats">
        {stats.map((s) => (
          <div key={s.label} className="v"><dt className="t2">{s.label}</dt><dd className="num">{s.value.toLocaleString('en-US')}</dd></div>
        ))}
      </dl>
      {!failed && last30.sent > 0 && <p className="note on em-mid"><Icon name="check" />Your emails are landing well.</p>}
    </section>
  )
}

export function EmailHomeScreen(p: EmailHomeProps) {
  const { home, slug, readOnly } = p
  const needs = emailNeedsCount(home)
  const vera = p.vera && !readOnly
  const automation = emailTabHref(slug, 'sequences')

  // FIRST VISIT (D1 "First visit, no emails yet", P1 "First visit"): one centred ask.
  if (home.firstVisit) {
    const facts = [
      home.reach !== null ? `${plural(home.reach, 'person', 'people')} can get your email` : null,
      'Your look and footer are ready',
    ].filter(Boolean) as string[]
    return (
      <>
        <main className="main em-first em-donly">
          <div className="v">
            {p.emailOff && <EmailOffNote slug={slug} />}
            <div className="v em-fhead">
              <span className="orb" aria-hidden="true" />
              <h1 className="h1">What do you want to send first?</h1>
              <p>{vera ? 'Say it in a sentence. Vera writes a draft, and you decide what goes out.' : 'Pick a start. You write it, and you decide what goes out.'}</p>
            </div>
            {vera ? <EmailVeraAsk spaceId={p.spaceId} slug={slug} look="first-desk" placeholder="Invite people to our first circle" /> : !readOnly && <EmailStarts slug={slug} look="desk" />}
            <ul className="f w em-facts">
              {facts.map((f) => <li key={f} className="f"><Icon name="check" />{f}</li>)}
            </ul>
          </div>
        </main>
        <main className="main em-ponly">
          <PhoneHead slug={slug} spaces={p.spaces} needs={needs} readOnly={readOnly} />
          <div className="em-pbody em-pfirst">
            {p.emailOff && <EmailOffNote slug={slug} />}
            <div className="v em-fhead">
              <span className="orb" aria-hidden="true" />
              <h2 className="h1">What do you want to send first?</h2>
              <p>{vera ? 'Say it in a sentence. Vera drafts it, you decide what goes out.' : 'Pick a start. You decide what goes out.'}</p>
            </div>
            {vera && <EmailVeraAsk spaceId={p.spaceId} slug={slug} look="first-phone" placeholder="Invite people to our first circle" />}
            {!readOnly && <EmailStarts slug={slug} look="first-phone" />}
          </div>
        </main>
      </>
    )
  }

  const failed = home.failed
  const needRows = [
    ...(home.waiting > 0
      ? [{
          key: 'waiting', tone: 'wait', t1: `${plural(home.waiting, 'Autopilot email')} waiting for your OK`,
          t2: 'Each one waits up to 48 hours, then it is let go.', act: 'Review', ink: true, href: `/spaces/${slug}/email/autopilot`,
        }]
      : []),
    // EMAIL-228: emails the email check held back open on Autopilot, where each one is fixed or stopped.
    ...((home.held ?? 0) > 0
      ? [{
          key: 'held', tone: 'bad', t1: `${plural(home.held, 'email')} held by the email check`,
          t2: 'Fix the words and it sends on schedule, or stop emails to that person.', act: 'Fix', ink: true, href: `/spaces/${slug}/email/autopilot#held`,
        }]
      : []),
    // EMAIL-218 (D5d): each Frequency email a writer asked you to approve opens in the writer, where Review sends it.
    ...home.approvals.map((a) => ({
      key: `approve-${a.id}`, tone: 'wait', t1: `${a.subject || 'An email'} needs your approval`,
      t2: 'Nothing sends until you look it over and send it.', act: 'Review', ink: true, href: emailWriteHref(slug, { edit: a.id }),
    })),
    ...(failed
      ? [{
          key: 'failed', tone: 'bad', t1: `${failed.subject || 'An email'} did not send`, t2: failedLine(failed),
          act: 'See why', ink: false, href: emailWriteHref(slug, { edit: failed.id }),
        }]
      : []),
  ]
  const comingUp = home.comingUp

  return (
    <>
      {/* DESKTOP (D1). */}
      <main className="main em-donly">
        <DeskHead slug={slug} readOnly={readOnly} />
        {p.emailOff && <EmailOffNote slug={slug} />}
        {!readOnly && p.meter}
        {failed && (
          <section className="card pad em-fail" aria-labelledby="em-fail">
            <div className="f">
              <span className="ic bad"><Icon name="alert" /></span>
              <div className="g v">
                <h2 className="h2" id="em-fail">{failed.subject || 'An email'} did not send</h2>
                <p>{failedLine(failed)}</p>
              </div>
              {!readOnly && <div className="f"><Link className="btn sm ink" href={emailWriteHref(slug, { edit: failed.id })}>See why</Link></div>}
            </div>
          </section>
        )}
        {vera ? <EmailVeraAsk spaceId={p.spaceId} slug={slug} look="desk" placeholder={ASK_HINT} /> : !readOnly && <EmailStarts slug={slug} look="desk" />}
        <div className="cols">
          <div className="v em-col">
            {p.moments && p.moments.length > 0 && <HomeMoments spaceId={p.spaceId} slug={slug} moments={p.moments} vera={vera} readOnly={readOnly} />}
            <section className="card" aria-labelledby="em-needs">
              <div className="f sb em-ch">
                <h2 className="h2" id="em-needs">Needs you</h2>
                {needs > 0 && <span className="t2">{plural(needs, 'item')}</span>}
              </div>
              {needs === 0 ? (
                <div className="f em-clear">
                  <span className="ic on"><Icon name="check" /></span>
                  <span className="g">
                    <span className="t1">Nothing needs you right now</span>
                    <span className="t2">Approvals, held emails and failed sends show up here.</span>
                  </span>
                </div>
              ) : (
                <ul className="rows em-rs">
                  {needRows.map((r) => (
                    <li key={r.key} className="f">
                      <span className={`ic ${r.tone}`}><Icon name={r.tone === 'bad' ? 'alert' : 'clock'} /></span>
                      <span className="g"><span className="t1">{r.t1}</span><span className="t2">{r.t2}</span></span>
                      {!readOnly && <Link className={r.ink ? 'btn sm ink' : 'btn sm'} href={r.href}>{r.act}</Link>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {comingUp.length > 0 && (
              <section className="card open" aria-labelledby="em-coming">
                <div className="f sb em-ch"><h2 className="h2" id="em-coming">Coming up</h2><Link className="t2 lnk" href={emailTabHref(slug, 'emails')}>All emails</Link></div>
                <ul className="rows em-rs">
                  {comingUp.map((c) => (
                    <li key={c.id} className="f em-tall">
                      <span className="g">
                        <span className="t1">{c.subject || 'Untitled email'}</span>
                        <span className="t2">{comingUpWhen(c.at, p.timeZone, p.nowMs)}{c.people > 0 ? `, to ${plural(c.people, 'person', 'people')}` : ''}</span>
                      </span>
                      <span className="st plan">Scheduled</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <div className="v em-col em-side">
            {p.last30 && <Last30 last30={p.last30} slug={slug} failed={!!failed} />}
            {home.sequences.length > 0 && (
              <section className="card open" aria-labelledby="em-seqs">
                <div className="f sb em-ch"><h2 className="h2" id="em-seqs">Sequences running</h2><Link className="t2 lnk" href={automation}>See all</Link></div>
                <ul className="rows em-rs">
                  {home.sequences.map((q) => (
                    <li key={q.id} className="f">
                      <Link className="g" href={emailSequenceHref(slug, q.id)}>
                        <span className="t1">{q.name || 'Untitled sequence'}</span>
                        <span className="t2">{q.personal ? 'Personal, Tue to Thu mornings' : plural(q.emails, 'email')}</span>
                      </Link>
                      <span className="st on">On</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </main>

      {/* PHONE (P1). */}
      <main className="main em-ponly">
        <PhoneHead slug={slug} spaces={p.spaces} needs={needs} readOnly={readOnly} />
        <div className="em-pbody">
          {p.emailOff && <EmailOffNote slug={slug} />}
          {!readOnly && p.meter}
          {failed && (
            <section className="card" aria-labelledby="em-pfail">
              <div className="v em-pfail">
                <div className="f">
                  <span className="ic bad"><Icon name="alert" /></span>
                  <span className="g"><span className="t1" id="em-pfail">{failed.subject || 'An email'} stopped</span><span className="t2">{failedLine(failed)}</span></span>
                </div>
                {!readOnly && <Link className="btn ink full" href={emailWriteHref(slug, { edit: failed.id })}>See why</Link>}
              </div>
            </section>
          )}
          {vera && <EmailVeraAsk spaceId={p.spaceId} slug={slug} look="phone" placeholder={ASK_HINT} />}
          {needs === 0 ? (
            <section className="card" aria-label="Needs you">
              <div className="row">
                <span className="ic on"><Icon name="check" /></span>
                <span className="g"><span className="t1">Nothing needs you</span><span className="t2">Approvals and problems show up here</span></span>
              </div>
            </section>
          ) : (
            <section className="card" aria-labelledby="em-pneeds">
              <div className="f sb em-ch"><h2 className="h2" id="em-pneeds">Needs you</h2><span className="t2">{needs}</span></div>
              <div className="rows">
                {needRows.map((r) => (
                  <Link key={r.key} className="row" href={r.href}>
                    <span className={`ic ${r.tone}`}><Icon name={r.tone === 'bad' ? 'alert' : 'clock'} /></span>
                    <span className="g"><span className="t1">{r.t1}</span><span className="t2">{r.key === 'failed' ? 'It stopped before everyone got it' : 'Waiting for your OK'}</span></span>
                    <Icon name="chevright" />
                  </Link>
                ))}
              </div>
            </section>
          )}
          {comingUp.length > 0 && (
            <section className="card" aria-labelledby="em-pcoming">
              <div className="f sb em-ch"><h2 className="h2" id="em-pcoming">Coming up</h2></div>
              <div className="rows em-rs em-plain">
                {comingUp.map((c) => (
                  <div key={c.id} className="f em-pline">
                    <span className="g cut">{c.subject || 'Untitled email'}</span>
                    <span className="t2 nb">{comingUpWhen(c.at, p.timeZone, p.nowMs, true)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
          {p.last30 && <Last30 last30={p.last30} slug={slug} failed={!!failed} phone />}
        </div>
      </main>
    </>
  )
}

/** D1 / P1 "Could not load": nothing was lost and nothing was sent. */
export function EmailHomeError({ phone, what = "your email home" }: { phone?: boolean; what?: string }) {
  return (
    <section className="card">
      <div className="v em-err">
        <span className="ic"><Icon name="refresh" /></span>
        <h2 className="h2">We could not load {what}</h2>
        <p>Nothing was lost and nothing was sent. Check your connection, then try again.</p>
        <div className="f w"><EmailRetry key={phone ? 'p' : 'd'} /></div>
      </div>
    </section>
  )
}

function SkRows({ n }: { n: number }) {
  const w = [['em-w52', 'em-w34'], ['em-w61', 'em-w41'], ['em-w70', 'em-w48']]
  return (
    <div className="rows em-rs em-sk-rows">
      {w.slice(0, n).map(([a, b]) => (
        <div key={a} className="f em-r">
          <span className="sk em-sq" />
          <span className="g v em-skv"><span className={`sk em-l1 ${a}`} /><span className={`sk em-l2 ${b}`} /></span>
          <span className="sk em-pill em-donly" />
        </div>
      ))}
    </div>
  )
}

/** D1 / P1 "Loading": the page's shape in skeletons. */
export function EmailHomeLoading() {
  return (
    <>
      <main className="main em-donly" aria-busy="true">
        <header className="head"><div className="v em-hv"><h1 className="h1">Email</h1></div></header>
        <div className="cols">
          <div className="v em-col">
            <section className="card"><div className="f sb em-ch"><h2 className="h2">Needs you</h2></div><SkRows n={3} /></section>
            <section className="card open"><div className="f sb em-ch"><h2 className="h2">Coming up</h2></div><SkRows n={2} /></section>
          </div>
          <div className="v em-col em-side">
            <section className="card open v em-last"><div className="f sb"><h2 className="h2">Last 30 days</h2></div>
              <div className="em-stats"><span className="sk em-num" /><span className="sk em-num" /><span className="sk em-num" /></div>
            </section>
          </div>
        </div>
      </main>
      <main className="main em-ponly" aria-busy="true">
        <div className="em-pbody">
          <section className="card"><div className="f sb em-ch"><h2 className="h2">Needs you</h2></div><SkRows n={3} /></section>
          <section className="card"><div className="f sb em-ch"><h2 className="h2">Coming up</h2></div><SkRows n={2} /></section>
        </div>
      </main>
    </>
  )
}

/** A whole page that could not load (D1 / D2 / P1 / P2 "Could not load"), desktop and phone. */
export function EmailLoadFailed({ title, what }: { title: string; what: string }) {
  return (
    <>
      <main className="main em-donly"><header className="head"><div className="v em-hv"><h1 className="h1">{title}</h1></div></header><EmailHomeError what={what} /></main>
      <main className="main em-ponly"><div className="em-pbody"><EmailHomeError phone what={what} /></div></main>
    </>
  )
}
