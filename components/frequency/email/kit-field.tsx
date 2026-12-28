import type { InputHTMLAttributes, Ref } from 'react'

// THE EMAIL KIT'S TEXT FIELD (EMAIL-196). The handoff canvas draws its fields as bare inputs that the email kit
// styles (`.in`, `.em-sin`, the Vera ask box). The app's field primitive carries its own chrome, which fights the
// kit, so the Email app has this one primitive instead of a bare tag in every screen. Labels stay the caller's job.
export function KitInput({ ref, ...props }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return <input ref={ref} {...props} />
}
