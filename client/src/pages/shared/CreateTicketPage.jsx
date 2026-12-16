import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import api from '../../services/api'
import { useAuth } from '../../hooks/useAuth'
import { useApi } from '../../hooks/useApi'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { Card, PageHeader } from '../../components/Card'
import { TextInput, TextArea, SelectInput, FormError } from '../../components/FormFields'
import Button from '../../components/Button'
import { PriorityBadge, Tag } from '../../components/Badges'
import { CATEGORIES, PRIORITIES, TICKET_BASE } from '../../utils/constants'
import { formatAmount, labelize } from '../../utils/format'
import { fieldErrorsOf } from '../../utils/errors'

const PREVIEW_DELAY_MS = 600

// Calls POST /tickets/classify-preview 600 ms after the user stops typing, only when both the
// title and the description have text. Stale responses are dropped.
function useClassificationPreview(title, description) {
  // Debounce a string, not an object: a new object every render would restart the timer forever.
  const key = useDebouncedValue(JSON.stringify([title.trim(), description.trim()]), PREVIEW_DELAY_MS)
  const [result, setResult] = useState({ key: null, data: null, error: null })
  const [inputTitle, inputDescription] = JSON.parse(key)
  const enabled = Boolean(inputTitle && inputDescription)

  useEffect(() => {
    if (!enabled) return undefined
    let cancelled = false
    api
      .post('/tickets/classify-preview', { title: inputTitle.slice(0, 150), description: inputDescription.slice(0, 5000) })
      .then((data) => {
        if (!cancelled) setResult({ key, data, error: null })
      })
      .catch((error) => {
        if (!cancelled) setResult({ key, data: null, error })
      })
    return () => {
      cancelled = true
    }
  }, [key, enabled, inputTitle, inputDescription])

  if (!enabled) return { data: null, loading: false, error: null }
  const fresh = result.key === key
  // While a new request runs, keep showing the previous suggestion.
  return { data: result.data, loading: !fresh, error: fresh ? result.error : null }
}

function CustomerPicker({ value, onChange, error }) {
  const [q, setQ] = useState('')
  const search = useDebouncedValue(q.trim(), 300)
  const customers = useApi(
    () => api.get('/users', { params: { role: 'CUSTOMER', isActive: true, limit: 100, ...(search ? { q: search } : {}) } }),
    [search],
  )
  const items = customers.data?.items ?? []
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <TextInput label="Find customer" type="search" placeholder="Name or email" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} />
      <SelectInput
        label="Customer"
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        error={error ?? (customers.error ? customers.error.message : undefined)}
        placeholder={customers.loading ? 'Loading customers…' : items.length ? 'Select a customer' : 'No active customers found'}
        options={items.map((c) => ({ value: c._id, label: `${c.name} (${c.email})` }))}
      />
    </div>
  )
}

// Optional: which of the customer's orders this is about. Customers see their own orders; an
// admin sees the selected customer's orders.
function OrderPicker({ customerId, isAdmin, value, onChange, error }) {
  const enabled = !isAdmin || Boolean(customerId)
  const orders = useApi(
    () => (enabled ? api.get('/orders', { params: isAdmin ? { customerId } : {} }) : Promise.resolve([])),
    [enabled, isAdmin, customerId],
  )
  const items = orders.data ?? []
  let placeholder = 'Not about a specific order'
  if (!enabled) placeholder = 'Select a customer first'
  else if (orders.loading) placeholder = 'Loading orders…'
  return (
    <SelectInput
      label="Related order"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={!enabled}
      error={error ?? (orders.error ? orders.error.message : undefined)}
      placeholder={placeholder}
      options={items.map((o) => ({
        value: o._id,
        label: `${o.orderNumber} · ${o.items?.[0]?.name ?? 'Order'}${o.items?.length > 1 ? ` +${o.items.length - 1}` : ''} · ${formatAmount(o.totalAmount, o.currency)}`,
      }))}
      hint="Optional. Lets the agent see payment and delivery details straight away."
    />
  )
}

