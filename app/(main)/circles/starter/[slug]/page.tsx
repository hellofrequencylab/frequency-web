import { notFound, permanentRedirect } from 'next/navigation'
import Link from 'next/link'
import { MapPin, Users, Handshake } from 'lucide-react'
import { DetailTemplate, PageHero } from '@/components/templates'
import { SectionHeader } from '@/components/ui/section-header'
import { StarterBadge } from '@/components/ui/starter-badge'
import { StarterClaim } from '@/components/circles/starter-claim'
import { TemplateHeaderArt } from '@/components/circles/template-art'
import { getTemplateBySlug, templatesEnabled } from '@/lib/circles/templates-data'
import { resolveDetailHero } from '@/lib/layout/detail-hero'
import { CopyInvite } from '@/components/circles/copy-invite'
import { START_STEPS, starterKit } from '@/lib/circles/starter-kit'
import { pageContentMetadata } from '@/lib/page-content'
import { homeCircleHref, houseProgramByStarter, retiredStarterForward } from '@/lib/programs/house-programs'

// The Starter Circle page. A Starter is NOT a row in `circles`: this page reads the staff
// template (`circle_templates`) by slug. Starting it copies the plan into a private draft the
// member owns (StarterClaim). Gated by the master flag, like the gallery and the ideas row.
//
// ONE KIT, SAME SHAPE FOR ALL TWELVE (LIVE-3284, owner 2026-12-09: "a much more cohesive thing for
// anybody new to come in and feel comfortable starting their circle ... make sure every part of the
// process is clear"). In order: what it is, who it is for, the four steps of starting, the first
// meetup as three beats, what you need, an invite to copy, three ground rules, ways to make it
// yours. The page asks a first-time Host for ONE meetup, same time, most weeks. It no longer shows
// the four-Pillar grid, a second weekly meetup or the group thread, and it never says Remix or
// blueprint (docs/NAMING.md). The kit text lives on the template (lib/circles/starter-kit.ts).
export const dynamic = 'force-dynamic'

export function generateMetadata() {
  return pageContentMetadata('/circles', {
    title: 'Starter Circle',
    description: 'A ready-made plan for a Circle: a first meetup, what you need and an invite to send.',
  })
}

