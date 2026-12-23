// Before personal chart editing a Team birth record was governed solely by astrology_opt_in.
// Preserve those existing opt-ins. New personal saves always write an explicit choice.
export function isTeamChartVisible(enabled: boolean, data: unknown): boolean {
  if (!enabled || !data || typeof data !== 'object') return false
  const birth = data as { date?: unknown; teamSharing?: unknown }
  return typeof birth.date === 'string' && !!birth.date &&
    (birth.teamSharing === undefined || birth.teamSharing === 'shared')
}
