import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Library } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { getCallerProfile } from '@/lib/auth'
import { libraryReaderFor } from '@/lib/programs/library-access'
import { AdminTemplate, AdminSection } from '@/components/templates'
import { StatusChip } from '@/components/admin/status'
import { listLibraryPrograms } from '@/lib/programs/library-data'

export const metadata = { title: 'Program Library · Admin' }

// Program Library (owner 2026-12-09): the back end of every Program in one list. A Program is a Channel
// with a Chapter blueprint (ADR-864). Each row opens that Program's kit, Chapters and to-do list.
export const dynamic = 'force-dynamic'

export default async function ProgramLibraryPage() {
  await requireAdmin('host', { staff: 'community' })
  // A Program a Space runs is listed only for staff and that Space's own people (library-access.ts).
  const caller = await getCallerProfile()
  if (!caller) redirect('/')
  const programs = await listLibraryPrograms(await libraryReaderFor(caller))

  return (
    <AdminTemplate
      title="Program Library"
      eyebrow="Community"
      icon={Library}
      width="wide"
      description="Every Program and its back end: the kit, the Chapters and the to-do list. Every Program gets the same kit, and a slot shows filler until someone writes it."
    >
      <AdminSection>
        {programs.length === 0 ? (
          <p className="text-body-sm text-muted">No Programs yet. A Program is a Channel with a Chapter blueprint.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-body-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted">
                  <th className="py-2 pr-4 font-medium">Program</th>
                  <th className="py-2 pr-4 font-medium">Run by</th>
                  <th className="py-2 pr-4 font-medium">Chapters</th>
                  <th className="py-2 pr-4 font-medium">Kit ready</th>
                  <th className="py-2 pr-4 font-medium">Open to-dos</th>
                </tr>
              </thead>
              <tbody>
                {programs.map((p) => (
                  <tr key={p.id} className="border-b border-border/60">
                    <td className="py-3 pr-4">
                      <Link href={`/admin/program-library/${p.slug}`} className="font-medium text-foreground hover:underline">
                        {p.name}
                      </Link>
                      {!p.isActive ? (
                        <span className="ml-2">
                          <StatusChip tone="neutral" size="sm">Paused</StatusChip>
                        </span>
                      ) : null}
                    </td>
                    <td className="py-3 pr-4">{p.runBy.kind === 'frequency' ? 'Frequency' : p.runBy.name}</td>
                    <td className="py-3 pr-4">{p.chapters}</td>
                    <td className="py-3 pr-4">
                      {p.kit.ready} of {p.kit.total}
                      {p.kit.written > p.kit.ready ? (
                        <span className="text-muted"> ({p.kit.written - p.kit.ready} in draft)</span>
                      ) : null}
                    </td>
                    <td className="py-3 pr-4">{p.openTodos === null ? <span className="text-muted">No list yet</span> : p.openTodos}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminSection>
    </AdminTemplate>
  )
}
