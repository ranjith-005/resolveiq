import { useState } from 'react'
import api from '../../services/api'
import { Card } from '../Card'
import Button from '../Button'
import ConfirmDialog from '../ConfirmDialog'
import { FormError } from '../FormFields'
import { statusActionLabel } from '../../utils/ticketActions'

const CONFIRM = {
  CLOSED: {
    title: 'Close this ticket?',
    message: 'A closed ticket is final: it cannot be reopened and no more replies can be added.',
    tone: 'danger',
  },
  RESOLVED: {
    title: 'Mark as resolved?',
    message: 'The customer can confirm and close it, or reopen it within 7 days if the problem is not fixed.',
    tone: 'primary',
  },
}

export default function StatusActions({ ticket, onChanged }) {
  const allowed = ticket.allowedStatuses ?? []
  const [pending, setPending] = useState(null)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)

  async function apply(target) {
    setBusy(target)
    setError(null)
    try {
      await api.patch(`/tickets/${ticket.ticketId}`, { status: target })
      setPending(null)
      await onChanged()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card title="Status">
      {allowed.length === 0 ? (
        <p className="text-sm text-slate-600">
          {ticket.status === 'CLOSED'
            ? 'This ticket is closed.'
            : ticket.status === 'OPEN'
              ? 'Waiting to be assigned to an agent.'
              : 'There are no status changes available to you right now.'}
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {allowed.map((target) => (
            <Button
              key={target}
              variant={target === 'CLOSED' ? 'secondary' : 'primary'}
              loading={busy === target && !pending}
              onClick={() => (CONFIRM[target] ? setPending(target) : apply(target))}
            >
              {statusActionLabel(ticket.status, target)}
            </Button>
          ))}
        </div>
      )}
      {error && !pending ? (
        <div className="mt-3">
          <FormError error={error} />
        </div>
      ) : null}
      <ConfirmDialog
        open={Boolean(pending)}
        title={CONFIRM[pending]?.title}
        message={CONFIRM[pending]?.message}
        tone={CONFIRM[pending]?.tone}
        confirmLabel={pending ? statusActionLabel(ticket.status, pending) : 'Confirm'}
        loading={Boolean(busy)}
        error={pending ? error : null}
        onConfirm={() => apply(pending)}
        onCancel={() => {
          setPending(null)
          setError(null)
        }}
      />
    </Card>
  )
}