export default async function StarterCirclePreview({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  if (!(await templatesEnabled())) notFound()
  // A Program Starter retired when each Program got one Starter (2026-12-09) forwards to the one it became.
  const forward = retiredStarterForward(slug)
  if (forward) permanentRedirect(`/circles/starter/${forward}`)
  const t = await getTemplateBySlug(slug)
  // Owned blueprints are a Program's Chapter template (ADR-864), never a public
  // Starter: rendering one here would show a Space's model as staff content and
  // let it be claimed outside its Program. 404, same as an unknown slug.
  if (!t || !t.isActive || t.ownerSpaceId) notFound()

  const lead = t.about || t.identity || t.oneLiner
  const kit = starterKit(t.callouts)
  // A house Program's Starter (lib/programs/house-programs.ts): the Circle you start is yours to lead, and
  // the Program's home Circle is where Frequency teaches it.
  const program = houseProgramByStarter(t.slug)

  // THE COVER RESOLVES LIKE EVERY OTHER ENTITY PAGE (PROG-P5, ADR-1498). A staff-uploaded
  // photo is the blueprint's own cover, so it is rung 1 of the detail ladder; the header element
  // supplies the height and the overlay, so /admin/elements retunes this band with the rest.
  // `short` is this surface's own default height, the nearest rung to the h-40/sm:h-52 box the
  // page hand-rolled before it adopted, and an operator height master still wins over it.
  const hero = await resolveDetailHero(`/circles/starter/${t.slug}`, {
    entityImage: t.imageUrl,
    size: 'short',
  })

  return (
    <DetailTemplate
      back={{ href: '/circles', label: 'Circles' }}
      // The canonical band, in `hero` rather than spread as `coverImage`, for one reason: a
      // blueprint with no upload wears its DRAWN scene (components/circles/template-art), which is
      // a live node and not a URL. PageHero's `background` slot is exactly that seam (the Around
      // You map is its first caller, ADR-1034), and it wins over `coverImage`, so a blueprint's
      // own art is never outranked by a section image the way an entity's own upload never is.
      // `heading={false}` is load-bearing: the context band below owns this page's single <h1>.
      hero={
        <PageHero
          variant="minimal"
          heading={false}
          title={t.name}
          coverImage={hero.coverImage}
          coverFocus={hero.coverFocus}
          background={
            t.imageUrl ? undefined : <TemplateHeaderArt slug={t.slug} primaryPillar={t.primaryPillar} />
          }
          size={hero.coverSize}
          overlayStyle={hero.coverOverlayStyle}
        />
      }
      title={t.name}
      badges={
        <span className="flex items-center gap-1.5">
          <StarterBadge />
          <span className="inline-flex items-center gap-1 rounded-pill bg-surface-elevated px-2 py-0.5 text-2xs font-medium text-muted">
            <MapPin className="h-3 w-3" aria-hidden /> In person
          </span>
        </span>
      }
      subtitle={t.oneLiner}
    >
      <div className="mx-auto max-w-3xl">
        <StarterClaim templateId={t.id} />

        {program && (
          <p className="mb-4 rounded-card border border-border bg-surface p-4 text-body-sm leading-relaxed text-muted">
            <span className="font-semibold text-text">{program.name} is a Frequency Program.</span> You lead your own{' '}
            {program.name} Circle where you live. The{' '}
            <Link href={homeCircleHref(program, 'member')} className="font-semibold text-primary-strong hover:underline">
              {program.name} home Circle
            </Link>{' '}
            is where Frequency teaches it and trains hosts.
          </p>
        )}

        {lead && <p className="text-body leading-relaxed text-text">{lead}</p>}

        {t.audience && (
          <section className="mt-8">
            <SectionHeader title="Who it's for" />
            <p className="text-body-sm leading-relaxed text-muted">{t.audience}</p>
          </section>
        )}

        <section className="mt-8">
          <SectionHeader title="How starting works" />
          <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {START_STEPS.map((step, i) => (
              <li key={step.title} className="flex items-start gap-3 rounded-card border border-border bg-surface p-4">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-pill bg-primary-bg text-body-sm font-semibold text-primary-strong">
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <p className="text-body-sm font-semibold text-text">{step.title}</p>
                  <p className="mt-0.5 text-body-sm leading-relaxed text-muted">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {(kit.firstMeetup.length > 0 || t.meetup.text) && (
          <section className="mt-8">
            <SectionHeader title="Your first meetup" />
            {t.meetup.text && (
              <p className="mb-3 text-body-sm leading-relaxed text-muted">
                {t.meetup.text}
                {t.meetup.length ? <span className="text-subtle"> · {t.meetup.length}</span> : null}
              </p>
            )}
            <div className="space-y-3">
              {kit.firstMeetup.map((beat) => (
                <div key={beat.label || beat.body} className="rounded-card border border-border bg-surface p-4">
                  {beat.label && <p className="eyebrow text-subtle">{beat.label}</p>}
                  <p className="mt-1 text-body-sm leading-relaxed text-text">{beat.body}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {(kit.need || t.sizeLabel) && (
          <section className="mt-8">
            <SectionHeader title="What you need" />
            {kit.need && <p className="text-body-sm leading-relaxed text-muted">{kit.need}</p>}
            {t.sizeLabel && (
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-pill bg-surface-elevated px-3 py-1 text-body-sm text-muted">
                <Users className="h-3.5 w-3.5" aria-hidden /> Works best with {t.sizeLabel} people. Three is enough to start.
              </p>
            )}
          </section>
        )}

        {kit.invite && (
          <section className="mt-8">
            <SectionHeader title="The invite" />
            <p className="mb-3 text-body-sm leading-relaxed text-muted">
              Send this to three people you would like to see more often. Fill in the day, time and place.
            </p>
            <CopyInvite text={kit.invite} />
          </section>
        )}

        {t.agreements.length > 0 && (
          <section className="mt-8">
            <SectionHeader title="Three ground rules" />
            <p className="mb-3 text-body-sm leading-relaxed text-muted">Say them out loud at the first meetup. That is all it takes.</p>
            <ul className="space-y-2">
              {t.agreements.map((a, i) => (
                <li key={i} className="flex items-start gap-2 text-body-sm leading-relaxed text-muted">
                  <Handshake className="mt-0.5 h-4 w-4 shrink-0 text-primary-strong" aria-hidden />
                  {a}
                </li>
              ))}
            </ul>
          </section>
        )}

        {t.remixOptions.length > 0 && (
          <section className="mt-8">
            <SectionHeader title="Make it yours" />
            <p className="mb-3 text-body-sm leading-relaxed text-muted">The plan is a starting point. Some ways people bend it:</p>
            <ul className="flex flex-wrap gap-2">
              {t.remixOptions.map((o, i) => (
                <li key={i} className="rounded-pill bg-surface-elevated px-3 py-1 text-body-sm text-muted">
                  {o}
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="mt-10">
          <StarterClaim templateId={t.id} />
        </div>
        <p className="mt-4 text-body-sm text-muted">
          Want the longer version first?{' '}
          <Link href="/help/leading/how-to-start-a-circle" className="font-semibold text-primary-strong hover:underline">
            Read how to start a Circle
          </Link>
          .
        </p>
      </div>
    </DetailTemplate>
  )
}
