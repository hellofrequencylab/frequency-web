import { envFlag } from '@/lib/env/string'

// BIRTH CHART RESONANCE FOR MEMBERS (owner 2026-12-17: "Keep it on for teams but off for members for now";
// LIVE-4403). One switch for every member-facing chart feature: the /profile/chart page, the profile chart chip,
// and the chart term in Resonance matching. Off = none of them render or run, and the save actions refuse.
// The Team's chart features never read it. Gate: docs/RUNBOOKS.md "Birth Chart Resonance for members".
export function chartResonanceMembersOn(): boolean {
  return envFlag('CHART_RESONANCE_MEMBERS_ENABLED')
}
