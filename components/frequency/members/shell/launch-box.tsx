'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { FqIcon } from '@/components/frequency/icon'
import { Input } from '@/components/ui/field'
import { askHideSetupAction, confirmCancelAction, confirmHideSetupAction, requestCancelAction, setMinimizedAction } from '@/lib/launch/shell-actions'
import type { LaunchBoxView } from '@/lib/launch/box-state'
import { launchHomeHref } from '@/lib/launch/destination'

// THE LAUNCH BOX (VLS-08). The Vera guided launch's one standing presence: a pill left of the avatar in the
// members header that opens a sheet with the nine steps and where the person stopped. It is the Bell's shape
// (a pill and a sheet that the header opens and closes), so the header keeps one open surface at a time.
//
// There is no dismiss control. The person can MINIMIZE it (the pill shrinks to its ring) and can STOP the
// launch, which takes two steps: the button, then the typed word STOP. Both are saved to the launch row, so
// they survive navigation and reload. Server Component data, small client island: the view arrives as props.

const RESUME_HREF = launchHomeHref({ signedIn: true })

export function LaunchPill({
  view,
  open,
  onToggle,
  controls = 'fqm-launch',
}: {
  view: LaunchBoxView
  open: boolean
  onToggle: () => void
  /** The id of the sheet this pill opens: the members header's, or the console top bar's (LIVE-2320). */
  controls?: string
}) {
  // After Publish the same pill reads "Finish setup" and counts the Get Started list (lib/launch/setup-box.ts).
  const setup = view.setup
  if (setup) {
    return (
      <button
        type="button"
        className={view.minimized ? 'ap-launch min' : 'ap-launch'}
        aria-expanded={open}
        aria-controls={controls}
        aria-haspopup="dialog"
        aria-label={`Finish setup, ${setup.done} of ${setup.total} done`}
        title="Finish setup"
        onClick={onToggle}
      >
        <span className="ap-launch-ring" data-n={`${setup.done}/${setup.total}`} style={{ '--p': `${setup.pct}%` } as React.CSSProperties} aria-hidden />
        <span className="ap-launch-l">Finish setup</span>
      </button>
    )
  }
  return (
    <button
      type="button"
      className={view.minimized ? 'ap-launch min' : 'ap-launch'}
      aria-expanded={open}
      aria-controls={controls}
      aria-haspopup="dialog"
      aria-label={`Your launch, ${view.done} of ${view.total} made`}
      title="Your launch"
      onClick={onToggle}
    >
      <span className="ap-launch-ring" data-n={`${view.done}/${view.total}`} style={{ '--p': `${view.pct}%` } as React.CSSProperties} aria-hidden />
      <span className="ap-launch-l">Your launch</span>
    </button>
  )
}

