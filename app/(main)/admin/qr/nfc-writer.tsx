'use client'

import { CheckinNfcWriter } from '@/components/spaces/checkin-nfc-writer'
import { withMedium } from '@/lib/qr/links'

// The admin studio supplies a bare code. Apply attribution once, before
// confirmation, so the write and readback use the same signed address.
export function NfcWriter({
  url,
  tagMedium = 'nfc',
  className,
}: {
  url: string
  tagMedium?: 'nfc' | 'qr'
  className?: string
}) {
  return <CheckinNfcWriter kind="code" link={withMedium(url, tagMedium)} className={className} />
}
