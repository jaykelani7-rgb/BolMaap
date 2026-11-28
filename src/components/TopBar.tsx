import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import styles from './TopBar.module.css'

interface Props {
  onBack: () => void
  backLabel: string
  title?: ReactNode
  right?: ReactNode
}

export function TopBar({ onBack, backLabel, title, right }: Props) {
  return (
    <header className={styles.bar}>
      <button type="button" className={styles.back} onClick={onBack}>
        <ArrowLeft size={20} strokeWidth={1.75} aria-hidden="true" />
        <span>{backLabel}</span>
      </button>
      {title && <div className={styles.title}>{title}</div>}
      <div className={styles.right}>{right}</div>
    </header>
  )
}
