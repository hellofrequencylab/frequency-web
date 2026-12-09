'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/field'
import { ordersHref, type OrdersQuery } from '@/lib/commerce/orders-view'

/** Search the Orders tab by item or buyer, as you type (LIVE-3306). Replaces the URL so Back stays clean. */
export function OrdersSearch({ base, query }: { base: string; query: OrdersQuery }) {
  const router = useRouter()
  const [q, setQ] = useState(query.q)
  const first = useRef(true)

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const t = setTimeout(() => router.replace(ordersHref(base, query, { q: q.trim() }), { scroll: false }), 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  return (
    <label className="relative block min-w-0 flex-1">
      <span className="sr-only">Search orders</span>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
      <Input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search by item or buyer"
        className="pl-9"
        aria-label="Search orders"
      />
    </label>
  )
}
