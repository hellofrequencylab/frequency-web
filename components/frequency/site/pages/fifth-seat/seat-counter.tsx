/** The count of reserved seats. Renders nothing while `count` is null. Seam: package FS-09 fills this in. */
export function SeatCounter({ count }: { count: number | null }) {
  void count
  return null
}
