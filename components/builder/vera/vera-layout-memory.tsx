'use client'

import { LayoutMemoryControls, type LayoutMemoryProps } from '@/components/studio/vera-layout-memory'
import styles from './vera-rail.module.css'

export function VeraLayoutMemory(props: LayoutMemoryProps) {
  return (
    <details>
      <summary>My layout preference</summary>
      <LayoutMemoryControls {...props} styles={styles} />
    </details>
  )
}
