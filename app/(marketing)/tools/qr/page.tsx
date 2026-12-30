import { StaticCode } from '@/components/frequency/site/pages/tools/static-code'

export const metadata = {
  title: 'Free QR code generator | QR Studio',
  description:
    'Preview an HTTPS destination, generate a static QR code on your device and download the SVG or PNG for printing.',
  alternates: { canonical: '/tools/qr' },
}
export default function QrToolPage() {
  return <StaticCode />
}