// Hiding takes two steps (LIVE-1915): the first asks, the second confirms. Nothing they built goes away; Settings brings it back.
function HideSetup({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [step, setStep] = useState<0 | 1 | 2>(0)
  const [error, setError] = useState<string | null>(null)
  const askFirst = () =>
    start(async () => {
      const res = await askHideSetupAction()
      if ('error' in res) return setError(res.error)
      setError(null)
      setStep(2)
    })
  const confirm = () =>
    start(async () => {
      const res = await confirmHideSetupAction()
      if ('error' in res) return setError(res.error)
      onClose()
      router.refresh()
    })
  if (step === 0) {
    return (
      <div className="ap-launch-foot">
        <button type="button" className="ap-launch-quiet" onClick={() => setStep(1)}>
          Hide setup
        </button>
      </div>
    )
  }
  return (
    <div className="ap-launch-stop" role="group" aria-label="Hide Finish setup">
      {step === 1 ? (
        <>
          <p>Hide Finish setup? The button and this list go away. Nothing you built does.</p>
          <p className="t2">Step 1 of 2</p>
          <button type="button" className="btn pa sm" onClick={() => setStep(0)} disabled={pending}>
            Keep it
          </button>
          <button type="button" className="ap-launch-quiet" onClick={askFirst} disabled={pending}>
            Continue to hide
          </button>
        </>
      ) : (
        <>
          <p>Last check. You can bring Finish setup back any time in Settings.</p>
          <p className="t2">Step 2 of 2</p>
          <button type="button" className="btn pa sm" onClick={() => setStep(0)} disabled={pending}>
            Keep it
          </button>
          <button type="button" className="ap-launch-quiet" onClick={confirm} disabled={pending}>
            Hide setup
          </button>
        </>
      )}
      {error && <p className="ap-launch-err" role="alert">{error}</p>}
    </div>
  )
}

function SetupSheet({ view, onClose }: { view: LaunchBoxView; onClose: () => void }) {
  const setup = view.setup!
  const next = setup.todo[0]
  return (
    <>
      <div className="ap-sheet-t">Finish setup</div>
      <p className="ap-launch-sub">{`${setup.done} of ${setup.total} done · ${setup.left} left`}</p>
      <div className="ap-launch-stages">
        <section aria-label="Sections">
          <ul>
            {setup.sections.map((sec) => (
              <li key={sec.id} className={`ap-launch-row ${sec.done === sec.total ? 'done' : 'todo'}`}>
                <span className="ap-launch-mark" aria-hidden>{sec.done === sec.total ? <FqIcon name="check" /> : null}</span>
                <span>{sec.title}</span>
                <small>{`${sec.done}/${sec.total}`}</small>
              </li>
            ))}
          </ul>
        </section>
        <section aria-label="Still to do">
          <h3>Still to do</h3>
          <ul>
            {setup.todo.map((t) => (
              <li key={t.id} className="ap-launch-row todo">
                <span className="ap-launch-mark" aria-hidden />
                <Link href={t.href} onClick={onClose}>{t.label}</Link>
                {t.skipped && <small>Skipped</small>}
              </li>
            ))}
          </ul>
        </section>
      </div>
      {next && (
        <Link href={next.href} className="btn pa ap-launch-go" onClick={onClose}>
          Pick up here
        </Link>
      )}
      <HideSetup onClose={onClose} />
    </>
  )
}

export function LaunchSheet({ view, onClose }: { view: LaunchBoxView; onClose: () => void }) {
  if (view.setup) return <SetupSheet view={view} onClose={onClose} />
  return <LaunchStepsSheet view={view} onClose={onClose} />
}

function LaunchStepsSheet({ view, onClose }: { view: LaunchBoxView; onClose: () => void }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [asked, setAsked] = useState(view.stopAsked)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)

  const minimize = () =>
    start(async () => {
      const res = await setMinimizedAction(!view.minimized)
      if ('error' in res) return setError(res.error)
      setError(null)
      router.refresh()
      if (!view.minimized) onClose()
    })
  const askStop = () =>
    start(async () => {
      const res = await requestCancelAction()
      if ('error' in res) return setError(res.error)
      setError(null)
      setAsked(true)
    })
  const confirmStop = () =>
    start(async () => {
      const res = await confirmCancelAction(typed)
      if ('error' in res) return setError(res.error)
      onClose()
      router.refresh()
    })

  return (
    <>
      <div className="ap-sheet-t">Your launch</div>
      <p className="ap-launch-sub">{view.current ? `Next up: ${view.current.label}` : 'Every step is settled.'}</p>
      <div className="ap-launch-stages">
        {view.stages.map((st) => (
          <section key={st.id} aria-label={st.label}>
            <h3>{st.label}</h3>
            <ul>
              {st.rows.map((r) => (
                <li key={r.id} className={`ap-launch-row ${r.state}`}>
                  <span className="ap-launch-mark" aria-hidden>{r.state === 'done' ? <FqIcon name="check" /> : null}</span>
                  <span>{r.label}</span>
                  {r.state === 'skipped' && <small>Skipped</small>}
                  {r.state === 'now' && <small>Now</small>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {view.current && (
        <Link href={view.resumeHref ?? RESUME_HREF} className="btn pa ap-launch-go" onClick={onClose}>
          Keep going
        </Link>
      )}
      <div className="ap-launch-foot">
        <button type="button" className="ap-launch-quiet" onClick={minimize} disabled={pending}>
          {view.minimized ? 'Show my launch' : 'Minimize'}
        </button>
        {!asked && (
          <button type="button" className="ap-launch-quiet" onClick={askStop} disabled={pending}>
            Stop my launch
          </button>
        )}
      </div>
      {asked && (
        <form
          className="ap-launch-stop"
          onSubmit={(e) => {
            e.preventDefault()
            confirmStop()
          }}
        >
          <label htmlFor="fqm-launch-stop">Type STOP to end your launch. Anything you made stays.</label>
          <Input variant="seamless" id="fqm-launch-stop" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
          <button type="submit" className="ap-launch-quiet" disabled={pending || typed.trim().length === 0}>
            Stop
          </button>
        </form>
      )}
      {error && <p className="ap-launch-err" role="alert">{error}</p>}
    </>
  )
}
