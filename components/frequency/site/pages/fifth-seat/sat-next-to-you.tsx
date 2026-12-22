import Image from 'next/image'
import type { SeatPersonCard } from '@/lib/fifth-seat/core'
import { avatarFocusStyle, avatarSrc } from '@/lib/images/avatar-focus'
import { getInitials } from '@/lib/utils'

// WHO SAT NEXT TO YOU (LIVE-4605).
//
// The people who reserved through the viewer's own link, shown to that holder alone. `people` and `unnamed`
// are what satNextTo answers (lib/fifth-seat/counter.ts). This block names exactly the people it is given, in
// the order given, and reads nothing itself. A person who keeps their profile out of the directory arrives
// here as part of a count and never as a name.
//
// It records who sat next to whom. It is not a scoreboard: no rank, no badge, no total to beat, nothing to
// compare with, and no line asking the holder to bring more people. A name is plain text with no link, so
// the block opens nothing a person has not chosen to show. Class names only: the page's stylesheet owns how
// it looks.

/** The picture beside a name. Decorative for a screen reader: the name is right there in words. */
function Avatar({ person }: { person: SeatPersonCard }) {
  if (!person.avatarUrl) {
    return (
      <span className="fst-avatar" aria-hidden="true">
        {getInitials(person.name)}
      </span>
    )
  }
  // avatarSrc and avatarFocusStyle keep the crop the person chose for their photo (lib/images/avatar-focus.ts).
  return <Image className="fst-avatar" src={avatarSrc(person.avatarUrl)} alt="" width={64} height={64} style={avatarFocusStyle(person.avatarUrl)} />
}

/** One line for the people who are counted and not named: worded for one or many, after a list or alone. */
function restLine(named: number, unnamed: number): string | null {
  if (!Number.isInteger(unnamed) || unnamed < 1) return null
  const many = unnamed.toLocaleString('en-US')
  if (named > 0) return unnamed === 1 ? 'And 1 more who keeps their profile private.' : `And ${many} more who keep their profile private.`
  return unnamed === 1
    ? '1 person reserved a seat through your link and keeps their profile private.'
    : `${many} people reserved a seat through your link and keep their profile private.`
}

/** The people who reserved through the viewer's own link. */
export function SatNextToYou({ people, unnamed }: { people: SeatPersonCard[]; unnamed: number }) {
  const rest = restLine(people.length, unnamed)
  return (
    <section className="fst-card">
      <h3 className="fst-card-title">Who sat next to you</h3>
      {people.length > 0 && (
        <>
          <p className="fst-card-note">{"Here's who reserved a seat through your link."}</p>
          <ul className="fst-people">
            {people.map((person) => (
              <li key={person.handle} className="fst-person">
                <Avatar person={person} />
                <span>{person.name}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {rest && <p className="fst-card-note">{rest}</p>}
      {people.length === 0 && !rest && (
        <p className="fst-card-note">{"When someone reserves a seat through your link, you'll see them here."}</p>
      )}
    </section>
  )
}
