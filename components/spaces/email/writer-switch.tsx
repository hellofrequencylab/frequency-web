'use client'

import { useSyncExternalStore, type ComponentProps } from 'react'
import { ComposerShell } from './composer-shell'
import { PhoneWriter } from './phone-writer'

// EMAIL-163: below 768px, with EMAIL_EDITOR_V2_ENABLED on, the Space email writer is the phone writer. Desktop,
// and every phone with the switch off, keeps the composer exactly as it was. The server render (and the first
// client paint) is the desktop composer; the phone writer takes over once the width is known.

const PHONE = '(max-width: 767px)'
function subscribe(cb: () => void) {
  const m = window.matchMedia(PHONE)
  m.addEventListener('change', cb)
  return () => m.removeEventListener('change', cb)
}
const isPhone = () => window.matchMedia(PHONE).matches
const onServer = () => false

export function WriterSwitch({
  phoneWriter,
  brandName,
  ...props
}: ComponentProps<typeof ComposerShell> & { phoneWriter: boolean; brandName: string }) {
  const phone = useSyncExternalStore(subscribe, isPhone, onServer)
  if (phoneWriter && phone) return <PhoneWriter {...props} brandName={brandName} />
  return <ComposerShell {...props} />
}
