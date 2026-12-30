import type { Metadata } from 'next'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { getBuildViewer } from '@/lib/build-access/store'
import { getCallerProfile } from '@/lib/auth'
import { isOnTeam } from '@/lib/team/profile'
import { huntSwitchOn } from '@/lib/hunts/flags'
import { chartResonanceMembersOn } from '@/lib/resonance/chart-flag'
import { listManagedSpaces } from '@/lib/spaces/managed'
import { isConsoleSpaceType } from '@/lib/spaces/types'
import { loadSpaceApps } from '@/lib/apps/space-launcher'
import { publicIntent, intentHref } from '@/lib/apps/intent'
import { myApps } from '@/lib/apps/products'
import { FocusTemplate } from '@/components/templates'
import { tryPlan } from '@/lib/apps/local-plan-action'
import { planPreview } from '@/lib/apps/local-pricing'
import { amountText, measures } from '@/lib/apps/plan-preview'
import { AppShelf } from '@/components/frequency/site/pages/app-studio/app-shelf'
import { personalTileStats } from '@/lib/apps/tile-stats'

export const metadata: Metadata = { title: 'Apps', robots: { index: false, follow: false } }

export default async function AppsPage({ searchParams }: {
  searchParams: Promise<{ space?: string | string[]; tool?: string | string[] }>
}) {
  const [caller, { space: selected, tool }] = await Promise.all([getCallerProfile(), searchParams])
  const intent = publicIntent(tool)
  if (!caller) {
    const next = intentHref(intent, selected)
    if (next === '/apps') redirect('/sign-in?next=/apps')
    redirect('/sign-in?next=' + encodeURIComponent(next))
  }
  const [managed, viewer] = await Promise.all([listManagedSpaces(), getBuildViewer()])
  const spaces = managed.filter(s=>isConsoleSpaceType(s.type))
  const choices = spaces.map(({slug,name})=>({ slug,name }))
  const selectedSpace = spaces.find(s=>s.slug===selected)
  if (selected && !selectedSpace) notFound()
  // Only the isolated localhost account may combine the two Build surfaces
  // with the signed-in launcher. All other environments retain the usual page.
  const sample = spaces.length===1 && spaces[0].slug==='sample-studio' ? spaces[0] : null
  if (!intent && planPreview && process.env.NEXT_PUBLIC_SUPABASE_URL==='http://localhost:3000/__sample' &&
      sample && (viewer.isStaff || (viewer.openable.has('apps') && viewer.openable.has('app-catalog')))) {
    const { buildGate } = await import('@/app/(brief)/build/_library/gate')
    const [libraryLocked, pricingLocked] = await Promise.all([
      buildGate('apps',{bare:true}), buildGate('app-catalog',{bare:true}),
    ])
    if (!libraryLocked && !pricingLocked) {
      const [initialTrial, studio, team] = await Promise.all([
        tryPlan({type:'read'}), loadSpaceApps(sample.slug,sample.id,caller), isOnTeam(caller.id),
      ])
      if (initialTrial && studio) {
        const [{ MemberExplorer }, { appLibraryLinks }, { appNotes }, { spaceDestinations }] = await Promise.all([
          import('@/components/frequency/site/pages/app-studio/member-explorer'),
          import('@/app/(marketing)/build/apps/app-library-links'),
          import('@/app/(marketing)/build/apps/app-notes'),
          import('@/lib/apps/space-launcher'),
        ])
        const links = await appLibraryLinks({launcher:'/apps?space=sample-studio',entries:spaceDestinations(studio.entries)})
        const personal = myApps({ team, trails:huntSwitchOn('authoring'), playTrails:huntSwitchOn('enabled'), charts:chartResonanceMembersOn() })
        return <FocusTemplate width="full">
          <MemberExplorer notes={appNotes} links={links} openStudio={!!selectedSpace}
            personal={{entries:personal, home:null, scope:caller.id+'.personal'}}
            studio={{...studio,scope:caller.id+'.'+sample.id}} initialTrial={initialTrial} testPlanAction={tryPlan}/>
        </FocusTemplate>
      }
    }
  }
  // The personal launcher shows live counts on each app (LIVE-5099); a Space launcher keeps its own.
  const [view, live] = await Promise.all([
    selectedSpace ? loadSpaceApps(selectedSpace.slug, selectedSpace.id, caller) : isOnTeam(caller.id).then(team => ({
      entries: myApps({
        team, trails: huntSwitchOn('authoring'), playTrails: huntSwitchOn('enabled'),
        charts: chartResonanceMembersOn(),
      }),
      home: null,
    })),
    selectedSpace ? null : personalTileStats(caller.id),
  ])

  if (!view) notFound()
  const trial = planPreview && selectedSpace?.slug === 'sample-studio'
    ? await tryPlan({type:'read'}) : null
  const summary = trial?.summary
  const scope = caller.id + '.' + (selectedSpace?.id ?? 'personal')
  return (
    <FocusTemplate width="xl" title="My apps" accent eyebrow={selectedSpace?.name ?? 'My Frequency'}>
      {(viewer.isStaff || viewer.openable.has('apps')) && <nav aria-label="Explore Frequency" className="flex flex-wrap items-center gap-x-6 gap-y-1 pb-5 text-body-sm [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a:hover]:underline font-semibold text-primary">
        <Link prefetch={false} href="/build/apps">App library</Link>
        {(viewer.isStaff || viewer.openable.has('system-map')) && <Link prefetch={false} href="/build/system-map">System map</Link>}
        <Link prefetch={false} href={viewer.isStaff || viewer.openable.has('app-catalog') ? '/build/app-catalog' : '/pricing'}>Plan builder</Link>
        <Link prefetch={false} href="/build/apps/spaces-audit">Spaces audit</Link>
      </nav>}
      {trial && summary && <details className="mb-6 text-body-sm">
        <summary className="cursor-pointer py-2 font-semibold">
          Local test · {summary.title} · {summary.expired ? 'Period ended' : '$' + summary.total.toLocaleString('en-US') + (summary.interval === 12 ? ' upfront' : '/mo')} · View usage
        </summary>
        <p className="mb-3">Month {trial.state.month} of the simulation. App access and billing stay unchanged.</p>
        <dl className="mb-3 grid gap-x-10 gap-y-2 sm:grid-cols-2">
          {measures.filter(m => Object.hasOwn(summary.limits,m.key)).map(m =>
            <div key={m.key} className="flex justify-between gap-3">
              <dt>{m.label}</dt>
              <dd className="tabular-nums">{(trial.state.used[m.key] ?? 0).toLocaleString('en-US')} / {amountText(summary.limits[m.key])}</dd>
            </div>
          )}
        </dl>
        <Link className="font-semibold text-primary hover:underline" prefetch={false} href="/pricing#plans">Adjust the plan</Link>
      </details>}
      <AppShelf intent={intent} showOverviews={viewer.isStaff || viewer.openable.has('apps')} key={scope} entries={view.entries} scope={scope} spaces={choices}
        current={selectedSpace?.slug ?? ''} home={view.home}
        stats={live?.tiles} pulse={live?.pulse} />
    </FocusTemplate>
  )
}
