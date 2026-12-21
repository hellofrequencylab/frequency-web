'use client'

import { AuthoringForm, type AuthoringProps } from '@/components/studio/vera-authoring'
import { VeraLayoutMemory } from './vera-layout-memory'
import styles from './vera-rail.module.css'

export function VeraAuthoring(props: AuthoringProps) {
  return (
    <AuthoringForm
      {...props}
      styles={styles}
      renderMemory={(choice, buttonClass) => <VeraLayoutMemory choice={choice} buttonClass={buttonClass} />}
    />
  )
}
