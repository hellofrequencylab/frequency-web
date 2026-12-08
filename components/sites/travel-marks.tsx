// THE TRAVEL MARKS AND ICONS (LIVE-3231). The design export's 22 hand-drawn marks (assets/marks/*.svg, viewBox and inner markup byte
// for byte, editor metadata stripped) and the 15 Frequency sprite icons its blocks draw (assets/icons/frequency-icons.svg symbols).
// Written by script from the export; never retype a path. Both draw in currentColor, sized by the kit sheet's .tv-mark and .tv-ic.

const MARKS = {
  arrow: { box: '0 0 32 32', body: `<path d="M4 20c5-9 12-12 23-10.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"></path><path d="M20.5 4.8 27.2 9.6 21.4 15.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path>` },
  bed: { box: '0 0 32 32', body: `<path d="M4 25.600V9.200M4 20h24v5.600M28 20v-3.600a3 3 0 0 0-3-3H13.400V20M6.8 16.200a2.2 2.2 0 1 0 4.4 0 2.2 2.2 0 0 0-4.4 0Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>` },
  bowl: { box: '0 0 32 32', body: `<path d="M4.2 14.600h23.600c0 6.6-5.2 11-11.8 11s-11.8-4.4-11.8-11ZM12 28.200h8M11.4 10.400c-.8-1.4.8-2.2 0-3.800M16 10.400c-.8-1.4.8-2.2 0-3.800M20.6 10.400c-.8-1.4.8-2.2 0-3.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>` },
  camera: { box: '0 0 32 32', body: `<path d="M6 10.400h4l2-3h8l2 3h4a2 2 0 0 1 2 2v11.200a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V12.400a2 2 0 0 1 2-2Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path><circle cx="16" cy="17.4" r="4.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></circle>` },
  compass: { box: '0 0 32 32', body: `<circle cx="16" cy="16" r="12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="60 3 14 2"></circle><path d="M16.2 6.6 19 15.6 16 25.6 13.2 16.2Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"></path><path d="M13.4 16 18.8 15.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"></path><path d="M16.1 6.8 18.6 15.6 13.6 16Z" fill="currentColor"></path>` },
  flame: { box: '0 0 32 32', body: `<path d="M16.2 4.6c1 4.2 5.8 6.4 5.8 12.2a6 6 0 0 1-12 .2c0-2.6 1.4-4.2 2.6-5.8.4 1.8 1.2 2.8 2.2 3.2-.4-3.8.2-7 1.4-9.800ZM9 27.400h14.200M11.8 24.200l8.6 3.200M20.4 24.200l-8.6 3.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>` },
  hat: { box: '0 0 32 32', body: `<path d="M3.2 20.400c3.6 2.4 8 3.4 12.8 3.400s9.2-1 12.8-3.400c-1.6-1.4-3.8-2.2-6-2.6-.4-5.2-2.8-9-6.8-9s-6.4 3.8-6.8 9c-2.2.4-4.4 1.2-6 2.600ZM9.4 17.600c4.2 1.2 9 1.2 13.2 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>` },
  heart: { box: '0 0 32 32', body: `<path d="M16 26.400C9.4 21.8 5 17.8 5 12.800a5.6 5.6 0 0 1 11-1.6 5.6 5.6 0 0 1 11 1.600c0 5-4.4 9-11 13.600Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>` },
  letter: { box: '0 0 32 32', body: `<path d="M5.6 8h20.800a1.6 1.6 0 0 1 1.6 1.600v12.800a1.6 1.6 0 0 1-1.6 1.600H5.600A1.6 1.6 0 0 1 4 22.400V9.600A1.6 1.6 0 0 1 5.6 8ZM4.6 9.2 16 17.400l11.4-8.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>` },
  palm: { box: '0 0 32 32', body: `<path d="M16.4 28c.4-6-.2-11.4-1.6-16.200M14.8 11.800c-2.6-3.4-6.2-4.4-10-2.8 3.4.2 6 1.4 7.8 3.800M14.8 11.800c-.8-3.8.6-6.6 3.8-8.2-1 2.6-1 5.2-.2 7.600M14.8 11.800c3.6-2.4 7.4-2.2 10.8.4-3.4-.6-6.4 0-8.8 1.800M14.8 11.800c-3.4.6-5.8 2.8-6.8 6.4 2-2.4 4.4-3.8 7.2-4M14.8 11.800c3 1.4 4.8 3.8 5.2 7.4-1.4-2.6-3.2-4.4-5.6-5.200M10.4 28h12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>` },
  perforation: { box: '0 0 240 20', body: `<path d="M14 10H226" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="0.1 6"></path><path d="M0 0a10 10 0 0 1 0 20M240 0a10 10 0 0 0 0 20" fill="none" stroke="currentColor" stroke-width="1.2"></path>` },
  pin: { box: '0 0 32 32', body: `<path d="M16 28.2c-5.2-6-7.9-10.4-7.900-14.200a7.900 7.900 0 0 1 15.900.1c0 3.800-2.700 8.100-8 14.100Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path><circle cx="16" cy="13.8" r="2.7" fill="currentColor"></circle>` },
  postmark: { box: '0 0 32 32', body: `<path d="M2.5 8.2c3-2.9 5.9-2.9 8.9 0s5.9 2.8 8.9 0 5.9-2.9 8.9-.1M2.5 16c3-2.9 5.9-2.9 8.9 0s5.9 2.8 8.9 0 5.9-2.9 8.9-.1M2.5 23.8c3-2.9 5.9-2.9 8.9 0s5.9 2.8 8.9 0 5.9-2.9 8.9-.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>` },
  route: { box: '0 0 240 8', body: `<path d="M2 4H238" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="0.1 9"></path>` },
  stamp: { box: '0 0 32 32', body: `<circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" stroke-width="1.4"></circle><circle cx="16" cy="16" r="11" fill="none" stroke="currentColor" stroke-width=".8" stroke-dasharray="2 1.6"></circle>` },
  steps: { box: '0 0 32 32', body: `<path d="M9.2 5.6c1.9-.2 3.3 1.9 3.2 4.9-.1 2.6-1.2 4.6-2.9 4.7-1.8.1-3.2-1.8-3.3-4.5-.1-2.8 1.1-4.9 3-5.1ZM7.3 17.6l4.3-.5c.5 2.3-.2 4-1.8 4.3-1.5.3-2.5-1.3-2.5-3.8ZM22.6 11.2c1.9.2 3.1 2.3 3 5.1-.1 2.7-1.5 4.6-3.3 4.5-1.7-.1-2.8-2.1-2.9-4.7-.1-3 1.3-5.1 3.2-4.9ZM24.7 23.2l-4.3-.5c-.5 2.3.2 4 1.8 4.3 1.5.3 2.5-1.3 2.5-3.8Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>` },
  sun: { box: '0 0 32 32', body: `<circle cx="16" cy="16" r="5.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></circle><path d="M16 4.2v3.4M16 24.6v3.2M4.3 16.3h3.3M24.5 15.8h3.2M7.7 7.9l2.3 2.4M22.1 22l2.3 2.2M24.4 7.6l-2.4 2.5M9.9 22.1l-2.3 2.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>` },
  table: { box: '0 0 32 32', body: `<path d="M3.6 13.200h24.800M6.4 13.200v12.400M25.6 13.200v12.400M11 13.200c0-2 1.2-3.4 2.6-3.400s2.6 1.4 2.6 3.400M19.6 13.200V8.600M19.6 6.400c.6.6.6 1.4 0 2.2-.6-.800-.6-1.6 0-2.200ZM23.2 13.200v-2.400h-2.200v2.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>` },
  tag: { box: '0 0 32 32', body: `<path d="M12.3 6.2h14.5a1.6 1.6 0 0 1 1.6 1.6v16.3a1.6 1.6 0 0 1-1.6 1.6H12.3L4 16l8.3-9.8Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path><circle cx="12.4" cy="16" r="1.9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></circle><path d="M17.6 12.6h6.6M17.6 16h6.6M17.6 19.5h4.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>` },
  tent: { box: '0 0 32 32', body: `<path d="M16.1 5.4 4.2 26h23.7L16.1 5.4ZM16.1 5.4l-1.4-2.3M16.1 5.4l1.5-2.2M16 26l-3.6-7.4M16 26l3.7-7.3M2.6 26h26.9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>` },
  train: { box: '0 0 32 32', body: `<path d="M9 5.400h14a3 3 0 0 1 3 3v12.400a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3V8.400a3 3 0 0 1 3-3ZM6 15.200h20M11.2 19.400h.2M20.6 19.400h.2M10.4 23.800l-3 4M21.6 23.800l3 4M12.4 9.600h7.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>` },
  wave: { box: '0 0 32 32', body: `<path d="M3 12.5c3.2-3.6 6.2-3.6 9.4 0s6.3 3.5 9.5 0c2.2-2.4 4.4-3 7.1-1.4M3 20.6c3.2-3.6 6.2-3.6 9.4 0s6.3 3.5 9.5 0c2.2-2.4 4.4-3 7.1-1.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>` },
} as const

