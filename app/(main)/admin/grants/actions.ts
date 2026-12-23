'use server'

// /admin/grants, the one action (LIVE-3745): add or edit a grant or a sponsorship. Site Admin and up, the
// same gate as the page and as the Pipeline board.
//
// A grant IS a Deal, so this action does not write crm_deals itself. It calls the Deal actions the Pipeline
// board uses (createDeal, updateDeal, moveDeal in ../crm/actions.ts, each of which checks the gate again),
// then saves what a Deal has no column for through lib/ops/grants.ts, and writes one audit line.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { logAdminAction } from '@/lib/admin/audit'
import { getDeal, getStages } from '@/lib/crm/pipeline'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { saveGrantDetails } from '@/lib/ops/grants'
import { GRANTS_HREF, GRANT_STAGES, MAX_LINKS, MAX_REPORTS, detailsFromForm, grantFormSchema, isGrantKind } from '@/lib/ops/grants-core'
import { createDeal, moveDeal, updateDeal } from '../crm/actions'
import { parseInput } from '@/lib/validation'

// One parse seam (lib/validation parseInput, HYG-101): a bad form comes back as a value, not a throw.
const attempt = <T>(run: () => T): { success: true; data: T } | { success: false; message: string } => {
  try {
    return { success: true, data: run() }
  } catch (e) {
    return { success: false, message: e instanceof Error ? e.message.replace(/^[\w.[\]]+: /, '') : '' }
  }
}


const text = (v: FormDataEntryValue | null): string => (typeof v === 'string' ? v : '')

function back(saved: string, edit?: string | null): never {
  redirect(`${GRANTS_HREF}?saved=${saved}${edit ? `&edit=${edit}` : ''}`)
}

export async function saveGrantAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')

  const parsed = attempt(() => parseInput(grantFormSchema, {
    dealId: text(formData.get('deal_id')),
    kind: text(formData.get('kind')),
    title: text(formData.get('title')),
    funder: text(formData.get('funder')),
    requested: text(formData.get('requested')),
    awarded: text(formData.get('awarded')),
    stage: text(formData.get('stage')),
    deadline: text(formData.get('deadline')),
    decisionExpected: text(formData.get('decision_expected')),
    restricted: text(formData.get('restricted')),
    entity: text(formData.get('entity')),
    reports: Array.from({ length: MAX_REPORTS }, (_, i) => ({ due: text(formData.get(`report_due_${i}`)), done: formData.get(`report_done_${i}`) === 'on' })),
    links: Array.from({ length: MAX_LINKS }, (_, i) => ({ label: text(formData.get(`link_label_${i}`)), url: text(formData.get(`link_url_${i}`)) })),
    note: text(formData.get('note')),
  }))
  if (!parsed.success) back('check')
  const form = parsed.data

  const rootId = await loadRootSpaceId()
  if (!rootId) back('no')

  // An edit keeps the lane the Deal already has; the form cannot move a Deal into or out of these lanes.
  let dealId = form.dealId
  let kind = form.kind
  if (dealId) {
    const existing = await getDeal(dealId, rootId)
    if (!existing || !isGrantKind(existing.source)) back('no')
    kind = existing.source
  }
  const stage = GRANT_STAGES[kind].find((s) => s.id === form.stage) ?? GRANT_STAGES[kind][0]!
  const dealFields = { title: form.title, value: (form.requested ?? 0) / 100, expectedCloseDate: form.deadline }

  if (dealId) {
    const updated = await updateDeal(dealId, dealFields)
    if ('error' in updated) back('no', dealId)
  } else {
    const created = await createDeal({ ...dealFields, source: kind })
    if ('error' in created) back('no')
    dealId = created.data.id
  }

  // The Deal sits in the open, won or lost column that matches the stage, so the Pipeline board, Today and
  // this page agree. moveDeal is the same path a drag on the board takes.
  const deal = await getDeal(dealId, rootId)
  let moved = true
  if (deal && deal.status !== stage.kind) {
    const column = (await getStages(rootId)).filter((s) => s.kind === stage.kind).sort((a, b) => a.sort_order - b.sort_order)[0]
    moved = column ? !('error' in (await moveDeal(dealId, column.id, deal.stage_id))) : false
  }

  const details = detailsFromForm({ ...form, kind }, stage.id)
  const stored = await saveGrantDetails(dealId, details, admin.profileId)

  await logAdminAction({
    actorId: admin.profileId,
    action: 'ops.grants.save',
    targetType: 'crm_deal',
    targetId: dealId,
    detail: { kind, created: !form.dealId, title: form.title, requestedCents: form.requested ?? 0, deadline: form.deadline, stage: stage.id, details, detailsStored: stored, moved },
  })

  revalidatePath(GRANTS_HREF)
  revalidatePath('/admin/goals')
  revalidatePath('/admin/crm/pipeline')
  back(stored === 'saved' && moved ? 'yes' : stored === 'off' ? 'off' : 'part')
}
