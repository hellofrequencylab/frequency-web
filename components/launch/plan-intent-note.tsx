import Link from 'next/link'
import { Button } from '@/components/ui/button'

/** The plan a /pricing card named, offered once the launch has made the Space (SCAN-1362). The Space runs free until
 *  the owner starts the plan here; nothing is charged by this card. */
export function PlanIntentNote({ label, href }: { label: string; href: string }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="t2">You picked {label} on the pricing page. Your Space is on the free plan until you start it.</p>
      <div>
        <Button asChild>
          <Link href={href}>Start {label}</Link>
        </Button>
      </div>
    </div>
  )
}
