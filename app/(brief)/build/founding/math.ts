// Whole-dollar inputs, integer percentage points. Use cents until display.
export function whole(value: string) {
  const s = value.trim()
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(s)) return null
  const n = Number(s.replaceAll(',', ''))
  return Number.isSafeInteger(n) && n <= 999_999_999 ? n : null
}

export function estimate(annual: number, unit: number, extra: string) {
  const n = whole(extra)
  if (n === null || !Number.isSafeInteger(annual + n * unit)) return null
  return { count: n + 1, cost: n * unit, total: annual + n * unit }
}

export function allocate(inputs: string[], months: number, split: number[]) {
  const [surplus, monthly, saved] = inputs.map(whole)
  if (surplus == null || monthly == null || saved == null) return null
  const target = months * monthly
  const gap = Math.max(0, target - saved)
  const added = Math.min(gap, surplus)
  const available = surplus - added
  return { target, added, remaining: gap - added, available, cents: split.map((pct) => available * pct) }
}
