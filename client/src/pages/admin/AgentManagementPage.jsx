import { useState } from 'react'
import api from '../../services/api'
import { useAuth } from '../../hooks/useAuth'
import { useApi } from '../../hooks/useApi'
import { Card, PageHeader } from '../../components/Card'
import Button from '../../components/Button'
import Modal from '../../components/Modal'
import { AvailabilityBadge, Tag } from '../../components/Badges'
import { TextInput, SelectInput, CheckboxGroup, FormError, SuccessNote } from '../../components/FormFields'
import { LoadingState, ErrorState, EmptyState } from '../../components/States'
import { AVAILABILITY, CATEGORIES } from '../../utils/constants'
import { labelize } from '../../utils/format'
import { fieldErrorsOf } from '../../utils/errors'
import { passwordProblem } from '../../utils/validation'
import UserStatusAction from './UserStatusAction'

const CATEGORY_OPTIONS = CATEGORIES.map((c) => ({ value: c, label: labelize(c) }))

function CreateAgentModal({ open, onClose, onCreated }) {
  const empty = { name: '', email: '', password: '', supportedCategories: [], availabilityStatus: 'AVAILABLE' }
  const [form, setForm] = useState(empty)
  const [error, setError] = useState(null)
  const [local, setLocal] = useState({})
  const [saving, setSaving] = useState(false)
  const server = fieldErrorsOf(error)

  function close() {
    setForm(empty)
    setError(null)
    setLocal({})
    onClose()
  }

  async function submit(e) {
    e.preventDefault()
    const problems = {}
    if (!form.name.trim()) problems.name = 'Name is required'
    if (!form.email.trim()) problems.email = 'Email is required'
    const pw = passwordProblem(form.password)
    if (pw) problems.password = pw
    if (!form.supportedCategories.length) problems.supportedCategories = 'Pick at least one category'
    setLocal(problems)
    if (Object.keys(problems).length) return
    setSaving(true)
    setError(null)
    try {
      const agent = await api.post('/agents', { ...form, name: form.name.trim(), email: form.email.trim() })
      setForm(empty)
      onCreated(agent)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      title="Add agent"
      onClose={close}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="create-agent-form" loading={saving}>
            Create agent
          </Button>
        </>
      }
    >
      <form id="create-agent-form" onSubmit={submit} className="space-y-4" noValidate>
        <FormError error={error} shownFields={['name', 'email', 'password', 'supportedCategories', 'availabilityStatus']} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput label="Full name" required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={local.name ?? server.name} />
          <TextInput label="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={local.email ?? server.email} />
          <TextInput
            label="Initial password"
            type="password"
            autoComplete="new-password"
            required
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            hint="Share it with the agent; they can change it from their profile."
            error={local.password ?? server.password}
          />
          <SelectInput
            label="Availability"
            value={form.availabilityStatus}
            onChange={(e) => setForm({ ...form, availabilityStatus: e.target.value })}
            options={AVAILABILITY.map((a) => ({ value: a, label: labelize(a) }))}
            error={server.availabilityStatus}
          />
        </div>
        <CheckboxGroup
          legend="Supported categories"
          options={CATEGORY_OPTIONS}
          value={form.supportedCategories}
          onChange={(supportedCategories) => setForm({ ...form, supportedCategories })}
          error={local.supportedCategories ?? server.supportedCategories}
          hint="Tickets in these categories can be auto-assigned to this agent."
        />
      </form>
    </Modal>
  )
}

