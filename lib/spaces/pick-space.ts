// PICK THE SPACE A PURCHASE IS FOR (SCAN-1638, pricing paths audit 2026-12-16). A /pricing button that sells a plan or
// an add-on to an owner sends them to the page inside their Space where it is bought. Someone who runs several Spaces
// used to land on the bare "Spaces you run" list: no word about what they had just clicked, and every card opening a
// Space console, so the Founding Year or the add-on was lost one click later. Now the list carries the page they were
// headed to (`?then=`), says what they are picking a Space for, and each card goes straight to that page.
// PURE: no React, no IO.

/** The pages a purchase may continue to, relative to /spaces/<slug>. Anything else is ignored. */
const ALLOWED = /^\/(settings\/billing(\/verify)?|settings\/chapters|settings\/websites|manage\/layout)(\?[a-z0-9=&_-]*)?$/i

/** The "Spaces you run" link that asks which Space, then continues to `then` inside it. */
export function pickSpaceHref(then: string): string {
  return `/spaces/operating?then=${encodeURIComponent(then)}`
}

export interface PickSpace {
  /** The page to open inside the chosen Space, relative to /spaces/<slug>. */
  then: string
  /** What the person is picking a Space for, finishing "Pick the Space for …". */
  label: string
}

/** Read the `then` query value. Null for a missing or unknown page, so the list stays the plain hub. */
export function readPickSpace(raw: unknown): PickSpace | null {
  if (typeof raw !== 'string' || !ALLOWED.test(raw)) return null
  return { then: raw, label: pickLabel(raw) }
}

/** Add-ons bought on the plan page say which one, since the page itself does not (lib/pricing/addon-links.ts). */
const ADD_ON_LABEL: Record<string, string> = {
  collective_space: 'another partner Space',
  network_package: 'the yearly Network package',
}

function pickLabel(then: string): string {
  const [path, query = ''] = then.split('?')
  const params = new URLSearchParams(query)
  if (path === '/settings/billing/verify') return 'Non Profit verification'
  if (path === '/settings/billing') {
    const addOn = ADD_ON_LABEL[params.get('addon') ?? '']
    if (addOn) return addOn
    const plan = params.get('plan')
    const name = plan === 'business' ? 'Business' : plan === 'collective' ? 'Collective' : plan === 'nonprofit' ? 'Non Profit' : plan === 'network' ? 'Network' : null
    if (!name) return 'this plan'
    if (plan === 'network') return 'your Network'
    return params.get('period') === 'year' && plan !== 'nonprofit' ? `your ${name} Founding Year` : name
  }
  if (path === '/manage/layout') return 'your custom domain'
  if (path === '/settings/chapters') return 'a new location'
  if (path === '/settings/websites') return 'another website'
  return 'this'
}
