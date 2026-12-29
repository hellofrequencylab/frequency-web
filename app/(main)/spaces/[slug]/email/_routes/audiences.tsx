import { notFound, redirect } from 'next/navigation'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { loadEmailAudiences } from '@/lib/spaces/email-audiences'
import { duplicateRulesFor } from '@/lib/spaces/email-audiences-core'
import { optionsFor, type AudienceRuleRow } from '@/lib/spaces/email-audience-rules'
import { AudiencesScreen } from '@/components/frequency/email/audiences'
import { EmailLoadFailed } from '@/components/frequency/email/home'

// AUDIENCES (EMAIL-195, canvas D7 / P10). Every list this Space can email, from the same reads the old Audiences view
// used, and every count is the send's own (unsubscribed, bounced, spam and do-not-contact people already left out).
// ?aud=<key> picks a list; ?new=1 starts a new audience, and &from=<key> duplicates a list's rules into it.
// Drawn by the Email app's one path route ([...path]/page.tsx).

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined)

/** AUDIENCES (/email/audiences). */
export async function EmailAudiences({ slug, sp }: { slug: string; sp: { aud?: string | string[]; new?: string | string[]; from?: string | string[] } }) {
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const isNew = one(sp.new) === '1' && !app.readOnly
  const from = isNew ? one(sp.from) : undefined
  const aud = one(sp.aud)
  const view = await loadEmailAudiences(app.space.id, from ?? aud).catch(() => null)
  if (!view) return <EmailLoadFailed title="Audiences" what="your audiences" />
  let creating: AudienceRuleRow[] | null = null
  if (isNew) {
    const rows = from ? (view.picked?.key === from && view.picked.edit ? view.picked.edit.rows : duplicateRulesFor(from) ?? []) : []
    // Only rules this Space can still pick: a forged or stale key opens an empty audience.
    creating = rows.filter((r) => optionsFor(r.kind, view.choices).some((o) => o.value === r.value))
  }
  return <AudiencesScreen spaceId={app.space.id} slug={app.space.slug} view={view} readOnly={app.readOnly} hasAud={Boolean(aud)} creating={creating} />
}

// AUDIENCES, LOADING (EMAIL-195, canvas D7 / P10 "Loading"): the frame stays and the lists draw as skeletons.
export function EmailAudiencesLoading() {
  const bars = [0, 1, 2, 3, 4]
  return (
    <>
      <main className="main em-donly" aria-busy="true">
        {/* header-ok: the Email app draws its own handoff canvas frame (kit-email .head), not the app PageHeading */}
        <header className="head"><div className="v em-g12"><h1 className="h1">Audiences</h1></div></header>
        <div className="cols em-aucols">
          <div className="v em-g12">{bars.map((b) => <span key={b} className="sk em-aulsk" />)}</div>
          <section className="card pad v em-g28"><span className="sk em-ausk" /><span className="sk em-aulsk" /><span className="sk em-aulsk" /></section>
        </div>
      </main>
      <main className="main em-ponly" aria-busy="true">
        {/* header-ok: the Email app draws its own handoff canvas frame (kit-email .head), not the app PageHeading */}
        <header className="f sb em-phead"><h1 className="h1">Audiences</h1></header>
        <div className="em-pbody">{bars.map((b) => <span key={b} className="sk em-aulsk" />)}</div>
      </main>
      <p className="sr-only" role="status">Loading your audiences</p>
    </>
  )
}
