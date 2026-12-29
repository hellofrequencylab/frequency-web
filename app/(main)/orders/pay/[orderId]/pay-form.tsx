'use client'

import { useActionState } from 'react'
import { Input } from '@/components/ui/field'
import { buttonClasses } from '@/components/ui/button'
import { payHealthLineOrder, type PayState } from './actions'

// The pay step's form (LIVE-4985): the shipping address when the order ships, then one button per way
// to pay this shop offers. Bitcoin only today; card joins with LIVE-4984.

const ADDRESS: { name: string; label: string; required: boolean; autoComplete: string }[] = [
  { name: 'name', label: 'Full name', required: true, autoComplete: 'shipping name' },
  { name: 'line1', label: 'Address', required: true, autoComplete: 'shipping address-line1' },
  { name: 'line2', label: 'Apartment, suite (optional)', required: false, autoComplete: 'shipping address-line2' },
  { name: 'city', label: 'City', required: true, autoComplete: 'shipping address-level2' },
  { name: 'state', label: 'State or region', required: false, autoComplete: 'shipping address-level1' },
  { name: 'postal_code', label: 'ZIP or postal code', required: true, autoComplete: 'shipping postal-code' },
  { name: 'country', label: 'Country code (like US)', required: true, autoComplete: 'shipping country' },
]

export function HealthPayForm({ orderId, needsShipping, providers }: { orderId: string; needsShipping: boolean; providers: string[] }) {
  const [state, action, pending] = useActionState<PayState | null, FormData>(payHealthLineOrder.bind(null, orderId), null)
  return (
    <form action={action} className="space-y-4">
      {needsShipping && (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-body-sm font-semibold text-text">Where should it ship?</legend>
          {ADDRESS.map((f) => (
            <label key={f.name} className="block space-y-1">
              <span className="block text-meta text-muted">{f.label}</span>
              <Input name={f.name} required={f.required} autoComplete={f.autoComplete} defaultValue={f.name === 'country' ? 'US' : undefined} />
            </label>
          ))}
        </fieldset>
      )}
      {providers.includes('opennode') && (
        <button type="submit" name="provider" value="opennode" disabled={pending} className={buttonClasses('primary', 'md')}>
          {pending ? 'Opening the Bitcoin checkout…' : 'Pay with Bitcoin'}
        </button>
      )}
      {state?.error && (
        <p role="alert" className="text-body-sm text-danger">
          {state.error}
        </p>
      )}
    </form>
  )
}
