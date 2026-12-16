import { useState } from 'react'
import api from '../../services/api'
import { Card } from '../Card'
import Button from '../Button'
import { PriorityBadge, Tag } from '../Badges'
import { SelectInput, FormError, SuccessNote } from '../FormFields'
import { CATEGORIES, PRIORITIES } from '../../utils/constants'
import { labelize } from '../../utils/format'
import { fieldErrorsOf } from '../../utils/errors'

// Agent/admin: change priority and category; shows the system's suggestions and the triage flag.
export default function StaffControls({ ticket, onChanged }) {
  const [form, setForm] = useState({ priority: ticket.priority, category: ticket.category })
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState('')
  const [saving, setSaving] = useState(false)

  // Reset the selects when the ticket itself changes (after a save or a reload).
  const current = `${ticket.priority}|${ticket.category}`
  const [syncedWith, setSyncedWith] = useState(current)
  if (syncedWith !== current) {
    setSyncedWith(current)
    setForm({ priority: ticket.priority, category: ticket.category })
  }

  const changes = {}
  if (form.priority !== ticket.priority) changes.priority = form.priority
  if (form.category !== ticket.category) changes.category = form.category
  const dirty = Object.keys(changes).length > 0

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setSaved('')
    try {
      await api.patch(`/tickets/${ticket.ticketId}`, changes)
      setSaved(changes.priority && !ticket.firstResponseAt ? 'Saved. SLA deadlines were recalculated for the new priority.' : 'Saved.')
      await onChanged()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const fe = fieldErrorsOf(error)
  return (
    <Card title="Triage">
      <div className="space-y-4">
        {ticket.needsAttention ? (
          <div className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
            <p className="font-medium">Needs attention</p>
            <p className="text-xs">See the activity log for the reason. Assigning the ticket clears the flag.</p>
          </div>
        ) : null}
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-slate-500">Suggested category</dt>
            <dd className="mt-0.5 flex items-center gap-1.5 text-slate-900">
              {labelize(ticket.suggestedCategory) || '—'}
              {ticket.suggestedCategory && ticket.suggestedCategory !== ticket.category ? <Tag tone="amber">Overridden</Tag> : null}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Suggested priority</dt>
            <dd className="mt-0.5 flex items-center gap-1.5">
              {ticket.suggestedPriority ? <PriorityBadge priority={ticket.suggestedPriority} /> : '—'}
              {ticket.suggestedPriority && ticket.suggestedPriority !== ticket.priority ? <Tag tone="amber">Overridden</Tag> : null}
            </dd>
          </div>
        </dl>
        <form onSubmit={save} className="space-y-3 border-t border-slate-200 pt-4">
          <FormError error={error} shownFields={['priority', 'category']} />
          <SuccessNote>{saved}</SuccessNote>
          <SelectInput
            label="Priority"
            value={form.priority}
            onChange={(e) => setForm({ ...form, priority: e.target.value })}
            options={PRIORITIES.map((p) => ({ value: p, label: labelize(p) }))}
            error={fe.priority}
            hint={ticket.firstResponseAt ? 'A first response exists, so SLA deadlines will not move.' : 'Changing priority recalculates the SLA deadlines.'}
          />
          <SelectInput
            label="Category"
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            options={CATEGORIES.map((c) => ({ value: c, label: labelize(c) }))}
            error={fe.category}
          />
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={!dirty} loading={saving}>
              Save changes
            </Button>
          </div>
        </form>
      </div>
    </Card>
  )
}