function PreviewPanel({ preview, category, onUse, isAdmin }) {
  if (preview.loading && !preview.data) {
    return <p className="text-sm text-slate-500">Analysing your description…</p>
  }
  if (preview.error) {
    return <p className="text-sm text-slate-500">Category suggestion unavailable: {preview.error.message}</p>
  }
  if (!preview.data) {
    return <p className="text-sm text-slate-500">Enter a title and description to get a suggested category.</p>
  }
  const { suggestedCategory, lowConfidence } = preview.data
  const alreadyUsed = category === suggestedCategory
  return (
    <div className="space-y-3" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-slate-800">
          Suggested category: <strong>{labelize(suggestedCategory)}</strong>
        </p>
        {lowConfidence ? <Tag tone="amber">Low confidence</Tag> : null}
        {preview.loading ? <span className="text-xs text-slate-500">updating…</span> : null}
      </div>
      {alreadyUsed ? (
        <p className="text-xs text-emerald-700">Using the suggested category.</p>
      ) : (
        <Button size="sm" variant="secondary" onClick={() => onUse(suggestedCategory)}>
          Use suggestion
        </Button>
      )}
      {isAdmin && preview.data.suggestedPriority ? (
        <div className="space-y-1 border-t border-slate-200 pt-3 text-sm">
          <p className="flex items-center gap-2 text-slate-800">
            Suggested priority: <PriorityBadge priority={preview.data.suggestedPriority} />
          </p>
          {preview.data.priorityReason ? <p className="text-xs text-slate-600">{preview.data.priorityReason}</p> : null}
        </div>
      ) : null}
    </div>
  )
}

export default function CreateTicketPage() {
  const { user } = useAuth()
  const isAdmin = user.role === 'ADMIN'
  const navigate = useNavigate()
  const [form, setForm] = useState({ title: '', description: '', category: '', priority: '', customerId: '', orderId: '' })
  const [error, setError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const preview = useClassificationPreview(form.title, form.description)
  const fieldErrors = fieldErrorsOf(error)
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })

  async function handleSubmit(e) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    const body = { title: form.title.trim(), description: form.description.trim() }
    if (form.category) body.category = form.category
    if (form.orderId) body.orderId = form.orderId
    if (isAdmin) {
      body.customerId = form.customerId
      if (form.priority) body.priority = form.priority
    }
    try {
      const ticket = await api.post('/tickets', body)
      navigate(`${TICKET_BASE[user.role]}/${ticket.ticketId}`, { state: { created: true } })
    } catch (err) {
      setError(err)
      setSubmitting(false)
    }
  }

  return (
    <>
      <PageHeader
        title={isAdmin ? 'Create ticket for a customer' : 'Create a ticket'}
        description={
          isAdmin
            ? 'The ticket is classified, prioritised and auto-assigned like a customer ticket.'
            : 'Describe the problem. We classify it, set its priority and route it to the right agent.'
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            <FormError error={error} shownFields={['title', 'description', 'category', 'priority', 'customerId', 'orderId']} />
            {isAdmin ? <CustomerPicker value={form.customerId} onChange={(customerId) => setForm({ ...form, customerId, orderId: '' })} error={fieldErrors.customerId} /> : null}
            <TextInput label="Title" required maxLength={150} value={form.title} onChange={set('title')} error={fieldErrors.title} hint={`${form.title.length}/150`} placeholder="Short summary of the issue" />
            <TextArea
              label="Description"
              required
              rows={7}
              maxLength={5000}
              value={form.description}
              onChange={set('description')}
              error={fieldErrors.description}
              hint={`${form.description.length}/5000 · Include order numbers, error messages and what you already tried.`}
            />
            <OrderPicker
              customerId={form.customerId}
              isAdmin={isAdmin}
              value={form.orderId}
              onChange={(orderId) => setForm({ ...form, orderId })}
              error={fieldErrors.orderId}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectInput
                label="Category"
                value={form.category}
                onChange={set('category')}
                error={fieldErrors.category}
                placeholder="Let ResolveIQ decide"
                options={CATEGORIES.map((c) => ({ value: c, label: labelize(c) }))}
                hint="Optional. Leave blank to use the suggested category."
              />
              {isAdmin ? (
                <SelectInput
                  label="Priority"
                  value={form.priority}
                  onChange={set('priority')}
                  error={fieldErrors.priority}
                  placeholder="Use suggested priority"
                  options={PRIORITIES.map((p) => ({ value: p, label: labelize(p) }))}
                  hint="Optional override. Sets the SLA."
                />
              ) : null}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => navigate(-1)}>
                Cancel
              </Button>
              <Button type="submit" loading={submitting} disabled={!form.title.trim() || !form.description.trim() || (isAdmin && !form.customerId)}>
                Submit ticket
              </Button>
            </div>
          </form>
        </Card>
        <Card title="Smart suggestion" description="Updates as you type.">
          <PreviewPanel preview={preview} category={form.category} isAdmin={isAdmin} onUse={(category) => setForm((f) => ({ ...f, category }))} />
        </Card>
      </div>
    </>
  )
}
