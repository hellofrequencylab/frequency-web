'use client'

import { useEffect, useState } from 'react'
import { DeviceNudge } from '@/components/push/device-nudge'

// ADD TO HOME SCREEN AFTER THE FIRST YES (EMAIL-143, design screen S4). The moment an owner sends a waiting email
// is when a phone notice helps most, so the one-time device card (install, or notifications) appears here then.
// It listens for the yes rather than living inside the row, because the row leaves the page once it is sent.
// DeviceNudge keeps its own once-per-device rules.

export const APPROVAL_YES_EVENT = 'frequency:approval-yes'

let saidYes = false

/** Tell the page the owner just said yes (the waiting list calls this after a Send). */
export function announceApprovalYes() {
  saidYes = true
  window.dispatchEvent(new Event(APPROVAL_YES_EVENT))
}

export function ApprovalNudge({ className = '' }: { className?: string }) {
  const [show, setShow] = useState(saidYes)
  useEffect(() => {
    const on = () => setShow(true)
    window.addEventListener(APPROVAL_YES_EVENT, on)
    return () => window.removeEventListener(APPROVAL_YES_EVENT, on)
  }, [])
  return show ? <DeviceNudge context="approval" className={className} /> : null
}
