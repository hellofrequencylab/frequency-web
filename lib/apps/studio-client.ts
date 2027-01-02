import type { StaticDesign } from '@/lib/qr/static-design'
import type { Mindmap } from '@/lib/mindmap-studio/model'

type Kind = 'qr' | 'map'
const origins = {qr: 'https://qr.frequencylocal.com', map: 'https://mindmap.frequencylocal.com'}
const main = 'https://frequencylocal.com'
const destinations = {qr:'/tools/library?resume=qr', map:'/tools/mindmap?resume=map'}
const lifetime = 15 * 60 * 1000

// Only the opener holds the draft during sign-in. No ticket, content or credential enters a URL.
export function beginStudioTransfer(kind: Kind, data: StaticDesign | Mindmap, owner?: string) {
  const here = location.origin
  const target = here === origins[kind] ? main : here
  const opened = window.open(target + destinations[kind], '_blank')
  if (!opened) throw Error('Allow the studio to open a new tab.')
  const popup = opened
  const expires = Date.now() + lifetime
  function cleanup() {
    window.removeEventListener('message', receive)
    window.clearInterval(timer)
  }
  function receive(event: MessageEvent) {
    if (event.origin !== target || event.source !== popup || event.data?.request !== kind) return
    if (Date.now() < expires && (!owner || owner === event.data.profile)) {
      popup.postMessage({ studio: kind, data }, target)
    }
    cleanup()
  }
  const timer = window.setInterval(() => { if (Date.now() >= expires || popup.closed) cleanup() }, 2000)
  window.addEventListener('message', receive)
}

// Only ask for a draft from the exact app and window that initiated this handoff.
export function receiveStudioTransfer(kind: Kind, profile?: string): Promise<unknown> {
  if (new URLSearchParams(location.search).get('resume') !== kind) return Promise.resolve(null)
  const parent = window.opener as Window | null
  if (!parent || parent.closed) return Promise.reject(Error('Original tab unavailable'))
  const allowed = new Set([location.origin])
  if (location.origin === main) allowed.add(origins[kind])
  return new Promise((resolve, reject) => {
    function stop() {
      window.removeEventListener('message', receive)
      window.clearTimeout(timer)
    }
    function receive(event: MessageEvent) {
      if (event.source !== parent || !allowed.has(event.origin) || event.data?.studio !== kind) return
      stop()
      window.opener = null
      resolve(event.data.data)
    }
    const timer = window.setTimeout(() => { stop(); reject(Error('Return to the original studio tab.')) }, 8000)
    window.addEventListener('message', receive)
    // A request reveals no account details to a different origin.
    for (const origin of allowed) parent.postMessage({ request: kind, profile: origin === location.origin ? profile : undefined }, origin)
  })
}
