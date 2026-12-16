import { useState } from 'react'
import api from '../../services/api'
import { useApi } from '../../hooks/useApi'
import { Card, PageHeader } from '../../components/Card'
import Button from '../../components/Button'
import { PriorityBadge, Tag } from '../../components/Badges'
import { LoadingState, ErrorState } from '../../components/States'
import { formatDateTime, formatMinutes } from '../../utils/format'
import { fieldErrorsOf } from '../../utils/errors'

const MAX_FIRST = 10080
const MAX_RESOLUTION = 129600

function localProblems(first, resolution) {
  const out = {}
  const f = Number(first)
  const r = Number(resolution)
  if (!Number.isInteger(f) || f < 1 || f > MAX_FIRST) out.firstResponseMinutes = `Whole number from 1 to ${MAX_FIRST}`
  if (!Number.isInteger(r) || r < 1 || r > MAX_RESOLUTION) out.resolutionMinutes = `Whole number from 1 to ${MAX_RESOLUTION}`
  else if (!out.firstResponseMinutes && r < f) out.resolutionMinutes = 'Must be at least the first response target'
  return out
}

function SlaRow({ row, onSaved }) {
  const [first, setFirst] = useState(String(row.firstResponseMinutes))
  const [resolution, setResolution] = useState(String(row.resolutionMinutes))
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const local = localProblems(first, resolution)
  const server = fieldErrorsOf(error)
  const dirty = Number(first) !== row.firstResponseMinutes || Number(resolution) !== row.resolutionMinutes

  async function save() {
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      const updated = await api.put(`/sla-configurations/${row.priority}`, {
        firstResponseMinutes: Number(first),
        resolutionMinutes: Number(resolution),
      })
      setSaved(true)
      onSaved(updated)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const input = (value, setValue, max, problem, label) => (
    <div>
      <label className="sr-only" htmlFor={`${row.priority}-${label}`}>
        {label} for {row.priority}
      </label>
      <input
        id={`${row.priority}-${label}`}
        type="number"
        min={1}
        max={max}
        step={1}
        value={value}
        onChange={(e) => {
          setValue(e.target.value)
          setSaved(false)
        }}
        aria-invalid={problem ? 'true' : undefined}
        className={`w-28 rounded-md border-0 px-2.5 py-1.5 text-sm tabular-nums shadow-xs ring-1 ring-inset focus:ring-2 focus:ring-indigo-600 ${problem ? 'ring-red-400' : 'ring-slate-300'}`}
      />
      <p className={`mt-1 text-xs ${problem ? 'text-red-700' : 'text-slate-500'}`}>{problem || formatMinutes(value)}</p>
    </div>
  )

  return (
    <tr className="align-top">
      <td className="px-4 py-3">
        <PriorityBadge priority={row.priority} />
      </td>
      <td className="px-4 py-3">{input(first, setFirst, MAX_FIRST, local.firstResponseMinutes ?? server.firstResponseMinutes, 'First response minutes')}</td>
      <td className="px-4 py-3">{input(resolution, setResolution, MAX_RESOLUTION, local.resolutionMinutes ?? server.resolutionMinutes, 'Resolution minutes')}</td>
      <td className="px-4 py-3 text-xs text-slate-600">
        {row.source === 'database' ? <Tag tone="indigo">Custom</Tag> : <Tag>Default</Tag>}
        {row.updatedAt ? <p className="mt-1">{formatDateTime(row.updatedAt)}</p> : null}
      </td>
      <td className="px-4 py-3 text-right">
        <Button size="sm" onClick={save} loading={saving} disabled={!dirty || Object.keys(local).length > 0}>
          Save
        </Button>
        {saved ? <p className="mt-1 text-xs text-emerald-700">Saved</p> : null}
        {error && !Object.keys(server).length ? <p role="alert" className="mt-1 text-xs text-red-700">{error.message}</p> : null}
      </td>
    </tr>
  )
}

export default function SlaConfigPage() {
  const { data, error, loading, reload, setData } = useApi(() => api.get('/sla-configurations'), [])

  return (
    <>
      <PageHeader title="SLA configuration" description="First response and resolution targets per priority, in minutes." />
      <div className="mb-4 rounded-md bg-sky-50 px-4 py-3 text-sm text-sky-900 ring-1 ring-inset ring-sky-200">
        Changes apply to new tickets only. Existing tickets keep the deadlines they were created with.
      </div>
      <Card bodyClassName="">
        {loading && !data ? (
          <LoadingState />
        ) : error ? (
          <div className="p-4">
            <ErrorState error={error} onRetry={reload} />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <th scope="col" className="px-4 py-3">Priority</th>
                  <th scope="col" className="px-4 py-3">First response (min)</th>
                  <th scope="col" className="px-4 py-3">Resolution (min)</th>
                  <th scope="col" className="px-4 py-3">Source</th>
                  <th scope="col" className="px-4 py-3 text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {data.map((row) => (
                  <SlaRow
                    key={row.priority}
                    row={row}
                    onSaved={(updated) => setData((rows) => rows.map((r) => (r.priority === updated.priority ? { ...r, ...updated } : r)))}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}
