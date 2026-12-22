import { ORDER_STATUS_LABEL } from '../data/orders'
import type { OrderStatus } from '../data/types'

const TONE: Record<OrderStatus, string> = { pending: 'low', processing: 'proc', paid: 'ok', cancelled: 'muted' }

export default function OrderBadge({ status }: { status: OrderStatus }) {
  return <span className={`badge ${TONE[status]}`}>{ORDER_STATUS_LABEL[status]}</span>
}
