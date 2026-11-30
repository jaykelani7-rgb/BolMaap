import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Toast } from '@/components/Toast'
import { useOrders } from '@/hooks/useOrders'
import { countRecorded, emptyMeasurements } from '@/lib/fields'
import { newId, nextOrderNumber, previousFor, type Draft, type Garment, type Order } from '@/lib/orders'
import { ActiveFitting, type FittingResult } from '@/screens/ActiveFitting'
import { Home } from '@/screens/Home'
import { NewFitting } from '@/screens/NewFitting'
import { SavedOrder } from '@/screens/SavedOrder'

type Route =
  | { name: 'home' }
  | { name: 'new' }
  | { name: 'fitting'; draft: Draft }
  | { name: 'order'; id: string; justSaved?: boolean }

export default function App() {
  const { orders, upsert, reset } = useOrders()
  const [route, setRoute] = useState<Route>({ name: 'home' })
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<number>(0)

  const go = useCallback((next: Route) => {
    setRoute(next)
    window.scrollTo({ top: 0 })
  }, [])

  const notify = useCallback((message: string) => {
    setToast(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 2600)
  }, [])

  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  const startFitting = (form: { customer: string; garment: Garment; notes: string }) => {
    go({
      name: 'fitting',
      draft: {
        id: null,
        number: nextOrderNumber(orders),
        customer: form.customer.trim(),
        garment: form.garment,
        notes: form.notes.trim(),
        measurements: emptyMeasurements(),
        corrections: [],
        createdAt: Date.now(),
      },
    })
  }

  const editOrder = (order: Order) => {
    go({
      name: 'fitting',
      draft: {
        id: order.id,
        number: order.number,
        customer: order.customer,
        garment: order.garment,
        notes: order.notes,
        measurements: { ...order.measurements },
        corrections: [...order.corrections],
        createdAt: order.createdAt,
      },
    })
  }

  const toOrder = (draft: Draft, result: FittingResult, status: Order['status']): Order => ({
    id: draft.id ?? newId(),
    number: draft.number,
    customer: result.customer.trim() || 'Walk-in customer',
    garment: draft.garment,
    notes: result.notes,
    measurements: result.measurements,
    corrections: result.corrections,
    status,
    readBack: result.readBack,
    createdAt: draft.createdAt,
    updatedAt: Date.now(),
  })

  const saveFitting = (draft: Draft, result: FittingResult) => {
    const order = toOrder(draft, result, 'confirmed')
    upsert(order)
    go({ name: 'order', id: order.id, justSaved: true })
  }

  const leaveFitting = (draft: Draft, result: FittingResult) => {
    const existing = draft.id ? orders.find((o) => o.id === draft.id) : undefined
    if (existing?.status === 'confirmed') {
      go({ name: 'order', id: existing.id })
      return
    }
    if (countRecorded(result.measurements) > 0 || result.notes.trim()) {
      upsert(toOrder(draft, result, 'draft'))
      notify('Kept as a draft in the ledger')
    }
    go({ name: 'home' })
  }

  let screen: ReactNode = null
  if (route.name === 'home') {
    screen = (
      <Home
        orders={orders}
        onNewFitting={() => go({ name: 'new' })}
        onOpenOrder={(id) => go({ name: 'order', id })}
        onReset={() => {
          reset()
          notify('Sample ledger restored')
        }}
      />
    )
  } else if (route.name === 'new') {
    screen = <NewFitting orders={orders} onBack={() => go({ name: 'home' })} onStart={startFitting} />
  } else if (route.name === 'fitting') {
    const { draft } = route
    screen = (
      <ActiveFitting
        key={`${draft.id ?? 'new'}-${draft.number}`}
        draft={draft}
        orders={orders}
        onSave={(result) => saveFitting(draft, result)}
        onLeave={(result) => leaveFitting(draft, result)}
      />
    )
  } else {
    const order = orders.find((o) => o.id === route.id)
    screen = order ? (
      <SavedOrder
        order={order}
        justSaved={route.justSaved ?? false}
        onBack={() => go({ name: 'home' })}
        onEdit={() => editOrder(order)}
      />
    ) : (
      <Home
        orders={orders}
        onNewFitting={() => go({ name: 'new' })}
        onOpenOrder={(id) => go({ name: 'order', id })}
        onReset={reset}
      />
    )
  }

  return (
    <>
      <div className="screen" key={route.name === 'order' ? `order-${route.id}` : route.name}>
        {screen}
      </div>
      <Toast message={toast} />
    </>
  )
}
