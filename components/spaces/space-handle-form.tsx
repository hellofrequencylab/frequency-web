'use client'

import { useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { SectionHeader } from '@/components/ui/section-header'
import { isError } from '@/lib/action-result'
import { TextField, FormError } from '@/components/spaces/space-form'
import { checkNewHandle, cleanNewHandle } from '@/lib/spaces/handle-rules'
import { siteSubdomainHost } from '@/lib/sites/host'
import { changeSpaceHandle } from '@/lib/spaces/handle-actions'

// THE HANDLE CARD (LIVE-3145): change the Space's handle, the name in its addresses. The shape and reserved-word
// rules show as the owner types; whether the handle is free is the server's answer on Save. Old links keep
// working (lib/spaces/slug-history.ts), and the card says so before the owner saves. On success the page moves
// to the same screen under the new handle. Space admins only; a read-only viewer sees the handle and no field.

export function SpaceHandleForm({ spaceId, slug, readOnly = false }: { spaceId: string; slug: string; readOnly?: boolean }) {
  const router = useRouter()
  const pathname = usePathname()
  const [value, setValue] = useState(slug)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const typed = cleanNewHandle(value)
  const changed = typed !== slug && typed.length > 0
  const check = changed ? checkNewHandle(value, slug) : null
  const preview = check?.ok ? check.handle : slug
  const subdomain = siteSubdomainHost(preview)

  function save() {
    setError(null)
    start(async () => {
      const res = await changeSpaceHandle(spaceId, value)
      if (isError(res)) return setError(res.error)
      const next = res.data.slug
      const here = pathname ?? ''
      const head = `/spaces/${slug}`
      const target = here === head || here.startsWith(`${head}/`) ? `/spaces/${next}${here.slice(head.length)}` : here
      router.replace(`${target}${typeof window === 'undefined' ? '' : window.location.search}`)
      router.refresh()
    })
  }

  return (
    <div className="space-y-4 rounded-card border border-border bg-surface p-5 lift-1 sm:p-6">
      <section className="space-y-3">
        <SectionHeader title="Handle" />
        {readOnly ? (
          <p className="text-body-sm text-muted">
            Your handle is <span className="font-semibold">{slug}</span>. Only the owner or an admin can change it.
          </p>
        ) : (
          <>
            <TextField
              id="space-handle"
              label="Your Space handle"
              hint="Lowercase letters and numbers, with hyphens between them if you like."
              value={value}
              onChange={(v) => {
                setValue(v)
                setError(null)
              }}
              maxLength={41}
            />
            <ul className="space-y-1 text-meta text-subtle">
              <li>Space page: frequencylocal.com/spaces/{preview}</li>
              <li>Spotlight: frequencylocal.com/spaces/{preview}/spotlight</li>
              {subdomain && <li>Website: {subdomain}</li>}
            </ul>
            {check && !check.ok && <p className="text-meta text-subtle">{check.error}</p>}
            {check?.ok && (
              <p className="text-meta text-subtle">
                Links to {slug} keep working. They send people to {check.handle}.
              </p>
            )}
            <Button type="button" onClick={save} disabled={pending || !check?.ok}>
              {pending ? 'Saving' : 'Change handle'}
            </Button>
          </>
        )}
      </section>
      {error && <FormError message={error} />}
    </div>
  )
}
