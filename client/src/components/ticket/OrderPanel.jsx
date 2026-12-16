import { Card } from '../Card'
import { Tag } from '../Badges'
import { formatAmount, formatDate, formatDateTime, labelize } from '../../utils/format'
import { PAYMENT_METHOD_LABELS } from '../../utils/constants'

const PAYMENT_TONE = { PAID: 'green', PENDING: 'slate', FAILED: 'red', REFUNDED: 'indigo' }
const DELIVERY_TONE = {
  PROCESSING: 'slate',
  SHIPPED: 'indigo',
  OUT_FOR_DELIVERY: 'indigo',
  DELIVERED: 'green',
  DELAYED: 'amber',
  DELIVERY_FAILED: 'red',
  CANCELLED: 'slate',
}

function Row({ label, children }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="text-right text-sm text-slate-900">{children}</dd>
    </div>
  )
}

// The order this ticket is about (populated by GET /tickets/:id). Lets agents answer payment and
// delivery questions without asking the customer for details.
export default function OrderPanel({ order }) {
  if (!order || typeof order !== 'object') return null
  const events = [...(order.trackingEvents ?? [])].reverse()
  return (
    <Card title={`Order ${order.orderNumber}`} description={`Placed ${formatDate(order.createdAt)}`}>
      <dl className="divide-y divide-slate-100">
        <Row label="Amount">{formatAmount(order.totalAmount, order.currency)}</Row>
        <Row label="Payment">
          <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
            {PAYMENT_METHOD_LABELS[order.paymentMethod] ?? labelize(order.paymentMethod)}
            <Tag tone={PAYMENT_TONE[order.paymentStatus]}>{labelize(order.paymentStatus)}</Tag>
          </span>
        </Row>
        {order.paymentReference ? (
          <Row label="Payment ref.">
            <span className="font-mono text-xs">{order.paymentReference}</span>
          </Row>
        ) : null}
        <Row label="Delivery">
          <Tag tone={DELIVERY_TONE[order.deliveryStatus]}>{labelize(order.deliveryStatus)}</Tag>
        </Row>
        {order.courier ? (
          <Row label="Courier">
            {order.courier}
            {order.trackingNumber ? <span className="block font-mono text-xs text-slate-500">{order.trackingNumber}</span> : null}
          </Row>
        ) : null}
        {order.expectedDeliveryAt ? <Row label="Expected by">{formatDate(order.expectedDeliveryAt)}</Row> : null}
      </dl>

      {order.items?.length ? (
        <div className="mt-3 border-t border-slate-200 pt-3">
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">Items</p>
          <ul className="space-y-1 text-sm text-slate-800">
            {order.items.map((item, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span>
                  {item.name}
                  {item.quantity > 1 ? ` × ${item.quantity}` : ''}
                </span>
                <span className="text-slate-600">{formatAmount(item.price * item.quantity, order.currency)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {events.length ? (
        <div className="mt-3 border-t border-slate-200 pt-3">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Tracking</p>
          <ol className="space-y-2.5 border-l border-slate-200 pl-4">
            {events.map((e, i) => (
              <li key={i} className="relative">
                <span className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${i === 0 ? 'bg-indigo-600' : 'bg-slate-300'}`} aria-hidden="true" />
                <p className="text-sm font-medium text-slate-900">{labelize(e.status)}</p>
                <p className="text-xs text-slate-500">
                  {formatDateTime(e.at)}
                  {e.location ? ` · ${e.location}` : ''}
                </p>
                {e.note ? <p className="text-xs text-slate-700">{e.note}</p> : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </Card>
  )
}
