import { useId } from 'react'
import type { FieldKey, Measurements } from '@/lib/fields'
import { formatInches } from '@/lib/format'
import { cx } from '@/lib/palette'
import styles from './BlouseDraft.module.css'

interface Props {
  measurements: Measurements
  active?: FieldKey[]
  current?: FieldKey | null
  compact?: boolean
  className?: string
}

interface LabelProps {
  x: number
  y: number
  rotate?: number
  name: string
  value: number | null
  active: boolean
  current: boolean
}

function DimLabel({ x, y, rotate = 0, name, value, active, current }: LabelProps) {
  const text = `${name} ${formatInches(value)}`
  const width = text.length * 6.4 + 12
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate})`} className={cx(styles.label, active && styles.labelActive, current && styles.labelCurrent)}>
      <rect x={-width / 2} y={-9} width={width} height={15} rx={2} className={styles.labelBg} />
      <text x={0} y={2.5} textAnchor="middle">
        <tspan className={styles.labelName}>{name}</tspan> <tspan className={styles.labelValue}>{formatInches(value)}</tspan>
      </text>
    </g>
  )
}

/**
 * A technical pattern draft of a blouse front bodice and sleeve. Each
 * measurement has a reference line; active measurements are drawn in tape yellow.
 */
export function BlouseDraft({ measurements: m, active = [], current = null, compact = false, className }: Props) {
  const id = useId().replace(/:/g, '')
  const on = (f: FieldKey) => active.includes(f)
  const isCurrent = (f: FieldKey) => current === f
  const line = (f: FieldKey) => cx(styles.ref, on(f) && styles.refActive, isCurrent(f) && styles.refCurrent)

  return (
    <svg
      viewBox="0 0 440 344"
      className={cx(styles.draft, compact && styles.compact, className)}
      role="img"
      aria-label="Pattern draft of a blouse front and sleeve with measurement reference lines"
    >
      <defs>
        <pattern id={`grid-${id}`} width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.7" className={styles.gridDot} />
        </pattern>
        <marker id={`tick-${id}`} viewBox="0 0 2 10" refX="1" refY="5" markerWidth="2" markerHeight="10" orient="auto">
          <line x1="1" y1="0" x2="1" y2="10" className={styles.markerLine} />
        </marker>
      </defs>

      <rect x="0" y="0" width="440" height="344" fill={`url(#grid-${id})`} />

      {/* Centre front fold */}
      <line x1="40" y1="54" x2="40" y2="300" className={styles.fold} />
      <text x="31" y="200" className={styles.annot} transform="rotate(-90 31 200)" textAnchor="middle">
        CF · PLACE ON FOLD
      </text>

      {/* Front bodice */}
      <path
        d="M40 96 C78 96 104 74 110 40 L196 58 C184 98 186 132 210 150 L202 282 C150 290 92 292 40 288"
        className={styles.piece}
      />
      {/* Waist dart and bust point */}
      <path d="M112 288 L124 190 L136 287" className={styles.dart} />
      <circle cx="124" cy="178" r="2.4" className={styles.point} />

      {/* Bust */}
      <line x1="40" y1="164" x2="209" y2="164" className={line('bust')} strokeDasharray="5 3" />
      {/* Waist — the hem of the blouse */}
      <path d="M40 288 C92 292 150 290 202 282" className={cx(line('waist'), styles.refOnPiece)} />
      {/* Hip — reference below the garment */}
      <line x1="40" y1="318" x2="216" y2="318" className={line('hip')} strokeDasharray="2 3" />
      {/* Shoulder */}
      <line
        x1="112.5"
        y1="28.3"
        x2="198.5"
        y2="46.3"
        className={line('shoulder')}
        markerStart={`url(#tick-${id})`}
        markerEnd={`url(#tick-${id})`}
      />
      {/* Armhole curve */}
      <path d="M196 58 C184 98 186 132 210 150" className={cx(line('armhole'), styles.refOnPiece)} />
      {/* Blouse length */}
      <line
        x1="236"
        y1="40"
        x2="236"
        y2="284"
        className={line('length')}
        markerStart={`url(#tick-${id})`}
        markerEnd={`url(#tick-${id})`}
      />

      {/* Sleeve piece */}
      <path d="M272 124 C298 122 312 66 342 64 C372 66 386 122 412 124 L400 214 L284 214 Z" className={styles.piece} />
      <line
        x1="342"
        y1="64"
        x2="342"
        y2="214"
        className={line('sleeve')}
        markerStart={`url(#tick-${id})`}
        markerEnd={`url(#tick-${id})`}
      />
      <text x="300" y="236" className={styles.annot}>
        SLEEVE · CUT 2
      </text>
      <text x="148" y="236" className={styles.annot}>
        FRONT
      </text>
      <text x="148" y="248" className={styles.annot}>
        CUT 1
      </text>
      <text x="412" y="336" className={styles.annot} textAnchor="end">
        SCALE 1:8 · INCHES
      </text>

      <DimLabel x={124} y={155} name="BUST" value={m.bust} active={on('bust')} current={isCurrent('bust')} />
      <DimLabel x={122} y={306} name="WAIST" value={m.waist} active={on('waist')} current={isCurrent('waist')} />
      <DimLabel x={128} y={334} name="HIP" value={m.hip} active={on('hip')} current={isCurrent('hip')} />
      <DimLabel x={154} y={24} rotate={11.8} name="SHOULDER" value={m.shoulder} active={on('shoulder')} current={isCurrent('shoulder')} />
      <DimLabel x={150} y={112} name="ARMHOLE" value={m.armhole} active={on('armhole')} current={isCurrent('armhole')} />
      <DimLabel x={252} y={162} rotate={90} name="LENGTH" value={m.length} active={on('length')} current={isCurrent('length')} />
      <DimLabel x={358} y={139} rotate={90} name="SLEEVE" value={m.sleeve} active={on('sleeve')} current={isCurrent('sleeve')} />
    </svg>
  )
}
