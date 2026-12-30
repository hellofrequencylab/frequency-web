// Program — the owner surface for Programs on Channels. A Space on Business runs its
// model as a Program: a Channel it owns (topical_channels.owner_space_id) whose Chapter blueprint
// (template_id) is a snapshot of its flagship circle, so members anywhere can start Chapters from it.
// Mirrors the sibling settings-page pattern (collaborators / airwaves): resolve the caller, resolve +
// gate the Space (canManage || staffViewing, else 404 with no existence leak), feature-lock on the
// `program` function, and frame the body in the FocusTemplate. The chrome auto-registers via the
// /spaces/<slug>/settings* pattern in page-chrome.ts, so no rail edit is needed. v1 was create-only;
// ADR-869 makes this a real editor: display copy, blueprint refresh, and pause/resume are self-serve.
// Deleting a Program stays a crew call (the quiet note at the bottom says so).
//
// ── AND `?plan=<space_plans.id>`, THE PRODUCTION ROAD (PROG-CAL9, ADR-1386) ─────────────────────
// "Make it a Production" on the Plan board opens this page for a Plan whose target kind is
// `program`. The Plan is resolved HERE only to name itself on screen and to ride into the create
// form. The authority that decides whether the link may be MADE lives in actions.ts, which
// re-resolves it through the same `getSpacePlan` on the caller's own session at write time; a
// page-level read is never a permit. A `?plan=` this Space does not run is reported, never
// dropped, the same way /journeys/new reports one.

