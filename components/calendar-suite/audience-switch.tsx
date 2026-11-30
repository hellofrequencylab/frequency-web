'use client'

import { createContext, useContext, type ReactNode } from 'react'

// THE IN-PLACE TEAM / PUBLIC SWITCH (owner 2026-11-30: "Public / Team views should always be on the same
// page with different views of the calendar. Make sure console links stay in the console.").
//
// SpaceCalendarViews owns which view shows and draws the switch. It hands the switch down through this
// context so the suite header can put it in its own row of controls, where the console's link pair used
// to sit, and so the public calendar can drop its "Open team calendar" button, which would leave the page.

const AudienceSwitchContext = createContext<ReactNode | null>(null)

export function CalendarAudienceSwitchProvider({ control, children }: { control: ReactNode; children: ReactNode }) {
  return <AudienceSwitchContext.Provider value={control}>{children}</AudienceSwitchContext.Provider>
}

/** The in-place Team / Public switch, or null when nothing above flips the view in place. */
export function useCalendarAudienceSwitch(): ReactNode | null {
  return useContext(AudienceSwitchContext)
}
