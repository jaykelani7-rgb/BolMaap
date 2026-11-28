import { Check } from 'lucide-react'
import styles from './Toast.module.css'

export function Toast({ message }: { message: string | null }) {
  return (
    <div className={styles.region} role="status" aria-live="polite">
      {message && (
        <div className={styles.toast} key={message}>
          <Check size={16} strokeWidth={2} aria-hidden="true" />
          {message}
        </div>
      )}
    </div>
  )
}
