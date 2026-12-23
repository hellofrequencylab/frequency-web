import Link from 'next/link'
import { Smartphone } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate, AdminSection } from '@/components/templates'
import { buttonClasses } from '@/components/ui/button'
import { NEW_WORLD_FONT_CLASS } from '@/components/sites/new-world-fonts'
import { NewWorldLayoutFrames } from '@/components/spotlight/new-world-layouts-acceptance'

export const metadata = { title: 'New World Spotlight layouts · Admin' }

export const dynamic = 'force-dynamic'

// NEW WORLD SPOTLIGHT LAYOUTS (BLD-214C; the handoff's "Spotlight Layouts" acceptance screen). Staff only. The six link-page
// layouts side by side in phone frames, drawn by the real layout components, in Night or Day, once with a main button and
// once with no links yet. This page is Frequency chrome; New World reaches only the screen inside each frame.

export default async function NewWorldSpotlightLayoutsPage({ searchParams }: { searchParams: Promise<{ register?: string }> }) {
  await requireAdmin('janitor')
  const register = (await searchParams).register === 'day' ? 'day' : 'night'
  const tab = (id: 'night' | 'day', label: string) => (
    <Link href={`/admin/appearance/spotlight-layouts?register=${id}`} aria-current={register === id ? 'page' : undefined} className={buttonClasses(register === id ? 'primary' : 'secondary', 'md')}>
      {label}
    </Link>
  )

  return (
    <AdminTemplate
      icon={Smartphone}
      eyebrow="Theme Studio"
      title="New World Spotlight layouts"
      description="The six link-page layouts side by side, drawn by the live layout code, so each can be matched against the design. Sample content."
      back={{ href: '/admin/appearance/conformance', label: 'New World checks' }}
      actions={
        <span className="flex flex-wrap gap-2" role="group" aria-label="Register">
          {tab('night', 'Night')}
          {tab('day', 'Day')}
        </span>
      }
    >
      <AdminSection title="With a main button" description="Each layout with its doors and the one main button. Phone frames are 390 wide.">
        <NewWorldLayoutFrames register={register} state="button" fontClass={NEW_WORLD_FONT_CLASS} />
      </AdminSection>
      <AdminSection title="No links yet" description="The same six layouts before any function is on. Each shows a one-line empty state and no main button.">
        <NewWorldLayoutFrames register={register} state="empty" fontClass={NEW_WORLD_FONT_CLASS} />
      </AdminSection>
    </AdminTemplate>
  )
}