import { consoleBack } from '@/lib/spaces/console-back'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Network, UsersRound } from 'lucide-react'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { Button, buttonClasses } from '@/components/ui/button'
import { Field, Input, Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { mayRunProgram } from '@/lib/programs/program-access'
import { UpsellTease } from '@/components/upsell/upsell-tease'
import { resolveSpaceTeaseGate } from '@/lib/pricing/tease-gate'
import { programTeaseBody, programTeaseCta, programWallHref } from '@/lib/spaces/program-wall'
import { listCirclesForSpace } from '@/lib/circles/store'
import { readSpacePrograms, readChapters, readProgramGuide } from '@/lib/channels/programs'
import { ProgramUnreadState } from './program-screen'
import { getSpacePlan } from '@/lib/calendar/plans-store'
import {
  createSpaceProgramAction,
  updateSpaceProgramAction,
  refreshProgramBlueprintAction,
  setProgramPausedAction,
} from './actions'

export const metadata = { title: 'Program' }

// Plain-voice copy for the short error codes the actions bounce back with.
const ERROR_COPY: Record<string, string> = {
  denied: 'You do not have access to do that here.',
  missing: 'Fill in every field before saving.',
  circle: 'Pick one of your own live circles as the blueprint.',
  failed: 'That did not go through. Try again in a moment.',
}

export default async function SpaceProgramPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ error?: string; saved?: string; plan?: string }>
}) {
  const [{ slug }, { error, saved, plan: planParam }] = await Promise.all([params, searchParams])
  const planId = typeof planParam === 'string' ? planParam.trim() : ''
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()

  const { canManage, staffViewing } = await resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole)
  if (!canManage && !staffViewing) notFound()

  const brandName = space.brandName ?? space.name
  // PATH A BOUNDARY: the seat and the `program` entitlement (lib/programs/program-access.ts), the
  // same question the actions and the Chapters screen ask, so the page can never
  // show a form its own action would refuse.
  const featureLocked = !staffViewing && !(await mayRunProgram(space, viewerProfileId))

  if (featureLocked) {
    return (
      <ConsoleFocusTemplate
        eyebrow={brandName}
        title="Program"
        description="Run your model as a Program. Your flagship circle becomes the blueprint, and members start Chapters anywhere."
        back={consoleBack(slug, 'programs')}
      >
        <p className="rounded-card border border-border bg-surface p-6 text-body-sm text-muted">
          Program is turned off for this space, or your role does not include it. An admin can turn it on
          in the module settings.
        </p>
      </ConsoleFocusTemplate>
    )
  }

  // A read that FAILED is not a Space with no Program (round 5). Without this the page would
  // offer "create your Program" to a Space that already runs one. Say so, offer another try
  // (keeping the Plan this was opened from), and show no form.
  const programsRead = await readSpacePrograms(space.id)
  if (!programsRead.ok) {
    return (
      <ConsoleFocusTemplate
        eyebrow={brandName}
        title="Program"
        description="Your Program, its Channel, and the Chapters running your model."
        back={consoleBack(slug, 'programs')}
      >
        <ProgramUnreadState
          retryHref={`/spaces/${slug}/settings/program${planId ? `?plan=${encodeURIComponent(planId)}` : ''}`}
        />
      </ConsoleFocusTemplate>
    )
  }
  const programs = programsRead.programs
  const guides = new Map(await Promise.all(programs.map(async p =>
    [p.id, staffViewing ? null : await readProgramGuide(space.id, p.templateId)] as const,
  )))
  const chaptersByProgram = Object.fromEntries(
    await Promise.all(programs.map(async (p) => [p.id, await readChapters(p.id)] as const)),
  )
  // The blueprint candidates: this Space's own live circles (drafts and archived never qualify).
  const liveCircles = (await listCirclesForSpace(space.id)).filter(
    (c) => c.status !== 'draft' && c.status !== 'archived',
  )
  const errorMsg = error ? ERROR_COPY[error] : null

  // The Plan this Program is being produced from. Null when there is no `?plan=`, when it is not
  // one this Space runs, or when RLS does not let this caller see it.
  const spacePlan = planId ? await getSpacePlan(space.id, planId) : null
  // A `?plan=` that could not be honoured. Said out loud, never swallowed: the operator would
  // otherwise create the Program believing it was the Plan's Production and find the Plan still
  // sitting under Planning afterwards, with nothing anywhere explaining why.
  const droppedPlanLink = !!planId && !spacePlan

  // BETA FOUNDER PUSH (ADR-875) / Phase E tease (ADR-466). Running a Program is Business depth. While
  // the beta grace window is open this Space HAS it without paying, so the resolver hands back the warm
  // notice (the derived plan name, when memberships start, and the founder invite) rather
  // than any claim of a lock. Once the gates bite it becomes the ordinary tease. A Space that already
  // pays, by Stripe or by cash, and a Founding Business are resolved out inside the resolver.
  const programTease = staffViewing ? null : await resolveSpaceTeaseGate(space, 'program')
  // The Crew door only helps when the Space OWNER holds Crew (LIVE-2901), so only the owner is sent there.
  const viewerIsOwner = !!space.ownerProfileId && space.ownerProfileId === viewerProfileId

  return (
    <ConsoleFocusTemplate
      eyebrow={brandName}
      title="Program"
      description={
        programs.length > 0
          ? 'Your Program, its Channel, and the Chapters running your model.'
          : 'Run your model as a Program. Your flagship circle becomes the blueprint, and members start Chapters anywhere.'
      }
      back={consoleBack(slug, 'programs')}
    >
      <div className="space-y-6">
        {canManage && !staffViewing && (
          <Link href={`/academy?space=${encodeURIComponent(space.slug)}#programs`} className="inline-flex text-body-sm font-semibold text-primary-strong hover:underline">
            Choose a Frequency Starter in Academy
          </Link>
        )}
        {programTease && (
          <UpsellTease
            target="space-program"
            live={programTease.live}
            locked={programTease.locked}
            notice={programTease.notice}
            href={programWallHref(slug, viewerIsOwner)}
            title="Keep running your model as a Program"
            body={programTeaseBody(viewerIsOwner)}
            cta={programTeaseCta(viewerIsOwner)}
          />
        )}
        {errorMsg && (
          <p className="rounded-control border border-danger/30 bg-danger-bg px-3 py-2 text-body-sm text-danger">
            {errorMsg}
          </p>
        )}
        {!errorMsg && saved && (
          <p className="rounded-control border border-success/30 bg-success-bg px-3 py-2 text-body-sm text-success">
            Saved.
          </p>
        )}
        {spacePlan && (
          <p className="rounded-control border border-border bg-surface px-3 py-2 text-body-sm text-muted">
            Producing <span className="font-medium text-text">{spacePlan.title}</span>.
            {programs.length > 0
              ? ' This space already runs a Program, so this page edits the one you have.'
              : ' Creating the Program below moves that Plan to Production.'}
          </p>
        )}
        {droppedPlanLink && (
          <p className="rounded-control border border-warning/40 bg-warning-bg/30 px-3 py-2 text-body-sm text-text">
            You opened this from a Plan this space does not run, so the Program below will not be
            linked to it. Open the Plan from the space Calendar and try again.
          </p>
        )}

        {programs.length > 0 ? (
          <>
            {programs.map((program) => {
              const chaptersRead = chaptersByProgram[program.id]
              // A count that could not be read is said as that, never as "No Chapters yet".
              const chaptersUnread = !chaptersRead?.ok
              const chapters = chaptersRead?.ok ? chaptersRead.chapters : []
              return (
                <div key={program.id} className="space-y-6">
                  <section className="rounded-card border border-border bg-surface p-6">
                    <SectionHeader
                      title={program.name}
                      href={program.isActive ? `/channels/${program.slug}` : undefined}
                      action={
                        program.isActive ? (
                          <Link href={`/channels/${program.slug}`} className={buttonClasses('secondary', 'sm')}>
                            View the Channel
                          </Link>
                        ) : (
                          <span className="rounded-pill border border-warning/60 px-3 py-1 text-meta font-medium text-warning">
                            Paused
                          </span>
                        )
                      }
                    />
                    {program.description && <p className="text-body-sm text-muted">{program.description}</p>}
                    <div className="mt-4 space-y-3 text-body-sm">
                      <p className="flex items-center gap-2 text-text">
                        <UsersRound className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
                        {chaptersUnread
                          ? 'Could not load your Chapters just now. Reload this page to try again.'
                          : chapters.length === 0
                          ? 'No Chapters yet. The first one starts when a member runs your blueprint.'
                          : chapters.length === 1
                            ? '1 Chapter is running your model.'
                            : `${chapters.length} Chapters are running your model.`}
                      </p>
                      <p className="text-muted">
                        Members see {program.name} as a Channel. They can tune in, follow the feed, find a
                        Chapter near them, or start one from your blueprint.
                      </p>
                    </div>
                  </section>

                  <form
                    action={updateSpaceProgramAction.bind(null, slug, program.id)}
                    className="space-y-4 rounded-card border border-border bg-surface p-6"
                  >
                    <SectionHeader title="Edit your Program" />
                    <p className="text-body-sm text-muted">
                      Renaming keeps the Channel at the same address, so every shared link keeps working.
                    </p>
                    <Field label="Program name" hint="The name members see on the Channel.">
                      <Input name="name" required maxLength={80} defaultValue={program.name} />
                    </Field>
                    <Field label="One liner" hint="One plain sentence on what a Chapter does together.">
                      <Input name="oneLiner" required maxLength={160} defaultValue={program.description ?? ''} />
                    </Field>
                    {!staffViewing && (guides.get(program.id) == null ? (
                      <p role="alert" className="text-body-sm text-muted">We could not load your host guide. Reload to edit it. Other changes leave it in place.</p>
                    ) : (
                      <Field label="Host guide" hint="Write your welcome, prompts and steps in order. New hosts see this in their Circle editor. Existing Chapters keep their guide.">
                        <Textarea name="hostGuide" rows={7} maxLength={4000} defaultValue={guides.get(program.id) ?? ''} />
                      </Field>
                    ))}
                    <Button type="submit">Save changes</Button>
                  </form>

                  <form
                    action={refreshProgramBlueprintAction.bind(null, slug, program.id)}
                    className="space-y-4 rounded-card border border-border bg-surface p-6"
                  >
                    <SectionHeader title="Blueprint" />
                    <p className="text-body-sm text-muted">
                      The blueprint is the snapshot every new Chapter starts from, saved when you created
                      this Program. Refresh it to save the current setup of one of your live circles
                      instead. Chapters already running keep what they have; only future Chapters start
                      from the new snapshot.
                    </p>
                    <Field label="Snapshot from" hint="One of your live circles. Its current setup becomes the new blueprint.">
                      <Select name="sourceCircleId" required defaultValue="">
                        <option value="" disabled>
                          Pick a circle
                        </option>
                        {liveCircles.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Button type="submit" variant="secondary">
                      Refresh blueprint
                    </Button>
                  </form>

                  <section className="space-y-4 rounded-card border border-border bg-surface p-6">
                    <SectionHeader title={program.isActive ? 'Pause your Program' : 'Resume your Program'} />
                    <p className="text-body-sm text-muted">
                      {program.isActive
                        ? 'Paused: the Channel page is hidden and no new Chapters can start. Members and Chapters keep everything they have.'
                        : 'This Program is paused. The Channel page is hidden and no new Chapters can start. Resuming brings both straight back.'}
                    </p>
                    <form action={setProgramPausedAction.bind(null, slug, program.id, program.isActive)}>
                      <Button type="submit" variant={program.isActive ? 'warningOutline' : 'successOutline'}>
                        {program.isActive ? 'Pause Program' : 'Resume Program'}
                      </Button>
                    </form>
                  </section>
                </div>
              )
            })}
            <nav aria-label="Program screens" className="flex flex-wrap gap-3">
              <Link href={`/spaces/${slug}/settings/program/chapters`} className={buttonClasses('secondary', 'sm')}>
                See your Chapters
              </Link>
            </nav>
            <p className="text-meta text-subtle">Deleting a Program goes through the crew. Everything else here is yours.</p>
          </>
        ) : liveCircles.length === 0 ? (
          <EmptyState
            icon={Network}
            title="Your Program starts with a circle"
            description="A Program turns your flagship circle into a blueprint members can start Chapters from. Create a circle in this space first, then come back."
            action={
              <div className="flex flex-wrap gap-3">
                <Link href={`/academy?space=${encodeURIComponent(slug)}#programs`} className={buttonClasses('primary', 'sm')}>
                  Choose a Frequency starter
                </Link>
                <Link href={`/spaces/${slug}/manage/circles`} className={buttonClasses('secondary', 'sm')}>
                  Go to Circles
                </Link>
              </div>
            }
          />
        ) : (
          <form
            action={createSpaceProgramAction.bind(null, slug, spacePlan?.id ?? null)}
            className="space-y-4 rounded-card border border-border bg-surface p-6"
          >
            <SectionHeader title="Create your Program" />
            <p className="text-body-sm text-muted">
              Pick your flagship circle and we save its setup as the blueprint. Your Program gets its own
              Channel, and members anywhere can start a Chapter from it.
            </p>
            <Field label="Program name" hint="The name members see on the Channel.">
              <Input name="name" required maxLength={80} placeholder="MoFlow" />
            </Field>
            <Field label="One liner" hint="One plain sentence on what a Chapter does together.">
              <Input name="oneLiner" required maxLength={160} placeholder="A weekly movement session run by locals, anywhere." />
            </Field>
            <Field label="Blueprint circle" hint="Your flagship circle. Its setup becomes the blueprint every Chapter starts from.">
              <Select name="sourceCircleId" required defaultValue="">
                <option value="" disabled>
                  Pick a circle
                </option>
                {liveCircles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="submit">Create Program</Button>
          </form>
        )}
      </div>
    </ConsoleFocusTemplate>
  )
}
