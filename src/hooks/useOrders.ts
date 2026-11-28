import { useCallback, useEffect, useState } from 'react'
import { loadOrders, saveOrders, seedOrders, type Order } from '@/lib/orders'

/** Ledger of orders persisted to localStorage. */
export function useOrders() {
  const [orders, setOrders] = useState<Order[]>(() => loadOrders())

  useEffect(() => {
    saveOrders(orders)
  }, [orders])

  const upsert = useCallback((order: Order) => {
    setOrders((list) => {
      const index = list.findIndex((o) => o.id === order.id)
      if (index === -1) return [order, ...list]
      const next = [...list]
      next[index] = order
      return next
    })
  }, [])

  const reset = useCallback(() => setOrders(seedOrders()), [])

  return { orders, upsert, reset }
}
