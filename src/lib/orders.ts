import { emptyMeasurements, type FieldKey, type Measurements } from './fields'
import { startOfDay } from './format'

export type Garment = 'Blouse' | 'Choli' | 'Kurti'

export const GARMENTS: { value: Garment; note: string }[] = [
  { value: 'Blouse', note: 'Saree blouse' },
  { value: 'Choli', note: 'Lehenga choli' },
  { value: 'Kurti', note: 'Short kurti' },
]

export interface Correction {
  field: FieldKey
  from: number
  to: number
  at: number
}

export type OrderStatus = 'confirmed' | 'draft'

export interface Order {
  id: string
  number: number
  customer: string
  garment: Garment
  notes: string
  measurements: Measurements
  corrections: Correction[]
  status: OrderStatus
  readBack: boolean
  createdAt: number
  updatedAt: number
}

/** An order being measured, before it exists in the ledger (or while editing one). */
export interface Draft {
  id: string | null
  number: number
  customer: string
  garment: Garment
  notes: string
  measurements: Measurements
  corrections: Correction[]
  createdAt: number
}

const STORAGE_KEY = 'bolmaap.orders.v1'

export function newId(): string {
  return `ord_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
}

function m(values: Partial<Measurements>): Measurements {
  return { ...emptyMeasurements(), ...values }
}

/** Realistic sample ledger, timed relative to now so "today" is meaningful. */
export function seedOrders(now = Date.now()): Order[] {
  const today = startOfDay(now)
  const hour = 60 * 60 * 1000
  const day = 24 * hour
  const todayAt = (offset: number) => Math.max(today + 5 * 60 * 1000, now - offset)

  const base = (
    number: number,
    customer: string,
    garment: Garment,
    createdAt: number,
    measurements: Measurements,
    extra: Partial<Order> = {},
  ): Order => ({
    id: `seed_${number}`,
    number,
    customer,
    garment,
    notes: '',
    measurements,
    corrections: [],
    status: 'confirmed',
    readBack: true,
    createdAt,
    updatedAt: createdAt,
    ...extra,
  })

  return [
    base(138, 'Meera Kulkarni', 'Blouse', todayAt(48 * 60 * 1000), m({ bust: 34, waist: 28, hip: 37, shoulder: 14, sleeve: 6, length: 14.5, armhole: 15.5 }), {
      notes: 'Deep back neck, 3 hooks. Wedding on 6th.',
      corrections: [{ field: 'waist', from: 28.5, to: 28, at: todayAt(46 * 60 * 1000) }],
    }),
    base(137, 'Rukhsana Shaikh', 'Blouse', todayAt(2.4 * hour), m({ bust: 38, waist: 33, hip: 41, shoulder: 15, sleeve: 10.5, length: 15, armhole: 17 }), {
      notes: 'Princess cut. Elbow sleeves.',
    }),
    base(136, 'Kavita Joshi', 'Choli', now - day - 3.2 * hour, m({ bust: 36.5, waist: 31, sleeve: 5.5 }), {
      status: 'draft',
      readBack: false,
      notes: 'Customer will return for length after trying lehenga.',
    }),
    base(135, 'Sunita Deshpande', 'Blouse', now - day - 6 * hour, m({ bust: 40, waist: 35, hip: 43, shoulder: 15.5, sleeve: 11, length: 15.5, armhole: 18 }), {
      corrections: [{ field: 'armhole', from: 17.5, to: 18, at: now - day - 6 * hour + 4 * 60 * 1000 }],
    }),
    base(134, 'Lakshmi Iyer', 'Kurti', now - 3 * day - 2 * hour, m({ bust: 35, waist: 31, hip: 39, shoulder: 14.5, sleeve: 16, length: 30, armhole: 16.5 }), {
      notes: 'Side slits, 3/4 sleeve.',
    }),
    base(133, 'Pooja Gaikwad', 'Blouse', now - 5 * day - 4 * hour, m({ bust: 33, waist: 27, hip: 35, shoulder: 13.5, sleeve: 5, length: 14, armhole: 14.5 })),
    base(132, 'Asha Tai', 'Blouse', now - 24 * day, m({ bust: 35.5, waist: 29.5, hip: 38, shoulder: 14, sleeve: 5, length: 14.5, armhole: 15.5 }), {
      notes: 'Prefers padded, back hooks.',
    }),
  ]
}

export function loadOrders(): Order[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed as Order[]
    }
  } catch {
    // Corrupt or unavailable storage falls back to the sample ledger.
  }
  return seedOrders()
}

export function saveOrders(orders: Order[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(orders))
  } catch {
    // Storage can be unavailable in private modes; the app keeps working in memory.
  }
}

export function nextOrderNumber(orders: Order[]): number {
  return orders.reduce((max, o) => Math.max(max, o.number), 0) + 1
}

export function sortByRecent(orders: Order[]): Order[] {
  return [...orders].sort((a, b) => b.updatedAt - a.updatedAt)
}

/** The most recent saved measurements for a customer, used as a quiet reference. */
export function previousFor(orders: Order[], customer: string, excludeId: string | null): Order | null {
  const name = customer.trim().toLowerCase()
  if (!name) return null
  return (
    sortByRecent(orders).find(
      (o) => o.id !== excludeId && o.status === 'confirmed' && o.customer.trim().toLowerCase() === name,
    ) ?? null
  )
}
