// INSTANTCARD, the order side (LIVE-4886). Turns one recorded print (member_card_prints, LIVE-4885) into
// an InstantCard card and print job, through the read side's signed-in call (./instantcard.ts). API v2
// order flow (https://instantcard.net/api/): create a draft card from a template and its field values,
// finalize it, put finalized cards in a print job with a shipping method and address, then submit.
//
// MONEY. Only submitting a print job spends the account balance. Submit refuses unless the owner turned
// INSTANTCARD_ORDERING on (docs/RUNBOOKS.md "InstantCard ordering"), and even then it runs only from a
// staff click: nothing here is called on a schedule or on a member's own request. Submit does not check
// the balance on InstantCard's side, so it is checked here first. A timed-out submit is never retried
// blind: the job is read back before anything is sent again.

import { envFlag } from '@/lib/env/string'
import { asRecord, instantCardCall, instantCardOrgId, pick, readList } from './instantcard'

/** The approved templates in the Frequency InstantCard account (IC NTAG 216, approved 2026-12-03). */
export const INSTANTCARD_TEMPLATES = { crew: '42015', business: '42016', founder: '42017' } as const

/** Off until the owner says order: while off, no print job is ever submitted (no money moves). */
export function instantCardOrderingEnabled(): boolean {
  return envFlag('INSTANTCARD_ORDERING')
}

type TemplateField = { type: string; token: string; label: string }

/**
 * The `card[data]` string: a JSON array (as a string, never a form array) with one entry per template
 * field, its value looked up by the field's label. Text fields may be blank; a photo field with no
 * value refuses, because InstantCard would print an empty frame. Photos must be data: URIs (a link
 * prints as text).
 */
export function cardDataJson(fields: TemplateField[], values: Record<string, string>): { ok: true; json: string } | { ok: false; missing: string[] } {
  const byLabel = new Map(Object.entries(values).map(([k, v]) => [k.trim().toLowerCase(), v]))
  const missing: string[] = []
  const entries = fields.map((f) => {
    const value = byLabel.get(f.label.trim().toLowerCase()) ?? ''
    if (f.type === 'image' && !/^data:image\/(png|jpeg);base64,/.test(value)) missing.push(f.label)
    return { type: f.type, token: f.token, label: f.label, value }
  })
  return missing.length ? { ok: false, missing } : { ok: true, json: JSON.stringify(entries) }
}

type Address = {
  fullName: string
  phone?: string
  line1: string
  line2?: string
  city: string
  state: string
  zip: string
  country: string
}

/** The print job form, with a one-off address (never mixed with a saved address_id). */
export function printJobForm(cardIds: string[], shippingProviderId: string, a: Address): Record<string, string> {
  const form: Record<string, string> = {
    'print_job[card_ids]': JSON.stringify(cardIds.map((id) => Number(id))),
    'print_job[number_of_copies]': '1',
    'print_job[shipping_provider_id]': shippingProviderId,
    'print_job[address][contact][full_name]': a.fullName,
    'print_job[address][address1]': a.line1,
    'print_job[address][city]': a.city,
    'print_job[address][state]': a.state,
    'print_job[address][zip_code]': a.zip,
    'print_job[address][country]': a.country,
  }
  if (a.phone) form['print_job[address][contact][phone_number]'] = a.phone
  if (a.line2) form['print_job[address][address2]'] = a.line2
  return form
}

type Step<T> = { ok: true } & T | { ok: false; error: string }

function errorOf(e: unknown): string {
  return e instanceof Error ? e.message : 'InstantCard could not be reached.'
}

async function orgPath(): Promise<string> {
  const id = await instantCardOrgId()
  if (!id) throw new Error('No InstantCard organization. Set INSTANTCARD_ORG_ID.')
  return `/organizations/${encodeURIComponent(id)}`
}

function idOf(body: unknown): string | null {
  const r = asRecord(body)
  return pick(r, 'id') ?? pick(asRecord(r?.data), 'id') ?? pick(asRecord(r?.card), 'id') ?? pick(asRecord(r?.print_job), 'id')
}

