import { getSpaceById } from '@/lib/spaces/store'
import { runRoomRequest } from '@/lib/sites/room-reservations'
import { dateTime, roomPath } from '@/lib/sites/room-model'

export async function RoomBookingSummary({spaceId,staff=false}:{spaceId:string;staff?:boolean}) {
  const space=await getSpaceById(spaceId)
  if (space?.slug!=='shearkarma') return null
  const result=await runRoomRequest({op:'agenda'},false).catch(()=>null)
  if (!result || !('data' in result) || !('items' in result.data)) return null
  const {manager,items,personal}=result.data
  if (staff && !manager) return null
  const destination = staff ? '#requests' : personal?.practitioner ? '#schedule' : '#reservations'
  const visible=items.filter(v=>staff || v.own)
  if (!staff && !visible.length && !personal) return null
  return <section className="mb-6 space-y-2 rounded-card border border-border bg-surface p-4">
    <h3 className="text-body-sm font-semibold">{staff?'Rooms and practitioners':'My room calendar'}</h3>
    {visible.slice(0,5).map(v=><p key={v.id} className="text-body-sm">
      {v.name} · {dateTime(v.starts)} Pacific · {v.status==='requested'?'On hold':v.status==='blocked'?'Closed':'Confirmed'}
    </p>)}
    <a href={roomPath + destination} className="text-body-sm underline">{staff?'Review room requests':personal?.practitioner?'View my schedule':'View my reservations'}</a>
  </section>
}
