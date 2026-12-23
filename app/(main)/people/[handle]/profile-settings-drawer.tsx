'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import {
  Settings, X, Check, Loader2, Sparkles, ExternalLink, UserCog,
} from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { Input, Textarea } from '@/components/ui/field'
import { moderateUpdateProfile } from './actions'
import {
  toggleSpotlightEnabled,
  resetSpotlightToDefault,
  forceUnpublishSpotlight,
} from '@/app/(main)/admin/members/spotlight-actions'
import { Button } from '@/components/ui/button'

// The one staff/operator control on a member's profile. Replaces the old "Edit (mod)"
// popup + "Manage account" link with a single Settings button that opens a side drawer:
// the member's editable profile fields, the Spotlight admin controls, and a deep link
// to full account management. Each server action re-checks its own capability.
export function ProfileSettingsDrawer({
  profileId,
  handle,
  initialName,
  initialBio,
  spotlightEnabled,
  spotlightPublished,
  canModerate,
  isJanitor,
  triggerClassName,
}: {
  profileId: string
  handle: string
  initialName: string
  initialBio: string
  spotlightEnabled: boolean
  spotlightPublished: boolean
  canModerate: boolean
  isJanitor: boolean
  /** Class for the trigger. Defaults to the page-canvas chrome control; a caller that places
   *  this ON A COVER PHOTO must pass HERO_ACTION_CLASS_ADAPTIVE, because `text-muted` over an
   *  arbitrary photo is a token that was never meant to leave the page surface. */
  triggerClassName?: string
}) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(initialName)
  const [bio, setBio] = useState(initialBio)
  const [spotOn, setSpotOn] = useState(spotlightEnabled)
  const [status, setStatus] = useState<{ msg: string; ok: boolean } | null>(null)
  const [pending, start] = useTransition()

  // A refusal stays up until the next try; only good news clears itself.
  function flash(msg: string, ok: boolean) {
    setStatus({ msg, ok })
    if (ok) setTimeout(() => setStatus((s) => (s?.msg === msg ? null : s)), 2500)
  }
  function run(fn: () => Promise<unknown>, ok: string) {
    start(async () => {
      try { await fn(); flash(ok, true) }
      catch (err) { flash(err instanceof Error ? err.message : 'Could not save', false) }
    })
  }

  function saveProfile() {
    start(async () => {
      const res = await moderateUpdateProfile(profileId, { displayName: name, bio })
      flash(res.ok ? 'Profile saved' : res.error ?? 'Could not save', res.ok)
    })
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={triggerClassName ?? 'inline-flex items-center gap-1.5 rounded-control border border-border px-3 py-1.5 text-body-sm font-medium text-muted transition-colors hover:bg-surface-elevated hover:text-text'}
      >
        <Settings className="h-3.5 w-3.5" /> Settings
      </button>

      <Dialog open={open} onClose={() => setOpen(false)} ariaLabel="Member settings" align="drawer" className="max-w-sm">
        <div className="flex h-full flex-col overflow-y-auto border-l border-border bg-surface lift-3">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-surface px-4 py-3">
              <p className="text-body-sm font-bold text-text">Member settings</p>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setOpen(false)}
                className="rounded-md p-1 text-muted hover:text-text"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>

            <div className="flex-1 space-y-6 p-4">
              {status && (
                <p
                  role={status.ok ? 'status' : 'alert'}
                  className={`rounded-control px-3 py-2 text-meta font-medium ${status.ok ? 'bg-success-bg/40 text-success' : 'bg-danger-bg/40 text-danger'}`}
                >
                  {status.msg}
                </p>
              )}

              {/* Profile (name + bio) — the old "Edit (mod)" */}
              {canModerate && (
                <section className="space-y-2">
                  <p className="eyebrow text-subtle">Profile</p>
                  <Input
                    aria-label="Display name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Display name"
                  />
                  <Textarea
                    aria-label="Bio"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Bio"
                    rows={3}
                    className="resize-y"
                  />
                  <Button
                    size="sm"
                    type="button"
                    onClick={saveProfile}
                    disabled={pending}
                  >
                    {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                    Save profile
                  </Button>
                </section>
              )}

              {/* Spotlight admin controls (janitor) */}
              {isJanitor && (
                <section className="space-y-2 border-t border-border pt-4">
                  <p className="flex items-center gap-1.5 eyebrow text-subtle">
                    <Sparkles className="h-3.5 w-3.5" /> Spotlight page
                  </p>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => run(async () => { await toggleSpotlightEnabled(profileId, !spotOn); setSpotOn(!spotOn) }, spotOn ? 'Spotlight turned off' : 'Spotlight turned on')}
                    className={`w-full rounded-control border px-3 py-2 text-left text-body-sm font-medium transition-colors disabled:opacity-50 ${spotOn ? 'border-success/40 text-success hover:bg-success-bg/30' : 'border-border text-text hover:bg-surface-elevated'}`}
                  >
                    {spotOn ? 'Spotlight is on. Turn it off' : 'Turn on Spotlight'}
                  </button>
                  {spotOn && (
                    <>
                      {spotlightPublished && (
                        <Link href={`/spotlight/${handle}`} target="_blank" className="block text-meta font-medium text-primary-strong hover:underline">
                          View published page →
                        </Link>
                      )}
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => run(() => forceUnpublishSpotlight(profileId), 'Spotlight unpublished')}
                        className="w-full rounded-control border border-border px-3 py-2 text-left text-body-sm font-medium text-text transition-colors hover:bg-surface-elevated disabled:opacity-50"
                      >
                        Unpublish page
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => run(() => resetSpotlightToDefault(profileId), 'Spotlight reset to default')}
                        className="w-full rounded-control border border-warning/40 px-3 py-2 text-left text-body-sm font-medium text-warning transition-colors hover:bg-warning-bg/30 disabled:opacity-50"
                      >
                        Reset to default
                      </button>
                    </>
                  )}
                </section>
              )}

              {/* Full account management deep-link — the old "Manage account" */}
              <section className="space-y-2 border-t border-border pt-4">
                <Link
                  href={`/admin/members?q=${encodeURIComponent(handle)}&member=${profileId}`}
                  className="inline-flex items-center gap-1.5 text-body-sm font-medium text-primary-strong hover:underline"
                >
                  <UserCog className="h-4 w-4" /> Full account management
                  <ExternalLink className="h-3 w-3" />
                </Link>
                <p className="text-meta text-muted">Role, activate/deactivate, delete, Gems &amp; Zaps.</p>
              </section>
            </div>
        </div>
      </Dialog>
    </>
  )
}
