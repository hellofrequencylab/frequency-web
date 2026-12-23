// The Funnels induction runs in light mode (owner, 2026-08-07). Since the 2026-12-22 light ruling
// (lib/theme/mode.ts, ADR-2033) every member surface is light for everyone, so this layout has no
// work left to do: it stays as the route group's boundary only.

export default function FunnelInductionLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
