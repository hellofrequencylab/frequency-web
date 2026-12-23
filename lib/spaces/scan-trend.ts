// Exact counts need no raw scan export, even when attribution cannot fit in memory.
export async function scanTrend(from:string, until:string, count:(start:string,end:string)=>Promise<number|null>) {
  const a=Date.parse(from), b=Date.parse(until)
  const previous = new Date(a-(b-a))
  if (!(b>a) || !Number.isFinite(previous.getTime())) return null
  try {
    const [before,now] = await Promise.all([count(previous.toISOString(),from),count(from,until)])
    if (before===null || now===null || [before,now].some(n=>!Number.isSafeInteger(n)||n<0)) return null
    return { before, now, delta: now-before, tip: now===0 ? 'Check the destination with a test scan and place the code where visitors pause.'
      : now<before ? 'Check changes in placement and test each printed code and tag.'
      : 'Compare confirmed bookings with visits before expanding the placement.' }
  } catch { return null }
}
