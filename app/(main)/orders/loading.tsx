import { FqUtilityLoading } from '@/components/frequency/members/utility-states'

// The finished page's own head (kicker "Orders", "What you've picked up."), so nothing changes face when
// the orders arrive.
export default function OrdersLoading() {
  return (
    <FqUtilityLoading
      kicker="Orders"
      title={<>What you&apos;ve <span className="serif">picked up.</span></>}
      label="Loading your orders"
    />
  )
}
