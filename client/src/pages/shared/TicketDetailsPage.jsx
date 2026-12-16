import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import api from '../../services/api'
import { useAuth } from '../../hooks/useAuth'
import { useApi } from '../../hooks/useApi'
import { Card } from '../../components/Card'
import { ChannelBadge, PriorityBadge, StatusBadge, Tag } from '../../components/Badges'
import { LoadingState, ErrorState } from '../../components/States'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/ConfirmDialog'
import { TextInput, TextArea, FormError } from '../../components/FormFields'
import Icon from '../../components/Icon'
import SlaPanel from '../../components/ticket/SlaPanel'
import Conversation from '../../components/ticket/Conversation'
import ActivityTimeline from '../../components/ticket/ActivityTimeline'
import StatusActions from '../../components/ticket/StatusActions'
import StaffControls from '../../components/ticket/StaffControls'
import AssignmentPanel from '../../components/ticket/AssignmentPanel'
import OrderPanel from '../../components/ticket/OrderPanel'
import { TICKET_BASE } from '../../utils/constants'
import { formatDateTime, labelize } from '../../utils/format'
import { fieldErrorsOf } from '../../utils/errors'

function EditTicketForm({ ticket, onCancel, onSaved }) {
  const [form, setForm] = useState({ title: ticket.title, description: ticket.description })
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  async function submit(e) {
    e.preventDefault()
    const body = {}
    if (form.title.trim() !== ticket.title) body.title = form.title.trim()
    if (form.description.trim() !== ticket.description) body.description = form.description.trim()
    if (!Object.keys(body).length) return onCancel()
    setSaving(true)
    setError(null)
    try {
      await api.patch(`/tickets/${ticket.ticketId}`, body)
      await onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  const fe = fieldErrorsOf(error)
  return (
    <form onSubmit={submit} className="space-y-4">
      <FormError error={error} shownFields={['title', 'description']} />
      <TextInput label="Title" required maxLength={150} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} error={fe.title} />
      <TextArea label="Description" required rows={7} maxLength={5000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} error={fe.description} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving} disabled={!form.title.trim() || !form.description.trim()}>
          Save changes
        </Button>
      </div>
    </form>
  )
}

function PersonLine({ label, person, empty }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-slate-900">
        {person ? (
          <>
            {person.name}
            {person.email ? <span className="block text-xs text-slate-500">{person.email}</span> : null}
          </>
        ) : (
          <span className="text-slate-500">{empty}</span>
        )}
      </dd>
    </div>
  )
}

