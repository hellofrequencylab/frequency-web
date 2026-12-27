'use server'

// PRINTED MEMBER CARDS, the staff queue (LIVE-4886). Staff only (consoleStaffGate), from the CyberUnicorn
// console. Three steps, each a click, so a person sees the card before money moves:
//   1. requestPrintedCard: record a member's own card (member_card_prints, status requested) at the
//      price the LIVE-3110 rules give. Nothing goes to InstantCard.
//   2. preparePrintedCard: mint the card's /c/<token> link (a member_cards row with the next number),
//      draw the big number (and Business logo), create and finalize the InstantCard card and its print
//      job, and return InstantCard's own preview. Costs nothing.
//   3. submitPrintedCard: submit the print job, the only step that spends the InstantCard balance.
//      Refused while INSTANTCARD_ORDERING is off (docs/RUNBOOKS.md "InstantCard ordering").
// No member is charged here: a card that costs the member money (a replacement past the free one) waits
// for the member checkout slice, so step 1 records only an included card.

import { revalidatePath } from 'next/cache'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { createAdminClient } from '@/lib/supabase/admin'
import { consoleStaffGate, mintPrintedCardLink, retirePrintedCardLink } from '@/lib/devices/store'
import { normalizeHandle } from '@/lib/devices/credentials'
import { planRank } from '@/lib/pricing/plans'
import { SITE_URL } from '@/lib/site'
import { createFinalCard, createPrintJob, readCardPreview, submitPrintJob } from '@/lib/cards/instantcard-order'
import { includedOwnCardRecord, noCardReason, ownCardOffer } from './print-eligibility'
import { readPrintFacts } from './print-store'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = (): any => createAdminClient()

const PAGE = '/admin/cyberunicorn'
const FORBIDDEN = 'Only Frequency staff can order printed cards.'

export interface PrintQueueRow {
  id: string
  handle: string | null
  name: string
  design: string
  reason: string
  status: string
  vendorCardId: string | null
  vendorJobId: string | null
  createdAt: string
}

type ShipTo = { fullName: string; phone?: string; line1: string; line2?: string; city: string; state: string; zip: string; country: string }

function readShipTo(raw: Record<string, unknown>): ShipTo | null {
  const s = (k: string) => (typeof raw[k] === 'string' ? (raw[k] as string).trim() : '')
  const t: ShipTo = { fullName: s('fullName'), phone: s('phone') || undefined, line1: s('line1'), line2: s('line2') || undefined, city: s('city'), state: s('state'), zip: s('zip'), country: s('country') || 'US' }
  return t.fullName && t.line1 && t.city && t.state && t.zip ? t : null
}

/** The printed card queue, newest first. Staff only. */
export async function listPrintQueue(): Promise<ActionResult<PrintQueueRow[]>> {
  if (!(await consoleStaffGate())) return fail(FORBIDDEN)
  const { data, error } = await db()
    .from('member_card_prints')
    .select('id, design, reason, status, vendor_card_id, vendor_print_job_id, created_at, profiles:profile_id(handle, display_name)')
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) return fail('Could not read the print queue.')
  return ok(
    (data ?? []).map((r: Record<string, unknown>) => {
      const p = (r.profiles ?? {}) as { handle?: string | null; display_name?: string | null }
      return {
        id: String(r.id),
        handle: p.handle ?? null,
        name: p.display_name?.trim() || p.handle || 'Member',
        design: String(r.design),
        reason: String(r.reason),
        status: String(r.status),
        vendorCardId: (r.vendor_card_id as string | null) ?? null,
        vendorJobId: (r.vendor_print_job_id as string | null) ?? null,
        createdAt: String(r.created_at),
      }
    }),
  )
}

/** Step 1: record a member's own printed card. Refuses anyone the rules give no card, and any card that costs money. */
export async function requestPrintedCard(handle: unknown, shipTo: Record<string, unknown>): Promise<ActionResult<{ id: string; design: string }>> {
  const gate = await consoleStaffGate()
  if (!gate) return fail(FORBIDDEN)
  const h = normalizeHandle(typeof handle === 'string' ? handle : '')
  const { data: profile } = h ? await db().from('profiles').select('id').eq('handle', h).maybeSingle() : { data: null }
  if (!profile) return fail('No member with that handle.')
  const address = readShipTo(shipTo ?? {})
  if (!address) return fail('Add the full name, street, city, state and ZIP.')
  const offer = ownCardOffer(await readPrintFacts(profile.id))
  const record = includedOwnCardRecord(offer)
  if (!record) return fail(noCardReason(offer) ?? 'No printed card for them.')
  const { data, error } = await db()
    .from('member_card_prints')
    .insert({ profile_id: profile.id, ordered_by: gate.callerId, ship_to: address, ...record })
    .select('id')
    .maybeSingle()
  if (error || !data) return fail(error?.code === '23505' ? 'They already have a first card on the way.' : 'Could not record the card.')
  revalidatePath(PAGE)
  return ok({ id: String(data.id), design: record.design })
}