/** Create and finalize one card. Costs nothing: a card is only paid for when a print job is submitted. */
export async function createFinalCard(design: keyof typeof INSTANTCARD_TEMPLATES, values: Record<string, string>): Promise<Step<{ cardId: string }>> {
  try {
    const o = await orgPath()
    const templateId = INSTANTCARD_TEMPLATES[design]
    const fields = readList(await instantCardCall('GET', `${o}/card_templates/${templateId}/fields`)).map((f) => ({
      type: pick(f, 'type') ?? 'text',
      token: pick(f, 'token') ?? '',
      label: pick(f, 'label') ?? '',
    }))
    if (!fields.length) return { ok: false, error: `Template ${templateId} has no fields.` }
    const data = cardDataJson(fields, values)
    if (!data.ok) return { ok: false, error: `Missing photo for ${data.missing.join(', ')}.` }
    const cardId = idOf(await instantCardCall('POST', `${o}/cards`, { 'card[card_template_id]': templateId, 'card[data]': data.json }))
    if (!cardId) return { ok: false, error: 'InstantCard made the card but returned no id.' }
    await instantCardCall('PATCH', `${o}/cards/${encodeURIComponent(cardId)}/finalize`)
    return { ok: true, cardId }
  } catch (e) {
    return { ok: false, error: errorOf(e) }
  }
}

/** Put finalized cards in a print job. Costs nothing until submitPrintJob. */
export async function createPrintJob(cardIds: string[], shippingProviderId: string, address: Address): Promise<Step<{ jobId: string }>> {
  try {
    const o = await orgPath()
    const jobId = idOf(await instantCardCall('POST', `${o}/print_jobs`, printJobForm(cardIds, shippingProviderId, address)))
    return jobId ? { ok: true, jobId } : { ok: false, error: 'InstantCard made the print job but returned no id.' }
  } catch (e) {
    return { ok: false, error: errorOf(e) }
  }
}

/** A job's status name, as InstantCard reports it (Created, Scheduled, Pending_Approval, ...). */
export async function readPrintJobStatus(jobId: string): Promise<Step<{ status: string }>> {
  try {
    const o = await orgPath()
    const r = asRecord(await instantCardCall('GET', `${o}/print_jobs/${encodeURIComponent(jobId)}`))
    const status = pick(r, 'status') ?? pick(asRecord(r?.data), 'status') ?? pick(asRecord(r?.print_job), 'status')
    return status ? { ok: true, status } : { ok: false, error: 'InstantCard returned no status.' }
  } catch (e) {
    return { ok: false, error: errorOf(e) }
  }
}

/** FAIL-CLOSED: true only when the balance reply says, in a field we know, that the job is covered. */
export function balanceCovers(body: unknown): boolean {
  const r = asRecord(body)
  for (const rec of [r, asRecord(r?.data)]) {
    for (const k of ['sufficient', 'sufficient_balance', 'enough', 'has_balance', 'can_print']) if (rec?.[k] === true) return true
  }
  return false
}

/**
 * Submit a print job: the one call that spends money. Refuses while INSTANTCARD_ORDERING is off, refuses
 * a job already past Created (a retry after a timeout reads the job first), and checks the balance
 * before sending, because InstantCard's submit does not.
 */
export async function submitPrintJob(jobId: string): Promise<Step<{ status: string }>> {
  if (!instantCardOrderingEnabled()) return { ok: false, error: 'Ordering is off (INSTANTCARD_ORDERING). Nothing was sent.' }
  try {
    const o = await orgPath()
    const j = `${o}/print_jobs/${encodeURIComponent(jobId)}`
    const before = await readPrintJobStatus(jobId)
    if (!before.ok) return before
    if (before.status !== 'Created' && before.status !== '0') return { ok: false, error: `Job is already ${before.status}; not sent again.` }
    if (!balanceCovers(await instantCardCall('GET', `${j}/check_balance`))) return { ok: false, error: 'InstantCard did not confirm the balance covers this job. Nothing was sent.' }
    await instantCardCall('POST', `${j}/print`)
    return readPrintJobStatus(jobId)
  } catch (e) {
    return { ok: false, error: `${errorOf(e)} Read the job before trying again.` }
  }
}

/** The card as InstantCard will print it: front and back PNG data URIs, or pending while it draws. */
export async function readCardPreview(cardId: string): Promise<Step<{ front: string | null; back: string | null; pending: boolean }>> {
  try {
    const o = await orgPath()
    const r = asRecord(await instantCardCall('GET', `${o}/cards/${encodeURIComponent(cardId)}/preview`))
    const png = (v: unknown) => (typeof v === 'string' && v.length > 0 ? `data:image/png;base64,${v}` : null)
    return { ok: true, front: png(r?.front), back: png(r?.back), pending: r?.preview_available === false }
  } catch (e) {
    return { ok: false, error: errorOf(e) }
  }
}
