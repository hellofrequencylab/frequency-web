'use client'

import { useSyncExternalStore, type ComponentProps } from 'react'
import { ComposerShell } from './composer-shell'
import { PhoneWriter } from './phone-writer'
import { DesktopWriter } from './desktop-writer'

// EMAIL-163 / EMAIL-164: with EMAIL_EDITOR_V2_ENABLED on, the Space email writer is the new writer: the phone
// writer below 768px, the desktop writer from 768px up (both on use-email-writer.ts). With the switch off,
// every screen keeps the composer exactly as it was. The server render (and the first client paint) is the
// desktop shape; the phone writer takes over once the width is known.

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
  lookSwitch = false,
  ...props
}: ComponentProps<typeof ComposerShell> & { phoneWriter: boolean; brandName: string; lookSwitch?: boolean }) {
  const phone = useSyncExternalStore(subscribe, isPhone, onServer)
  if (!phoneWriter) return <ComposerShell {...props} />
  if (phone) return <PhoneWriter {...props} brandName={brandName} lookSwitch={lookSwitch} />
  return <DesktopWriter {...props} brandName={brandName} lookSwitch={lookSwitch} />
}
