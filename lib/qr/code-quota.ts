import 'server-only'
import { boundRpc } from '@/lib/supabase/bound-rpc'
import { isDeepStrictEqual } from 'node:util'
import type { Json } from '@/lib/database.types'
import { isolatedStudio, sampleId, sampleOwner, sampleQrBudget, withSampleLock } from '@/lib/apps/sample-plan-store'
import { createAdminClient } from '@/lib/supabase/admin'
import { log, briefError } from '@/lib/log'

// The one writer for a code that counts against a quota. The count and the insert happen in one database
// call under one lock (qr_codes_create_within_cap), so two people taking the last place cannot both get
// it, and a batch is written whole or not at all. The caller has already checked who may write, and
// brings the cap. There is no fallback to a separate count and insert: that is the race this closes.

interface NewCode {
  slug: string
  title: string
  target_url: string
  purpose?: string | null
  source_tag?: string | null
  style?: unknown
}

type CreateCodesResult =
  /** `replayed`: these exact codes were already there from an earlier attempt. `ids` follow the input order. */
  | { status: 'created' | 'replayed'; ids: string[] }
  | { status: 'over_cap'; used: number }
  | { status: 'slug_taken' }
  | { status: 'failed' }

// The isolated loopback service has no PostgreSQL RPCs. Its in-memory test
// records stay in the same qr_codes collection as the signed-in QR Studio.
// Connected environments always use the atomic database function below.
export async function countSampleCodes() {
  if(!isolatedStudio(sampleId,sampleOwner))return null
  const {data,error}=await createAdminClient().from('qr_codes').select('id').eq('space_id',sampleId)
  return error || !data ? null : data.length
}

async function createSampleCodes(codes:NewCode[], defaultCap:number|null):Promise<CreateCodesResult> {
  if(!isolatedStudio(sampleId,sampleOwner) || !codes.length)return {status:'failed'}
  if(new Set(codes.map(c=>c.slug)).size!==codes.length)return {status:'slug_taken'}
  const admin=createAdminClient()
  const {data,error}=await admin.from('qr_codes')
    .select('id,slug,title,space_id,owner_profile_id,target_url,purpose,source_tag,style')
    .in('slug',codes.map(c=>c.slug))
  if(error || !data)return {status:'failed'}
  if(data.length){
    const saved=codes.map(c=>data.find(r=>r.slug===c.slug && r.space_id===sampleId &&
      r.owner_profile_id===sampleOwner && r.title===c.title && r.target_url===c.target_url &&
      (r.purpose??null)===(c.purpose??null) && (r.source_tag??null)===(c.source_tag??null) &&
      isDeepStrictEqual(r.style??{},c.style??{})))
    return saved.every(row=>row!=null) ? {status:'replayed',ids:saved.map(row=>row!.id)} : {status:'slug_taken'}
  }
  const count=await countSampleCodes()
  if(count===null)return {status:'failed'}
  const cap=sampleQrBudget(sampleId,sampleOwner)?.available??defaultCap
  if(cap!==null && count+codes.length>cap)return {status:'over_cap',used:count}
  const inserted=await admin.from('qr_codes').insert(codes.map(c=>({
    space_id:sampleId, created_by:sampleOwner,owner_profile_id:sampleOwner,slug:c.slug,title:c.title,
    destination_type:'url',target_url:c.target_url,active:true,scan_count:0,purpose:c.purpose??null,
    source_tag:c.source_tag??null,style:(c.style??{}) as Json,
  }))).select('id,slug')
  const ids=codes.map(c=>inserted.data?.find(row=>row.slug===c.slug)?.id)
  if(inserted.error || ids.some(id=>!id))return {status:'failed'}
  return {status:'created',ids:ids as string[]}
}

/** Create codes for a Space, or a member's personal codes when `spaceId` is null. `cap` null = no limit. */
export async function createCodesWithinCap(input: {
  spaceId: string | null
  ownerId: string
  cap: number | null
  codes: NewCode[]
}): Promise<CreateCodesResult> {
  try {
    if(isolatedStudio(input.spaceId,input.ownerId))
      return await withSampleLock(()=>createSampleCodes(input.codes,input.cap))
    const admin = createAdminClient()
    // Not in the generated types until the migration is applied and they are regenerated.
    const rpc = boundRpc<(
      fn: string,
      args: Record<string, unknown>,
    ) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>>(admin)
    const { data, error } = await rpc('qr_codes_create_within_cap', {
      _space: input.spaceId,
      _owner: input.ownerId,
      _cap: input.cap,
      _codes: input.codes,
    })
    if (error) {
      log.error('qr.codes.create_failed', { code: error.code, message: error.message })
      return { status: 'failed' }
    }
    const r = (data ?? {}) as { status?: string; ids?: unknown; used?: unknown }
    if ((r.status === 'created' || r.status === 'replayed') && Array.isArray(r.ids) && r.ids.length === input.codes.length) {
      return { status: r.status, ids: r.ids as string[] }
    }
    if (r.status === 'over_cap') return { status: 'over_cap', used: typeof r.used === 'number' ? r.used : 0 }
    if (r.status === 'slug_taken') return { status: 'slug_taken' }
    return { status: 'failed' }
  } catch (err) {
    log.error('qr.codes.create_failed', { message: briefError(err) })
    return { status: 'failed' }
  }
}
