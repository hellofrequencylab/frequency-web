'use client'

import { AuthoringForm, type AuthoringProps } from '@/components/studio/vera-authoring'
import styles from './vera-rail.module.css'

export function VeraAuthoring(props: AuthoringProps) {
  return <AuthoringForm {...props} styles={styles} />
}
