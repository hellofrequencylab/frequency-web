'use client'

export function PrintButton() {
  return <button type="button" className="seat-pdf" onClick={() => window.print()}>Print / Save PDF</button>
}
