// THE COUNT OF RESERVED SEATS (LIVE-4605).
//
// One fact, said once: how many people have reserved. `count` is what publicSeatCount answers
// (lib/fifth-seat/counter.ts): real people only, and null until enough of them hold a place in line. While it
// is null this block is not on the page at all: no frame, no placeholder, no line asking to be first.
//
// It is a statement, never a push. No target, no bar that fills, no count of what is left, nothing to
// compare with. Class names only: the page's stylesheet owns how it looks.

/** The count of reserved seats. Renders nothing while `count` is null. */
export function SeatCounter({ count }: { count: number | null }) {
  if (count === null) return null
  return (
    <p className="fst-card">
      <span className="fst-count">{count.toLocaleString('en-US')}</span>{' '}
      <span className="fst-count-label">people have reserved a seat.</span>
    </p>
  )
}
