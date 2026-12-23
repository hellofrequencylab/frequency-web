// Device Studio: what to tell someone whose browser cannot do the job (Path B, round 5). Pure helpers
// over a user-agent string, so the wording is testable without a browser.
//
// Two jobs, two different limits:
//   • The staff USB console needs Web Serial. Chrome and Edge on a computer have it. Safari and Firefox
//     do not, on any device, and no phone or tablet browser opens the board's USB port.
//   • The phone tag writer needs Web NFC. Chrome on an Android phone has it. Safari, Firefox, every
//     browser on an iPhone or iPad (they all run on Safari's engine) and every computer browser do not.
//
// The user agent is used ONLY to choose words. Whether a button is offered is decided by the feature
// itself (webSerialAvailable in ./web-serial.ts, `'NDEFReader' in window` in the writer), so a browser
// this file guesses wrong still gets a working button or a true refusal. Copy obeys CONTENT-VOICE:
// plain, no em dashes.

type BrowserName = 'safari' | 'firefox' | 'edge' | 'chrome' | 'other'
type Device = 'apple-mobile' | 'android' | 'computer'

interface BrowserGuess {
  browser: BrowserName
  device: Device
}

/** Best guess at the browser and device. Unknown strings read as `other` on a `computer`. */
export function guessBrowser(userAgent: string): BrowserGuess {
  const ua = userAgent ?? ''
  const device: Device = /iPhone|iPad|iPod/i.test(ua) ? 'apple-mobile' : /Android/i.test(ua) ? 'android' : 'computer'
  let browser: BrowserName = 'other'
  if (/Firefox\/|FxiOS\//i.test(ua)) browser = 'firefox'
  else if (/Edg(e|A|iOS)?\//.test(ua)) browser = 'edge'
  else if (/OPR\/|SamsungBrowser\//.test(ua)) browser = 'other'
  else if (/Chrome\/|CriOS\//.test(ua)) browser = 'chrome'
  else if (/Safari\//.test(ua) && /Version\//.test(ua)) browser = 'safari'
  return { browser, device }
}

const USB_WHERE = 'Open this page in Chrome or Edge on a computer.'

/** Why the USB console cannot connect here, and where it can. Shown only when Web Serial is missing. */
export function usbRefusal(userAgent: string): string {
  const { browser, device } = guessBrowser(userAgent)
  if (device !== 'computer') return `A phone or tablet cannot open the CyberUnicorn's USB port. ${USB_WHERE}`
  if (browser === 'safari') return `Safari cannot open a USB port. ${USB_WHERE}`
  if (browser === 'firefox') return `Firefox cannot open a USB port. ${USB_WHERE}`
  return `This browser cannot open a USB port. ${USB_WHERE}`
}

const NFC_WHERE = 'To write a tag, open this page in Chrome on an Android phone, or use the Frequency app on Android or a tag-writer app.'

/** Why this browser cannot write an NFC tag, and where to write one. Shown only when Web NFC is missing. */
export function nfcRefusal(userAgent: string): string {
  const { browser, device } = guessBrowser(userAgent)
  if (device === 'apple-mobile') return `Browsers on iPhone and iPad cannot write NFC tags. ${NFC_WHERE}`
  if (browser === 'firefox') return `Firefox cannot write NFC tags. ${NFC_WHERE}`
  if (browser === 'safari') return `Safari cannot write NFC tags. ${NFC_WHERE}`
  if (device === 'android' && browser === 'chrome')
    return 'Chrome is not offering NFC on this phone. Check that the phone has NFC and that it is switched on, or use the Frequency app on Android or a tag-writer app.'
  if (device === 'computer' && (browser === 'chrome' || browser === 'edge')) return `A computer browser cannot write NFC tags. ${NFC_WHERE}`
  return NFC_WHERE
}
