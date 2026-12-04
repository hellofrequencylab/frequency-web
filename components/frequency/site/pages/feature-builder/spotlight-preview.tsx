import { FqIcon } from '@/components/frequency/icon'

// The Spotlight drawn on a phone, filling in as the person types. Shared by /free-spotlight (LIVE-2481) and the launch
// Spotlight builder (components/launch/spotlight-builder.tsx), so both show the same page. Styles: the fb-phone
// classes in feature-studio.css. Server-friendly, no hooks.

function hostOf(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./, '')
  } catch {
    return link.replace(/^https?:\/\//, '').split('/')[0] ?? ''
  }
}

export function SpotlightPreview({ name: rawName, line: rawLine, link: rawLink, address = 'frequencylocal.com/spotlight/you' }: { name?: string; line?: string; link?: string; address?: string }) {
  const name = rawName?.trim() ?? ''
  const line = rawLine?.trim() ?? ''
  const link = rawLink?.trim() ?? ''
  const initial = (name.match(/\p{L}|\p{N}/u)?.[0] ?? 'Y').toUpperCase()
  return (
    <div className="fb-phone" aria-hidden="true">
      <div className="fb-screen">
        <span className="fb-island" />
        <span className="fb-avatar">{initial}</span>
        <p className={name ? 'fb-pname' : 'fb-pname fb-ghost'}>{name || 'Your name'}</p>
        <p className={line ? 'fb-pline' : 'fb-pline fb-ghost'}>{line || 'One line about what you do.'}</p>
        <div className="fb-links">
          <span className={link ? 'fb-plink fb-plink-p' : 'fb-plink fb-plink-p fb-ghost'}><FqIcon name="link" size={14} />{link ? hostOf(link) : 'Your main link'}</span>
          <span className="fb-plink"><FqIcon name="message" size={14} />Say hello</span>
        </div>
        <span className="fb-paddr">{address}</span>
      </div>
    </div>
  )
}
