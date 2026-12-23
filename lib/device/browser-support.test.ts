import { describe, expect, it } from 'vitest'
import { guessBrowser, nfcRefusal, usbRefusal } from './browser-support'

// Device Studio: the words an unsupported browser reads. Pure, no browser involved. The user-agent
// strings are the published shapes for each browser; no real device produced them here.

const UA = {
  safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  firefoxMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0',
  chromeMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  edgeWindows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  safariIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  chromeIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  firefoxAndroid: 'Mozilla/5.0 (Android 15; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0',
  samsungAndroid: 'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
}

describe('guessing the browser', () => {
  it('tells Safari, Firefox, Chrome and Edge apart, on a computer and on a phone', () => {
    expect(guessBrowser(UA.safariMac)).toEqual({ browser: 'safari', device: 'computer' })
    expect(guessBrowser(UA.firefoxMac)).toEqual({ browser: 'firefox', device: 'computer' })
    expect(guessBrowser(UA.chromeMac)).toEqual({ browser: 'chrome', device: 'computer' })
    expect(guessBrowser(UA.edgeWindows)).toEqual({ browser: 'edge', device: 'computer' })
    expect(guessBrowser(UA.safariIphone)).toEqual({ browser: 'safari', device: 'apple-mobile' })
    expect(guessBrowser(UA.chromeIphone)).toEqual({ browser: 'chrome', device: 'apple-mobile' })
    expect(guessBrowser(UA.chromeAndroid)).toEqual({ browser: 'chrome', device: 'android' })
    expect(guessBrowser(UA.firefoxAndroid)).toEqual({ browser: 'firefox', device: 'android' })
  })
  it('does not call another Chromium browser Chrome, and reads an unknown string as other', () => {
    expect(guessBrowser(UA.samsungAndroid)).toEqual({ browser: 'other', device: 'android' })
    expect(guessBrowser('')).toEqual({ browser: 'other', device: 'computer' })
  })
})

describe('the staff USB console in a browser without Web Serial', () => {
  it('names Safari and Firefox and sends both to Chrome or Edge on a computer', () => {
    expect(usbRefusal(UA.safariMac)).toBe('Safari cannot open a USB port. Open this page in Chrome or Edge on a computer.')
    expect(usbRefusal(UA.firefoxMac)).toBe('Firefox cannot open a USB port. Open this page in Chrome or Edge on a computer.')
  })
  it('tells a phone or tablet, whatever its browser, to use a computer', () => {
    for (const ua of [UA.safariIphone, UA.chromeIphone, UA.chromeAndroid, UA.firefoxAndroid])
      expect(usbRefusal(ua)).toBe('A phone or tablet cannot open the CyberUnicorn\'s USB port. Open this page in Chrome or Edge on a computer.')
  })
  it('keeps the plain sentence for a browser it does not know', () => {
    expect(usbRefusal('')).toBe('This browser cannot open a USB port. Open this page in Chrome or Edge on a computer.')
  })
})

describe('the phone tag writer in a browser without Web NFC', () => {
  const where = 'To write a tag, open this page in Chrome on an Android phone, or use the Frequency app on Android or a tag-writer app.'
  it('says every iPhone and iPad browser cannot write a tag, not only Safari', () => {
    expect(nfcRefusal(UA.safariIphone)).toBe(`Browsers on iPhone and iPad cannot write NFC tags. ${where}`)
    expect(nfcRefusal(UA.chromeIphone)).toBe(`Browsers on iPhone and iPad cannot write NFC tags. ${where}`)
  })
  it('names Firefox and Safari', () => {
    expect(nfcRefusal(UA.firefoxAndroid)).toBe(`Firefox cannot write NFC tags. ${where}`)
    expect(nfcRefusal(UA.firefoxMac)).toBe(`Firefox cannot write NFC tags. ${where}`)
    expect(nfcRefusal(UA.safariMac)).toBe(`Safari cannot write NFC tags. ${where}`)
  })
  it('does not send Chrome on Android to Chrome on Android', () => {
    const said = nfcRefusal(UA.chromeAndroid)
    expect(said).toContain('Chrome is not offering NFC on this phone.')
    expect(said).not.toContain('open this page in Chrome')
  })
  it('tells Chrome or Edge on a computer that a computer browser cannot write one', () => {
    expect(nfcRefusal(UA.chromeMac)).toBe(`A computer browser cannot write NFC tags. ${where}`)
    expect(nfcRefusal(UA.edgeWindows)).toBe(`A computer browser cannot write NFC tags. ${where}`)
  })
  it('keeps the plain sentence for a browser it does not know', () => {
    expect(nfcRefusal('')).toBe(where)
    expect(nfcRefusal(UA.samsungAndroid)).toBe(where)
  })
})