function EditAgentModal({ agent, onClose, onSaved }) {
  const [name, setName] = useState(agent?.name ?? '')
  const [categories, setCategories] = useState(agent?.supportedCategories ?? [])
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (!categories.length) {
      setError({ message: 'Pick at least one category', errors: [] })
      return
    }
    setSaving(true)
    setError(null)
    try {
      const body = { supportedCategories: categories }
      if (name.trim() && name.trim() !== agent.name) body.name = name.trim()
      onSaved(await api.patch(`/agents/${agent._id}`, body))
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={Boolean(agent)}
      title={`Edit ${agent?.name ?? 'agent'}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="edit-agent-form" loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <form id="edit-agent-form" onSubmit={submit} className="space-y-4">
        <FormError error={error} shownFields={['name']} />
        <TextInput label="Full name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} error={fieldErrorsOf(error).name} />
        <CheckboxGroup legend="Supported categories" options={CATEGORY_OPTIONS} value={categories} onChange={setCategories} />
      </form>
    </Modal>
  )
}

export default function AgentManagementPage() {
  const { user } = useAuth()
  const [filters, setFilters] = useState({ category: '', availability: '', isActive: '' })
  const { data, error, loading, reload } = useApi(
    () => api.get('/agents', { params: Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== '')) }),
    [filters.category, filters.availability, filters.isActive],
  )
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(null)
  const [notice, setNotice] = useState('')

  async function afterChange(message) {
    await reload({ silent: true })
    setNotice(message)
  }

  return (
    <>
      <PageHeader title="Agents" description="Support agents, their categories, availability and current workload." actions={<Button onClick={() => setCreating(true)}>Add agent</Button>} />
      <div className="mb-4">
        <SuccessNote>{notice}</SuccessNote>
      </div>
      <Card bodyClassName="">
        <div className="grid grid-cols-1 gap-3 border-b border-slate-200 p-4 sm:grid-cols-3">
          <SelectInput label="Category" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })} placeholder="All categories" options={CATEGORY_OPTIONS} />
          <SelectInput label="Availability" value={filters.availability} onChange={(e) => setFilters({ ...filters, availability: e.target.value })} placeholder="Any availability" options={AVAILABILITY.map((a) => ({ value: a, label: labelize(a) }))} />
          <SelectInput
            label="Account"
            value={filters.isActive}
            onChange={(e) => setFilters({ ...filters, isActive: e.target.value })}
            placeholder="Active and inactive"
            options={[
              { value: 'true', label: 'Active only' },
              { value: 'false', label: 'Inactive only' },
            ]}
          />
        </div>
        {loading && !data ? (
          <LoadingState />
        ) : error ? (
          <div className="p-4">
            <ErrorState error={error} onRetry={reload} />
          </div>
        ) : data.length === 0 ? (
          <EmptyState title="No agents match" />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <th scope="col" className="px-4 py-3">Agent</th>
                  <th scope="col" className="px-4 py-3">Categories</th>
                  <th scope="col" className="px-4 py-3">Availability</th>
                  <th scope="col" className="px-4 py-3 text-right">Active tickets</th>
                  <th scope="col" className="px-4 py-3">Account</th>
                  <th scope="col" className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {data.map((a) => (
                  <tr key={a._id} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{a.name}</p>
                      <p className="text-xs text-slate-500">{a.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex max-w-xs flex-wrap gap-1">
                        {a.supportedCategories.map((c) => (
                          <Tag key={c}>{labelize(c)}</Tag>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <AvailabilityBadge availability={a.availabilityStatus} />
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{a.activeWorkload}</td>
                    <td className="px-4 py-3">{a.isActive ? <Tag tone="green">Active</Tag> : <Tag tone="red">Inactive</Tag>}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="secondary" onClick={() => setEditing(a)}>
                          Edit
                        </Button>
                        <UserStatusAction
                          user={a}
                          disabled={String(a._id) === String(user._id)}
                          onDone={({ user: updated, flaggedTickets }) =>
                            afterChange(
                              `${updated.name} ${updated.isActive ? 'activated' : 'deactivated'}.${flaggedTickets ? ` ${flaggedTickets} active ticket(s) flagged for reassignment.` : ''}`,
                            )
                          }
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <CreateAgentModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(agent) => {
          setCreating(false)
          afterChange(`Agent ${agent.name} created.`)
        }}
      />
      {editing ? (
        <EditAgentModal
          key={editing._id}
          agent={editing}
          onClose={() => setEditing(null)}
          onSaved={(agent) => {
            setEditing(null)
            afterChange(`${agent.name} updated.`)
          }}
        />
      ) : null}
    </>
  )
}
