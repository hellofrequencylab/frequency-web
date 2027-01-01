import { staticTarget } from './static-target'

export const printWidths = [512, 1024, 2048] as const
export type StaticDesign = {
  kind: 'frequency-static-qr'
  version: 1
  href: string
  width: (typeof printWidths)[number]
}

// A portable design contains only the public address and the requested pixel dimensions.
// Regenerate images locally. Never trust markup or encoded image data from an import.
export function readStaticDesign(value: unknown): StaticDesign | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const data = value as Record<string, unknown>
  if (data.kind !== 'frequency-static-qr' || data.version !== 1 || typeof data.href !== 'string') return null
  const width = printWidths.find((w) => w === data.width)
  const target = staticTarget(data.href)
  if (!width || !target || target.href !== data.href) return null
  return { kind: 'frequency-static-qr', version: 1, href: target.href, width }
}

export async function renderStaticDesign(design: StaticDesign) {
  const valid = readStaticDesign(design)
  if (!valid) throw new Error('Invalid QR design')
  const qr = await import('qrcode')
  const options = { errorCorrectionLevel: 'M' as const, margin: 4, width: valid.width }
  const png = await qr.toDataURL(valid.href, options)
  const svg = await qr.toString(valid.href, { ...options, type: 'svg' })
  return {
    png,
    svg: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
    json: 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(valid)),
  }
}

// Decode the generated PNG only on request. No camera, network lookup or destination navigation.
export async function checkStaticPng(png: string, expected: string) {
  if (!png.startsWith('data:image/png;base64,')) return false
  const img = new Image()
  img.src = png
  await img.decode()
  if (img.naturalWidth !== img.naturalHeight || !printWidths.some((width) => width === img.naturalWidth)) return false
  const canvas = document.createElement('canvas')
  const size = Math.min(img.naturalWidth, 1024)
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) return false
  context.drawImage(img, 0, 0, size, size)
  const { default: jsQR } = await import('jsqr')
  return jsQR(context.getImageData(0, 0, size, size).data, size, size)?.data === expected
}