/** Step 2: make the InstantCard card and print job and return InstantCard's preview. Costs nothing. */
export async function preparePrintedCard(
  printId: string,
  shippingProviderId: string,
  text: { backHeadline?: string; backSmallLine?: string },
): Promise<ActionResult<{ front: string | null; back: string | null; pending: boolean }>> {
  if (!(await consoleStaffGate())) return fail(FORBIDDEN)
  if (!/^\d+$/.test(String(shippingProviderId ?? ''))) return fail('Pick a shipping method.')
  const { data: row } = await db().from('member_card_prints').select('id, profile_id, design, status, ship_to, member_card_id, vendor_card_id, vendor_print_job_id').eq('id', printId).maybeSingle()
  if (!row || row.status !== 'requested') return fail('That card is not waiting to be prepared.')
  if (row.vendor_print_job_id) return fail('That card is already prepared. Submit it or cancel it.')
  const { data: profile } = await db().from('profiles').select('id, display_name, handle').eq('id', row.profile_id).maybeSingle()
  if (!profile) return fail('The member is gone.')
  const name = (profile.display_name as string | null)?.trim() || String(profile.handle)
  const design = row.design as 'crew' | 'business' | 'founder'

  let space: { id: string; name: string; brand_name: string | null; brand_logo_url: string | null } | null = null
  if (design === 'business') {
    const { data: spaces } = await db().from('spaces').select('id, name, brand_name, brand_logo_url, plan').eq('owner_profile_id', profile.id)
    space = ((spaces ?? []) as { id: string; name: string; brand_name: string | null; brand_logo_url: string | null; plan: string | null }[])
      .filter((s) => planRank(s.plan) >= planRank('business'))
      .sort((a, b) => planRank(b.plan) - planRank(a.plan))[0] ?? null
    if (!space) return fail('They no longer own a Business or Collective Space.')
  }

  // The picture drawing (next/og) loads only on this click, never with the console page itself.
  const { bigNumberPng, businessLogoPng, cardNumberText } = await import('./print-images')
  const card = await mintPrintedCardLink(profile.id, space?.id ?? null)
  if (!card) return fail('Could not make the card link. They may already hold the most live cards.')
  const spaceName = space ? (space.brand_name?.trim() || space.name) : null
  const values: Record<string, string> = {
    Name: name,
    'Owner name': name,
    'Business name': spaceName ?? '',
    'Number line': `No. ${cardNumberText(card.cardNumber)}`,
    'Card link': `${SITE_URL}/c/${card.token}`,
    'Back headline': text.backHeadline?.trim() || (spaceName ? `Tap or scan to visit ${spaceName}.` : `Tap or scan to connect with ${name.split(' ')[0]}.`),
    'Back small line': text.backSmallLine?.trim() || 'Gather like it matters.',
    'Big number': await bigNumberPng(design, card.cardNumber),
  }
  if (design === 'business') {
    const logo = await businessLogoPng(space?.brand_logo_url ?? null)
    if (!logo) return fail('The Space logo could not be read as a picture. Add a PNG or JPEG logo first.')
    values['Business logo'] = logo
  }

  const made = await createFinalCard(design, values)
  if (!made.ok) return fail(made.error)
  const job = await createPrintJob([made.cardId], String(shippingProviderId), row.ship_to as ShipTo)
  await db()
    .from('member_card_prints')
    .update({ member_card_id: card.cardId, vendor_card_id: made.cardId, vendor_print_job_id: job.ok ? job.jobId : null, updated_at: new Date().toISOString() })
    .eq('id', printId)
  if (!job.ok) return fail(job.error)
  revalidatePath(PAGE)
  const preview = await readCardPreview(made.cardId)
  return preview.ok ? ok({ front: preview.front, back: preview.back, pending: preview.pending }) : fail(preview.error)
}

/** InstantCard's preview of a prepared card. Staff only. */
export async function previewPrintedCard(printId: string): Promise<ActionResult<{ front: string | null; back: string | null; pending: boolean }>> {
  if (!(await consoleStaffGate())) return fail(FORBIDDEN)
  const { data: row } = await db().from('member_card_prints').select('vendor_card_id').eq('id', printId).maybeSingle()
  if (!row?.vendor_card_id) return fail('That card is not prepared yet.')
  const preview = await readCardPreview(String(row.vendor_card_id))
  return preview.ok ? ok({ front: preview.front, back: preview.back, pending: preview.pending }) : fail(preview.error)
}

/** Step 3: submit the print job. The one step that spends the InstantCard balance; off until the owner turns ordering on. */
export async function submitPrintedCard(printId: string): Promise<ActionResult<{ status: string }>> {
  if (!(await consoleStaffGate())) return fail(FORBIDDEN)
  const { data: row } = await db().from('member_card_prints').select('status, vendor_print_job_id').eq('id', printId).maybeSingle()
  if (!row || row.status !== 'requested' || !row.vendor_print_job_id) return fail('That card is not prepared, or was already sent.')
  const sent = await submitPrintJob(String(row.vendor_print_job_id))
  if (!sent.ok) return fail(sent.error)
  await db()
    .from('member_card_prints')
    .update({ status: 'submitted', meta: { vendor_status: sent.status, submitted_at: new Date().toISOString() }, updated_at: new Date().toISOString() })
    .eq('id', printId)
  revalidatePath(PAGE)
  return ok({ status: sent.status })
}

/** Cancel a card that was not sent. Its minted link stays dead (never printed, never handed out). */
export async function cancelPrintedCard(printId: string): Promise<ActionResult<void>> {
  if (!(await consoleStaffGate())) return fail(FORBIDDEN)
  const { data: row } = await db().from('member_card_prints').select('status, member_card_id').eq('id', printId).maybeSingle()
  if (!row || row.status !== 'requested') return fail('Only a card that was not sent can be cancelled.')
  await db().from('member_card_prints').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', printId)
  if (row.member_card_id) await retirePrintedCardLink(String(row.member_card_id))
  revalidatePath(PAGE)
  return ok()
}
