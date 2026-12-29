import { safeImageUrl } from '@/lib/entity-blocks/block-content'

// THE EMAIL GALLERY'S ONE WEB COMPONENT (lib/entity-blocks/contract/photoGrid.ts). The block is email only, so
// the web form is the preview of what the email carries: the photos two or three to a row.
export default function PhotoGridBlock(props: Record<string, unknown>) {
  const images = Array.isArray(props.images) ? props.images.map((v) => safeImageUrl(v)).filter(Boolean).slice(0, 12) : []
  if (!images.length) return null
  const alt = typeof props.alt === 'string' ? props.alt : ''
  return (
    <div className={props.columns === '2' ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-3 gap-2'}>
      {images.map((src, i) => (
        // eslint-disable-next-line @next/next/no-img-element -- operator asset URL, the same img the email carries
        <img key={`${src}-${i}`} src={src} alt={alt} className="aspect-square w-full rounded-card object-cover" />
      ))}
    </div>
  )
}
