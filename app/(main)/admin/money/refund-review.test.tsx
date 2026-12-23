import { beforeEach, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { RefundReview } from './refund-review'

const m = vi.hoisted(() => ({ guard:vi.fn(), from:vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/admin/guard', () => ({ requireAdmin:m.guard }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient:()=>({from:m.from}) }))
const ref = '00000000-0000-4000-8000-000000000001'
const order = {id:ref,status:'paid',stripe_payment_intent_id:'pi_fake',amount_cents:2500,currency:'usd',
  metadata:{ refund:{refunded_cents:625}, other:'never-show' }}
beforeEach(()=>{vi.resetAllMocks()})

it('denies before reading any money and refuses malformed IDs',async()=>{
  m.guard.mockRejectedValueOnce(Error('denied'))
  await expect(RefundReview({})).rejects.toThrow('denied')
  expect(m.guard).toHaveBeenCalledWith('admin',{staff:'finance',staffLevel:'read'})
  expect(renderToStaticMarkup(await RefundReview({reference:'bad'}))).toContain('Enter the full')
  expect(m.from).not.toHaveBeenCalled()
})
it('reviews only unmarked cancelled appointments and paginates without payment writes',async()=>{
  const q = {select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),is:vi.fn().mockReturnThis(),
    in:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis(),range:vi.fn().mockResolvedValue({
      data:Array.from({length:21},(_,i)=>({id:String(i),order}))
    })}
  m.from.mockReturnValue(q)
  const html = renderToStaticMarkup(await RefundReview({page:'2'}))
  expect(q.eq).toHaveBeenCalledWith('status','cancelled')
  expect(q.is).toHaveBeenCalledWith('refund_by_space',null)
  expect(q.in).toHaveBeenCalledWith('order.status',['paid','fulfilled'])
  expect(q.range).toHaveBeenCalledWith(20,40)
  expect(html).toContain('More appointments')
  expect(html).toContain('$6.25')
  expect(html).not.toContain('never-show')
})
it('shows gift reversal status and withholds partial results when a read fails',async()=>{
  const q = { select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn()
    .mockResolvedValueOnce({data:null}).mockResolvedValueOnce({data:{...order,status:'refunded',refund_ledger_pending:true}})
    .mockResolvedValueOnce({data:order}).mockResolvedValueOnce({error:Error('down')}) }
  m.from.mockReturnValue(q)
  expect(renderToStaticMarkup(await RefundReview({reference:ref}))).toContain('Ledger reversal pending')
  const html = renderToStaticMarkup(await RefundReview({reference:ref}))
  expect(html).toContain('history is unavailable')
  expect(html).not.toContain('pi_fake')
})

it('does not report a contradictory amount as a partial refund', async () => {
  const q = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValueOnce({
      data: { ...order, metadata: { refund: { refunded_cents: 7500 } } },
    }).mockResolvedValueOnce({ data: null }),
  }
  m.from.mockReturnValue(q)
  const html = renderToStaticMarkup(await RefundReview({ reference: ref }))
  expect(html).toContain('Refund record is inconsistent')
  expect(html).not.toContain('$75')
  expect(html).toContain('?refund_page=1#refund-review')
})
