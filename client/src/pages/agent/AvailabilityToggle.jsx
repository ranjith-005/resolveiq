import { useState } from 'react'
import api from '../../services/api'
import { AVAILABILITY } from '../../utils/constants'
import { labelize } from '../../utils/format'

const ACTIVE = {
  AVAILABLE: 'bg-emerald-600 text-white',
  BUSY: 'bg-amber-700 text-white',
  OFFLINE: 'bg-slate-700 text-white',
}

// PATCH /agents/:id/availability. BUSY/OFFLINE agents get no new auto-assignments.
export default function AvailabilityToggle({ agentId, value, onChange }) {
  const [saving, setSaving] = useState(null)
  const [error, setError] = useState(null)

  async function choose(next) {
    if (next === value) return
    setSaving(next)
    setError(null)
    try {
      const agent = await api.patch(`/agents/${agentId}/availability`, { availabilityStatus: next })
      onChange(agent.availabilityStatus)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(null)
    }
  }

  return (
    <div>
      <div role="radiogroup" aria-label="Availability" className="inline-flex rounded-md bg-white p-0.5 ring-1 ring-inset ring-slate-300">
        {AVAILABILITY.map((a) => (
          <button
            key={a}
            type="button"
            role="radio"
            aria-checked={value === a}
            disabled={Boolean(saving)}
            onClick={() => choose(a)}
            className={`rounded px-3 py-1.5 text-sm font-medium transition-colors ${value === a ? ACTIVE[a] : 'text-slate-700 hover:bg-slate-100'} disabled:cursor-wait`}
          >
            {saving === a ? 'Saving…' : labelize(a)}
          </button>
        ))}
      </div>
      {error ? <p role="alert" className="mt-1 text-xs text-red-700">{error.message}</p> : null}
      <p className="mt-1 text-xs text-slate-500">
        {value === 'AVAILABLE' ? 'You receive new tickets automatically.' : 'You will not receive new auto-assigned tickets. Current tickets stay with you.'}
      </p>
    </div>
  )
}