export default function TicketDetailsPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const role = user.role
  const isStaff = role === 'AGENT' || role === 'ADMIN'
  const isAdmin = role === 'ADMIN'
  const listPath = TICKET_BASE[role]

  const [editing, setEditing] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(null)
  const [justCreated, setJustCreated] = useState(Boolean(location.state?.created))

  const { data, error, loading, reload } = useApi(async () => {
    const [ticket, comments, activity] = await Promise.all([
      api.get(`/tickets/${id}`),
      api.get(`/tickets/${id}/comments`),
      api.get(`/tickets/${id}/activity`),
    ])
    return { ticket, comments, activity }
  }, [id])

  const agents = useApi(() => (isAdmin ? api.get('/agents') : Promise.resolve([])), [isAdmin])

  // After a change, refresh everything in the background (no full-page spinner).
  const refresh = async () => {
    await Promise.all([reload({ silent: true }), isAdmin ? agents.reload({ silent: true }) : null])
  }

  if (loading && !data) return <LoadingState label="Loading ticket…" />
  if (error && !data) {
    return (
      <ErrorState
        error={error}
        title={error.status === 404 ? 'Ticket not found' : 'Could not load this ticket'}
        onRetry={error.status === 404 ? undefined : reload}
      />
    )
  }

  const { ticket, comments, activity } = data
  const customer = typeof ticket.customerId === 'object' ? ticket.customerId : null
  const agent = typeof ticket.assignedAgentId === 'object' ? ticket.assignedAgentId : null
  const canEdit = role === 'CUSTOMER' && ticket.status === 'OPEN'
  const canDelete = isAdmin || (role === 'CUSTOMER' && ticket.status === 'OPEN' && !ticket.assignedAgentId)

  async function handleDelete() {
    setDeleting(true)
    setDeleteError(null)
    try {
      await api.delete(`/tickets/${ticket.ticketId}`)
      navigate(listPath, { replace: true })
    } catch (err) {
      setDeleteError(err)
      setDeleting(false)
    }
  }

  return (
    <>
      <nav className="mb-4 text-sm" aria-label="Breadcrumb">
        <Link to={listPath} className="inline-flex items-center gap-1 text-slate-600 hover:text-indigo-700">
          <Icon name="chevronLeft" className="h-4 w-4" />
          Back to tickets
        </Link>
      </nav>

      {justCreated ? (
        <div role="status" className="mb-4 flex items-start justify-between gap-3 rounded-md bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-inset ring-emerald-200">
          <p>
            Ticket {ticket.ticketId} created. {agent ? `It has been assigned to ${agent.name}.` : 'It is waiting for an available agent.'}
          </p>
          <button type="button" onClick={() => setJustCreated(false)} aria-label="Dismiss" className="text-emerald-800 hover:text-emerald-950">
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold text-indigo-700">{ticket.ticketId}</p>
          <h1 className="mt-1 break-words text-xl font-semibold text-slate-900 sm:text-2xl">{ticket.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusBadge status={ticket.status} />
            <PriorityBadge priority={ticket.priority} />
            <Tag>{labelize(ticket.category)}</Tag>
            <ChannelBadge channel={ticket.channel} />
            {isStaff && ticket.needsAttention ? <Tag tone="amber">Needs attention</Tag> : null}
            {ticket.sla?.isFirstResponseOverdue || ticket.sla?.isResolutionOverdue ? <Tag tone="red">SLA overdue</Tag> : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && !editing ? (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Edit ticket
            </Button>
          ) : null}
          {canDelete ? (
            <Button variant="danger" onClick={() => setDeleteOpen(true)}>
              Delete ticket
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card title="Description">
            {editing ? (
              <EditTicketForm
                ticket={ticket}
                onCancel={() => setEditing(false)}
                onSaved={async () => {
                  setEditing(false)
                  await refresh()
                }}
              />
            ) : (
              <>
                <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">{ticket.description}</p>
                {role === 'CUSTOMER' && ticket.status === 'OPEN' ? (
                  <p className="mt-3 text-xs text-slate-500">You can edit the title and description while the ticket is open.</p>
                ) : null}
              </>
            )}
          </Card>
          <Conversation ticket={ticket} comments={comments} isStaff={isStaff} currentUserId={user._id} onPosted={refresh} />
          <ActivityTimeline activity={activity} isStaff={isStaff} />
        </div>

        <div className="space-y-6">
          <StatusActions ticket={ticket} onChanged={refresh} />
          <Card title="Details">
            <dl className="grid grid-cols-2 gap-4">
              {isStaff ? <PersonLine label="Customer" person={customer} empty="Unknown" /> : null}
              <PersonLine label="Assigned agent" person={agent} empty="Not assigned yet" />
              <div>
                <dt className="text-xs text-slate-500">Created</dt>
                <dd className="mt-0.5 text-sm text-slate-900">{formatDateTime(ticket.createdAt)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Last updated</dt>
                <dd className="mt-0.5 text-sm text-slate-900">{formatDateTime(ticket.updatedAt)}</dd>
              </div>
            </dl>
          </Card>
          <OrderPanel order={ticket.orderId} />
          <SlaPanel ticket={ticket} />
          {isStaff ? <StaffControls ticket={ticket} onChanged={refresh} /> : null}
          {isAdmin ? <AssignmentPanel ticket={ticket} agents={agents.data ?? []} onChanged={refresh} /> : null}
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete this ticket?"
        message={`${ticket.ticketId} and its conversation will be permanently deleted. This cannot be undone.`}
        confirmLabel="Delete ticket"
        tone="danger"
        loading={deleting}
        error={deleteError}
        onConfirm={handleDelete}
        onCancel={() => {
          setDeleteOpen(false)
          setDeleteError(null)
        }}
      />
    </>
  )
}
