'use client'

export function PrintButton() {
  return <button type="button" className="fp-print" onClick={() => window.print()}>Print / Save PDF</button>
}
