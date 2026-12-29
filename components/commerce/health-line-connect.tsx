'use client'

import { useActionState, useTransition, useState } from 'react'
import { Input } from '@/components/ui/field'
import { buttonClasses } from '@/components/ui/button'
import {
  connectHealthLineAccount,
  disconnectHealthLineAccount,
  type ConnectResult,
} from '@/lib/commerce/providers/connect-actions'
import type { HealthLineAccount, HealthLineProvider } from '@/lib/commerce/providers/accounts'

// CONNECT YOUR OWN HEALTH-LINE ACCOUNTS (LIVE-4983). One row per gateway on the Get paid page. A
// connected row shows only the last four characters of its key and a Disconnect button; an empty row
// shows the paste-in form. Keys go to the server once, are checked with the gateway at $0, and are
// stored sealed. The page never reads them back.

const ROWS: { provider: HealthLineProvider; name: string; what: string; fields: { name: string; label: string; hint: string }[] }[] = [
  {
    provider: 'nmi',
    name: 'Card payments for health products (NMI)',
    what: 'Your own high-risk card account, through the NMI gateway. Find the first two keys in NMI under Settings, Security Keys.',
    fields: [
      { name: 'securityKey', label: 'Private security key', hint: 'API permission. Never share it with anyone else.' },
      { name: 'tokenizationKey', label: 'Public tokenization key', hint: 'Collect.js. It draws the card fields at checkout.' },
      { name: 'signingKey', label: 'Webhook signing key', hint: 'In NMI under Settings, Webhooks: add your site address followed by /api/webhooks/nmi for Sale Success, then copy its signing key.' },
    ],
  },
  {
    provider: 'opennode',
    name: 'Bitcoin (OpenNode)',
    what: 'Your own OpenNode account. Buyers pay in Bitcoin and OpenNode can settle to your bank in dollars.',
    fields: [{ name: 'apiKey', label: 'API key', hint: 'Make a key with Invoices and Read access in OpenNode.' }],
  },
]

export function HealthLineConnect({ slug, accounts }: { slug: string; accounts: HealthLineAccount[] }) {
  return (
    <>
      {ROWS.map((row) => (
        <ProviderRow key={row.provider} slug={slug} row={row} account={accounts.find((a) => a.provider === row.provider) ?? null} />
      ))}
    </>
  )
}

function ProviderRow({
  slug,
  row,
  account,
}: {
  slug: string
  row: (typeof ROWS)[number]
  account: HealthLineAccount | null
}) {
  const [state, action, pending] = useActionState<ConnectResult | null, FormData>(
    connectHealthLineAccount.bind(null, slug, row.provider),
    null,
  )
  const [removing, startRemove] = useTransition()
  const [removeResult, setRemoveResult] = useState<ConnectResult | null>(null)
  const live = account?.status === 'live'
  const note = removeResult ?? state

  return (
    <li className="px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-body-sm font-semibold text-text">{row.name}</span>
        <span className={live ? 'text-body-sm text-primary-strong' : 'text-body-sm text-muted'}>
          {live ? `Connected, key ending ${account?.keyHint ?? ''}` : 'Not connected'}
        </span>
      </div>
      <p className="mt-1 text-body-sm text-muted">{row.what}</p>

      {live ? (
        <button
          type="button"
          disabled={removing}
          className={`mt-3 ${buttonClasses('secondary', 'sm')}`}
          onClick={() =>
            startRemove(async () => {
              setRemoveResult(await disconnectHealthLineAccount(slug, row.provider))
            })
          }
        >
          {removing ? 'Disconnecting…' : 'Disconnect'}
        </button>
      ) : (
        <form action={action} className="mt-3 space-y-3">
          {row.fields.map((f) => (
            <label key={f.name} className="block space-y-1">
              <span className="block text-meta font-semibold text-text">{f.label}</span>
              <Input name={f.name} type="password" required autoComplete="off" spellCheck={false} />
              <span className="block text-meta text-muted">{f.hint}</span>
            </label>
          ))}
          <button type="submit" disabled={pending} className={buttonClasses('primary', 'sm')}>
            {pending ? 'Checking the key…' : 'Check and connect'}
          </button>
        </form>
      )}

      {note && (
        <p role="status" className={note.ok ? 'mt-2 text-body-sm text-text' : 'mt-2 text-body-sm text-danger'}>
          {note.message}
        </p>
      )}
    </li>
  )
}