const ICONS = {
  more: `<circle cx="6" cy="12" r="1.5" fill="currentColor" stroke="none"></circle><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"></circle><circle cx="18" cy="12" r="1.5" fill="currentColor" stroke="none"></circle>`,
  arrow: `<path d="M5 12h14M13.5 6.5 19 12l-5.5 5.5"></path>`,
  clock: `<circle cx="12" cy="12" r="8.5"></circle><path d="M12 7.5V12l3 2"></path>`,
  event: `<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"></rect><path d="M3.5 10h17M8 3v4M16 3v4"></path><circle fill="currentColor" stroke="none" cx="12" cy="15" r="1.7"></circle>`,
  circle: `<circle cx="12" cy="12" r="7.5"></circle><circle fill="currentColor" stroke="none" cx="12" cy="4.5" r="1.9"></circle><circle fill="currentColor" stroke="none" cx="18.5" cy="15.8" r="1.9"></circle><circle fill="currentColor" stroke="none" cx="5.5" cy="15.8" r="1.9"></circle>`,
  pin: `<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"></path><circle cx="12" cy="10" r="2.3"></circle>`,
  ticket: `<path d="M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1.5a2.5 2.5 0 0 0 0 5V16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1.5a2.5 2.5 0 0 0 0-5z"></path><path d="M14.5 7v1.5M14.5 11.25v1.5M14.5 15.5V17"></path>`,
  check: `<path d="M5 12.5l4.5 4.5L19 7.5"></path>`,
  close: `<path d="M6 6l12 12M18 6 6 18"></path>`,
  user: `<circle cx="12" cy="8" r="3.5"></circle><path d="M5 20c0-3.9 3.1-6.5 7-6.5s7 2.6 7 6.5"></path>`,
  compass: `<circle cx="12" cy="12" r="8.5"></circle><path d="M15.5 8.5l-2 5-5 2 2-5z"></path>`,
  send: `<path d="M20.5 3.5 10 14"></path><path d="M20.5 3.5 14 20.5l-4-6.5-6.5-4z"></path>`,
  message: `<path d="M6 4.5h12a3 3 0 0 1 3 3v6.5a3 3 0 0 1-3 3h-5.5L7.5 20.5v-3.5H6a3 3 0 0 1-3-3V7.5a3 3 0 0 1 3-3z"></path>`,
  plus: `<path d="M12 5v14M5 12h14"></path>`,
  shield: `<path d="M12 3.5 19 6v5.5c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6z"></path><path d="M9 12l2 2 4-4"></path>`,
} as const

type TravelMarkName = keyof typeof MARKS
export type TravelIconName = keyof typeof ICONS
export const TRAVEL_MARK_NAMES = Object.keys(MARKS) as TravelMarkName[]

/** A hand-drawn mark (the export's TV.mark): 28px unless sized, decoration only. An unknown name draws the compass. */
export function TravelMark({ name, size = 28 }: { name: string; size?: number }) {
  const mark = MARKS[name as TravelMarkName] ?? MARKS.compass
  return <svg className="tv-mark" width={size} height={size} viewBox={mark.box} aria-hidden="true" dangerouslySetInnerHTML={{ __html: mark.body }} />
}

/** A Frequency icon (the export's TV.ic), the sprite symbol drawn inline so no page has to carry the sprite. */
export function TravelIcon({ name, className }: { name: TravelIconName; className?: string }) {
  return <svg className={className ? `tv-ic ${className}` : 'tv-ic'} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[name] }} />
}
