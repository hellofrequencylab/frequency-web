import Link from 'next/link'
import { homeCircleHref, starterHref, type CircleProgram } from '@/lib/programs/house-programs'

// The Program line on a member Circle page (owner 2026-12-09). A house Program's home Circle says it is
// the home and offers "Start a [Program] Circle"; a member's Circle started from the Program's Starter says
// which Program it belongs to and points back to the home, where Frequency teaches it. Same strip shape
// as the feed's arrival strip, so it reads as part of the page, not an ad.
export function ProgramStrip({ cp }: { cp: CircleProgram }) {
  const { program, role } = cp
  const home = role === 'home'
  return (
    <div className="fqc-strip" data-program={program.channelSlug}>
      <div className="fqc-strip-body">
        <span className="t1">
          {home
            ? `The home of ${program.name}, Frequency’s ${program.kind} program.`
            : `A ${program.name} Circle, part of a Frequency Program.`}
        </span>
        <span className="t2">
          {home
            ? `Frequency teaches ${program.name} and trains hosts here. Anyone can start a ${program.name} Circle where they live.`
            : `Learn the practice from the ${program.name} home Circle, where Frequency teaches it.`}
        </span>
      </div>
      <Link className="btn sm fqc-strip-btn" href={home ? starterHref(program) : homeCircleHref(program, 'member')}>
        {home ? `Start a ${program.name} Circle` : `Visit the ${program.name} home`}
      </Link>
    </div>
  )
}
