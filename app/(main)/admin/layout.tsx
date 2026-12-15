import { requireAdminFloor } from '@/lib/admin/guard'
import { FrequencyAdminConsole } from '@/components/frequency/admin/admin-console'
import { spaceNavItems } from '@/components/frequency/admin/space-console'
import { isStaff } from '@/lib/core/roles'
import { FREQUENCY_FACE_SLUG } from '@/lib/spaces/frequency-face'

// Admin route group. The guard is the single entry gate (host+); a viewer without
// access is redirected home rather than shown a dead-end 404. Pages re-assert their
// own minimum via requireAdmin(min). The console wears the Frequency admin shell (the glass sidebar
// over the admin_header menu, the sticky top bar), ADR-1737. Staff also get the Frequency Space (hq) as one
// place in the rail: the same entity as this console, seen from outside (lib/spaces/frequency-face.ts).
// The page editor door needs a manager pass, so it shows from the Space's own pages, not from here.

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { profileId, role, webRole, staffRole } = await requireAdminFloor()

  return (
    <FrequencyAdminConsole
      profileId={profileId}
      role={role}
      webRole={webRole}
      staffRole={staffRole}
      face={isStaff(webRole) ? { slug: FREQUENCY_FACE_SLUG, items: spaceNavItems(FREQUENCY_FACE_SLUG, false) } : null}
    >
      {children}
    </FrequencyAdminConsole>
  )
}
