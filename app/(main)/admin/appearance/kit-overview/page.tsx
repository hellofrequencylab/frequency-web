import { LayoutGrid } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate, AdminSection } from '@/components/templates'
import { SegmentedLinks } from '@/components/ui/segmented-control'
import { KitOverviewMatrix } from '@/components/admin/theme-studio/kit-overview'
import { NEW_WORLD_FONT_CLASS } from '@/components/sites/new-world-fonts'
import { isKitOverviewNiche, kitOverviewKits, kitOverviewPresets, newWorldKitOverview, type KitOverviewRegister } from '@/lib/theme/new-world-kit-overview'

export const metadata = { title: 'Kit overview · Admin' }

export const dynamic = 'force-dynamic'

// NEW WORLD KIT OVERVIEW (BLD-214A; the owner's Claude Design handoff, acceptance screen 2 of 6). Staff only. The acceptance
// matrix: one row per function, drawn from the one function list and the live kits (lib/theme/new-world-kit-overview.ts) on
// all four surfaces. The page is Frequency admin chrome; only the framed previews wear New World (the fonts class below
// sets the theme's face variables and paints nothing by itself).

const BASE = '/admin/appearance/kit-overview'
const href = (kit: string, register: KitOverviewRegister) => `${BASE}?kit=${kit}&register=${register}`

export default async function NewWorldKitOverviewPage({ searchParams }: { searchParams: Promise<{ kit?: string | string[]; register?: string | string[] }> }) {
  await requireAdmin('janitor')
  const params = await searchParams
  const kits = kitOverviewKits()
  const presets = kitOverviewPresets()
  const niche = isKitOverviewNiche(params.kit) ? params.kit : presets.allOn ?? kits[0]!.niche
  const register: KitOverviewRegister = params.register === 'day' ? 'day' : 'night'
  const overview = newWorldKitOverview(niche, register)
  const offCount = (n: number) => (n === 1 ? 'One function off' : `${n} functions off`)
  const states = [
    ...(presets.allOn ? [{ href: href(presets.allOn, register), label: 'Every function on' }] : []),
    ...(presets.someOff ? [{ href: href(presets.someOff, register), label: offCount(kits.find((k) => k.niche === presets.someOff)!.off) }] : []),
  ]
  const summary = overview.off
    ? `${overview.kit.label} has ${overview.off === 1 ? 'one function' : `${overview.off} functions`} off. ${overview.off === 1 ? 'That row shows' : 'Those rows show'} the reason and no frame.`
    : `${overview.kit.label} has every function on.`

  return (
    <AdminTemplate
      icon={LayoutGrid}
      eyebrow="Theme Studio"
      title="Kit overview"
      back={{ href: '/admin/appearance', label: 'Theme Studio' }}
      description={`Twelve functions, four surfaces. One row per function. Left: the Frequency tool behind it and why it is there. Middle: the website block in a 1280 frame. Right: the same record as a Spotlight door, a Space tab and an email card. Sample content throughout. ${summary}`}
    >
      <div data-kit-overview-fonts="" className={`flex min-w-0 flex-col gap-6 ${NEW_WORLD_FONT_CLASS}`}>
        <div data-kit-overview-bar="" className="z-10 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border border-border bg-surface-elevated px-3 py-2 lift-1 md:sticky md:top-[var(--app-header-h)]">
          {states.length > 0 && <SegmentedLinks label="Kit state" activeHref={href(niche, register)} links={states} />}
          <SegmentedLinks label="Kit" activeHref={href(niche, register)} links={kits.map((k) => ({ href: href(k.niche, register), label: k.label }))} />
          <SegmentedLinks label="Register" activeHref={href(niche, register)} links={[{ href: href(niche, 'night'), label: 'Night' }, { href: href(niche, 'day'), label: 'Day' }]} />
        </div>
        <AdminSection>
          <KitOverviewMatrix overview={overview} />
          {overview.undrawn.length > 0 && (
            <p className="border-t border-border pt-4 text-body-sm text-muted">
              The function list also carries {overview.undrawn.join(' and ')}. The acceptance screen draws twelve rows and does not include {overview.undrawn.length === 1 ? 'it' : 'them'}.
            </p>
          )}
        </AdminSection>
      </div>
    </AdminTemplate>
  )
}
