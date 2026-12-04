import { readInstantCardSnapshot } from '@/lib/cards/instantcard'

// INSTANTCARD PANEL (LIVE-3084): what the printed-card vendor's account holds, read only, for platform
// staff on /admin/cyberunicorn. Server Component; the page wraps it in Suspense. Copy obeys
// CONTENT-VOICE: plain, no em dashes. Nothing here orders or spends.
export async function InstantCardPanel() {
  const s = await readInstantCardSnapshot()
  if (!s.ok) return <p className="text-meta text-ink-muted">{s.error}</p>

  return (
    <div className="space-y-5 text-body">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1">
        <dt className="text-ink-muted">Account</dt>
        <dd>{s.orgName ?? 'Unnamed'} (id {s.orgId})</dd>
        <dt className="text-ink-muted">Balance</dt>
        <dd className="tabular-nums">{s.balance ?? 'Not shown (pay as you go)'}</dd>
      </dl>

      <div>
        <h3 className="font-semibold">Card templates</h3>
        {s.templates.length === 0 ? (
          <p className="text-meta text-ink-muted">No templates yet.</p>
        ) : (
          <ul className="mt-1 space-y-2">
            {s.templates.map((t) => (
              <li key={t.id}>
                <span className="font-medium">{t.name}</span> <span className="text-meta text-ink-muted">#{t.id}{t.status ? ` · ${t.status}` : ''}</span>
                {t.fields.length > 0 && <p className="text-meta text-ink-muted">Fields: {t.fields.join(', ')}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h3 className="font-semibold">Shipping methods</h3>
        <p className="text-meta text-ink-muted">{s.shipping.length ? s.shipping.map((m) => `${m.name} (#${m.id})`).join(', ') : 'None listed.'}</p>
      </div>
    </div>
  )
}
