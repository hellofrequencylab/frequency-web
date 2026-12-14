import Link from 'next/link'
import { buttonClasses } from '@/components/ui/button'
import { ProgressRing } from '@/components/journey/nav/progress-ring'
import type { PersonProgress } from '@/lib/team/onboarding/progress-core'

// THE TEAMMATE'S ONBOARDING CARD (LIVE-3788). One card that says where you are and holds one button into the
// next task. It is the head of /team/onboarding, and it is built to be placed as is at the top of Today or the
// home feed once the core is done. Server-rendered on purpose: it must never be reached from the app shell.
//
// Every stage says what is true. It never shows a button that leads nowhere.

const HOME = '/team/onboarding'

function words(p: PersonProgress): { title: string; line: string } {
  if (p.stage === 'done') return { title: 'Onboarding done', line: `You finished all ${p.tracks.length} of your tracks. Thank you for doing the work.` }
  if (p.stage === 'unloaded') return { title: 'Your onboarding is being set up', line: 'The tasks are not loaded yet. Nothing for you to do here today.' }
  if (p.stage === 'none') return { title: 'Your onboarding has not started', line: 'Your Janitor has not assigned your tracks yet. They will show here when they do.' }
  if (p.current) {
    const t = p.current.track
    return { title: `${t.code}. ${t.title}`, line: `Task ${Math.min(t.done + 1, t.total)} of ${t.total}` }
  }
  if (p.stage === 'layers') return { title: 'Core done', line: 'Your next layer is not open for you yet. Nothing for you to do here today.' }
  return { title: 'Your core tracks', line: 'Your next track is not open for you yet. Nothing for you to do here today.' }
}

export function OnboardingCard({ progress, showHomeLink = false }: { progress: PersonProgress; /** Link back to Your onboarding (for the card placed on another page). */ showHomeLink?: boolean }) {
  const { title, line } = words(progress)
  const task = progress.current?.task ?? null
  return (
    <section aria-label="Your onboarding" className="rounded-card border border-border bg-surface p-5">
      <div className="flex items-center gap-4">
        <ProgressRing value={progress.percent} size={64} stroke={6} label={`${progress.done} of ${progress.total} onboarding tasks done`}>
          <span className="text-meta font-semibold text-text">{progress.percent}%</span>
        </ProgressRing>
        <div className="min-w-0 flex-1">
          <p className="text-meta text-muted">{progress.stage === 'layers' ? 'Your onboarding, layers' : 'Your onboarding'}</p>
          <p className="font-semibold text-text">{title}</p>
          <p className="text-body-sm text-muted">{line}</p>
        </div>
      </div>
      {task ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-card bg-surface-elevated p-4">
          <div className="min-w-0">
            <p className="text-meta text-muted">Next task</p>
            <p className="font-semibold text-text">{task.title}</p>
          </div>
          <Link href={task.href} className={buttonClasses('primary', 'md')}>
            {progress.done === 0 ? 'Start' : 'Continue'}
          </Link>
        </div>
      ) : null}
      {showHomeLink ? (
        <p className="mt-3 text-body-sm">
          <Link href={HOME} className="text-primary-strong underline-offset-2 hover:underline">
            See all your tracks
          </Link>
        </p>
      ) : null}
    </section>
  )
}
