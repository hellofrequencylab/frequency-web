'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Download, Copy, Check, Palette, Users, Zap, UserPlus, Wallet, Loader2 } from 'lucide-react'
import { StyleEditor } from '@/app/(main)/admin/qr/style-editor'
import { trackClient } from '@/components/analytics/track-provider'
import { downloadStyledQrPng } from '@/lib/qr/client-download'
import { updateMyCodeStyle } from './actions'
import type { QrStyle } from '@/lib/qr/style'
import type { MemberCodePurpose } from '@/lib/qr/member-codes'
import type { QrStudioConfig } from '@/lib/elements/qr-studio-config'
import { Button } from '@/components/ui/button'
import { CodeTools } from '@/modules/qr/client'

export interface MemberCodeCard {
  id: string
  purpose: MemberCodePurpose
  title: string
  slug: string
  url: string
  scans: number
  style: QrStyle
  svg: string
}

const META: Record<MemberCodePurpose, { blurb: string; Icon: typeof Users }> = {
  connect: {
    blurb: 'Share this code to invite people to Frequency. Signups through your link can credit you.',
    Icon: UserPlus,
  },
  referral: {
    blurb: 'Your outreach code. People who scan and join are credited to you. They get a few Zaps to start, and you earn Zaps once they join a Circle or pick up a Practice.',
    Icon: Users,
  },
  gift_zap: { blurb: 'Friends scan to send you a Zap toward The Quest.', Icon: Zap },
}

export function MemberCodes({
  cards,
  referralCount,
  walletEnabled = false,
  qrConfig,
}: {
  cards: MemberCodeCard[]
  referralCount: number
  /** Whether Google Wallet passes are configured (env-gated). */
  walletEnabled?: boolean
  /** The member's resolved qr-studio element config (resolveQrStudio at the /codes mount). */
  qrConfig?: QrStudioConfig
}) {
  return (
    <div className="grid grid-cols-1 gap-4">
      {cards.map((card) => (
        <CodeCard
          key={card.id}
          card={card}
          extra={`${referralCount} joined via your code`}
          walletEnabled={walletEnabled}
          qrConfig={qrConfig}
        />
      ))}
    </div>
  )
}

function CodeCard({
  card,
  extra,
  walletEnabled,
  qrConfig,
}: {
  card: MemberCodeCard
  extra: string | null
  walletEnabled: boolean
  qrConfig?: QrStudioConfig
}) {
  const [editing, setEditing] = useState(false)
  const [style, setStyle] = useState<QrStyle>(card.style)
  const [copied, setCopied] = useState(false)
  const [pending, start] = useTransition()
  const [saved, setSaved] = useState(false)
  const [pngBusy, setPngBusy] = useState(false)
  const router = useRouter()
  const { blurb, Icon } = META[card.purpose]
  const apiBase = `/api/qr?code=${encodeURIComponent(card.id)}`

  async function downloadPng() {
    if (pngBusy) return
    setPngBusy(true)
    try {
      await downloadStyledQrPng(apiBase, card.slug)
    } finally {
      setPngBusy(false)
    }
  }

  function copy() {
    navigator.clipboard?.writeText(card.url).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  function save() {
    start(async () => {
      const r = await updateMyCodeStyle(card.id, style)
      if (!('error' in r)) {
        trackClient('qr.code_designed', { kind: card.purpose })
        setSaved(true)
        setTimeout(() => setSaved(false), 1500)
        router.refresh()
        setEditing(false)
      }
    })
  }

  return (
    <div className="rounded-card border border-border bg-surface lift-1 p-4 flex flex-col">
      <div className="flex items-center gap-1.5 eyebrow text-subtle">
        <Icon className="w-3.5 h-3.5" /> {card.title}
      </div>

      <div
        // // KEEP bg-white: a QR reader needs a true-white quiet zone behind the modules, so this fill is a scanner requirement rather than a themed surface.
        className="mt-3 mx-auto w-44 h-44 rounded-card border border-border bg-white p-2 [&>svg]:w-full [&>svg]:h-full"
        dangerouslySetInnerHTML={{ __html: card.svg }}
      />

      <p className="mt-3 text-meta text-muted">{blurb}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted">
        <span>
          <span className="font-semibold text-text">{card.scans}</span> open{card.scans === 1 ? '' : 's'}
        </span>
        {extra && <span>· {extra}</span>}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          onClick={downloadPng}
          disabled={pngBusy}
          variant="secondary" size="xs"
        >
          {pngBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />} PNG
        </Button>
        <a
          href={`${apiBase}&format=svg&download=${encodeURIComponent(card.slug)}`}
          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-meta text-muted hover:text-text hover:bg-surface-elevated transition-colors"
        >
          <Download className="w-3 h-3" /> SVG
        </a>
        <Button
          onClick={copy}
          variant="secondary" size="xs"
        >
          {copied ? <Check className="w-3 h-3 text-success" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Link'}
        </Button>
        {walletEnabled && card.purpose === 'connect' && (
          <a
            href={`/api/wallet/google?code=${encodeURIComponent(card.id)}`}
            className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-meta text-muted hover:text-text hover:bg-surface-elevated transition-colors"
          >
            <Wallet className="w-3 h-3" /> Wallet
          </a>
        )}
        <Button
          onClick={() => setEditing((v) => !v)}
          variant="secondary" size="xs" className="ml-auto"
        >
          <Palette className="w-3 h-3" /> {editing ? 'Close' : 'Customize'}
        </Button>
      </div>

      <CodeTools codeId={card.id} />

      {editing && (
        <div className="mt-3">
          <StyleEditor value={style} onChange={setStyle} previewUrl={card.url} config={qrConfig} />
          <div className="mt-2 flex items-center gap-2">
            <Button
              size="sm"
              onClick={save}
              disabled={pending}
            >
              {pending ? 'Saving…' : 'Save design'}
            </Button>
            {saved && <span className="text-meta text-success">Saved.</span>}
          </div>
        </div>
      )}
    </div>
  )
}
