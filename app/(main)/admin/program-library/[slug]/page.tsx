import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Library } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { getCallerProfile } from '@/lib/auth'
import { libraryReaderFor } from '@/lib/programs/library-access'
import { AdminTemplate, AdminSection } from '@/components/templates'
import { StatusChip } from '@/components/admin/status'
import { getLibraryProgram } from '@/lib/programs/library-data'
import { kitProgress, kitView } from '@/lib/programs/kit'
import { plansPlaceHref } from '@/lib/calendar/plans-place'
import { HOME_TZ } from '@/lib/time/home-zone'
import { KitSlotForm, StartPlanButton } from '@/components/admin/program-library/kit-slot-form'
import { isOpenTask } from '@/lib/crm/tasks-core'

export const metadata = { title: 'Program · Admin' }

// One Program's back end: its kit (every slot of the shared template, filler until written), its
// blueprint, its Chapters and its to-do list (the linked Space Plan).
export const dynamic = 'force-dynamic'

export default async function ProgramLibraryDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  await requireAdmin('host', { staff: 'community' })
  // Another Space's Program answers exactly like a slug that does not exist (library-access.ts).
  const caller = await getCallerProfile()
  if (!caller) redirect('/')
  const program = await getLibraryProgram(slug, await libraryReaderFor(caller))
  if (!program) notFound()

  const groups = kitView(program.name, program.kitRows)
  const progress = kitProgress(program.kitRows)
  const openTodos = program.plan?.todos.filter((t) => isOpenTask(t.status)) ?? []
  const doneTodos = program.plan?.todos.filter((t) => !isOpenTask(t.status)) ?? []

  return (
    <AdminTemplate
      title={program.name}
      eyebrow="Program Library"
      icon={Library}
      width="wide"
      back={{ href: '/admin/program-library', label: 'Program Library' }}
      description={program.description ?? undefined}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip tone="neutral" size="sm">
            {program.runBy.kind === 'frequency' ? 'Run by Frequency' : `Run by ${program.runBy.name}`}
          </StatusChip>
          <StatusChip tone={progress.ready === progress.total ? 'success' : 'info'} size="sm">
            Kit {progress.ready} of {progress.total} ready
          </StatusChip>
        </div>
      }
    >
      <AdminSection
        title="To-do list"
        description="The Program's Plan. Tick tasks off in Projects."
        actions={
          program.plan ? (
            <Link
              href={plansPlaceHref(program.plan.spaceSlug, { plan: program.plan.id })}
              className="text-body-sm font-medium text-primary hover:underline"
            >
              Open in Projects
            </Link>
          ) : null
        }
      >
        {program.plan ? (
          <div className="space-y-2 text-body-sm">
            {openTodos.length === 0 ? <p className="text-muted">Nothing open. Nice.</p> : null}
            <ul className="space-y-1.5">
              {openTodos.map((t) => (
                <li key={t.id} className="flex items-baseline justify-between gap-4">
                  <span>{t.title}</span>
                  {t.dueAt ? (
                    <span className="shrink-0 text-muted">
                      {new Date(t.dueAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: HOME_TZ })}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
            {doneTodos.length > 0 ? <p className="text-muted">{doneTodos.length} done</p> : null}
          </div>
        ) : (
          <div className="space-y-3 text-body-sm">
            <p className="text-muted">
              No to-do list yet. Starting one makes a Plan with the standard launch list on{' '}
              {program.runBy.kind === 'frequency' ? 'the Frequency Space' : program.runBy.name}.
            </p>
            <StartPlanButton channelId={program.id} programSlug={program.slug} />
          </div>
        )}
      </AdminSection>

      {groups.map((g) => (
        <AdminSection key={g.key} title={g.label}>
          <div className="space-y-4">
            {g.slots.map((s) => (
              <KitSlotForm key={s.key} channelId={program.id} programSlug={program.slug} slot={s} />
            ))}
          </div>
        </AdminSection>
      ))}

      <AdminSection
        title="Blueprint and Chapters"
        description="The Chapter blueprint holds the Circle about text, meetup and agreements. Every published Circle running the Program is its Chapter."
        actions={
          program.blueprintSlug ? (
            <Link href={`/admin/circle-templates/${program.blueprintSlug}`} className="text-body-sm font-medium text-primary hover:underline">
              Edit the blueprint
            </Link>
          ) : null
        }
      >
        {program.chapters.length === 0 ? (
          <p className="text-body-sm text-muted">No Chapters yet.</p>
        ) : (
          <ul className="space-y-1.5 text-body-sm">
            {program.chapters.map((c) => (
              <li key={c.id}>
                <Link href={`/circles/${c.slug}`} className="hover:underline">
                  {c.name}
                </Link>
                <span className="text-muted">
                  {c.city ? ` · ${c.city}` : ''} · {c.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </AdminSection>
    </AdminTemplate>
  )
}
