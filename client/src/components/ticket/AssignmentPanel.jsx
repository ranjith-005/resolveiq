import { useState } from 'react'
import api from '../../services/api'
import { Card } from '../Card'
import Button from '../Button'
import { Tag, AvailabilityBadge } from '../Badges'
import { SelectInput, FormError, SuccessNote } from '../FormFields'
import { idOf } from '../../utils/format'

// Admin only: recommendation (POST /recommend-assignment) and manual assign/reassign (POST /assign).
export default function AssignmentPanel({ ticket, agents, onChanged }) {
  const currentId = idOf(ticket.assignedAgentId)
  const [rec, setRec] = useState(null)
  const [recLoading, setRecLoading] = useState(false)
  const [agentId, setAgentId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState('')

  const closed = ticket.status === 'RESOLVED' || ticket.status === 'CLOSED'

  async function recommend() {
    setRecLoading(true)
    setError(null)
    try {
      setRec(await api.post(`/tickets/${ticket.ticketId}/recommend-assignment`))
    } catch (err) {
      setError(err)
    } finally {
      setRecLoading(false)
    }
  }

  async function assign(id) {
    setBusy(true)
    setError(null)
    setSaved('')
    try {
      const name = agents.find((a) => String(a._id) === String(id))?.name ?? 'the agent'
      await api.post(`/tickets/${ticket.ticketId}/assign`, { agentId: id })
      setSaved(`${currentId ? 'Reassigned' : 'Assigned'} to ${name}.`)
      setAgentId('')
      setRec(null)
      await onChanged()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const options = agents.map((a) => {
    const unusable = !a.isActive || a.availabilityStatus === 'OFFLINE'
    const notes = [a.isActive ? a.availabilityStatus.toLowerCase() : 'inactive', `${a.activeWorkload} active`]
    if (!a.supportedCategories?.includes(ticket.category)) notes.push(`no ${ticket.category.toLowerCase()}`)
    return {
      value: a._id,
      label: `${a.name}${String(a._id) === currentId ? ' (current)' : ''} · ${notes.join(', ')}`,
      disabled: unusable || String(a._id) === currentId,
    }
  })

  const recommendedId = rec?.recommendation?.agent?._id
  return (
    <Card title="Assignment" description={currentId ? 'Reassign to another agent if needed.' : 'This ticket has no agent yet.'}>
      {closed ? (
        <p className="text-sm text-slate-600">Resolved and closed tickets cannot be reassigned.</p>
      ) : (
        <div className="space-y-4">
          <FormError error={error} shownFields={[]} />
          <SuccessNote>{saved}</SuccessNote>
          <Button variant="secondary" onClick={recommend} loading={recLoading} className="w-full">
            Recommend agent
          </Button>

          {rec ? (
            <div className="space-y-3 rounded-md border border-indigo-200 bg-indigo-50/50 p-3">
              {rec.recommendation ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm text-slate-900">
                      Recommended: <strong>{rec.recommendation.agent.name}</strong>
                    </p>
                    <Tag tone="indigo">
                      Score {rec.recommendation.score} · {rec.recommendation.workload} active
                    </Tag>
                  </div>
                  <p className="text-xs text-slate-700">{rec.reason}</p>
                  {String(recommendedId) === currentId ? (
                    <p className="text-xs text-emerald-700">The recommended agent already has this ticket.</p>
                  ) : (
                    <Button size="sm" onClick={() => assign(recommendedId)} loading={busy}>
                      Assign to {rec.recommendation.agent.name}
                    </Button>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-800">No recommendation: {rec.reason}</p>
              )}
              {rec.candidates?.length ? (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-xs">
                    <caption className="sr-only">Eligible agents</caption>
                    <thead>
                      <tr className="text-left text-slate-600">
                        <th scope="col" className="py-1 pr-3 font-semibold">Agent</th>
                        <th scope="col" className="py-1 pr-3 text-right font-semibold">Score</th>
                        <th scope="col" className="py-1 pr-3 text-right font-semibold">Workload</th>
                        <th scope="col" className="py-1 font-semibold">Type</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-indigo-100">
                      {rec.candidates.map((c) => (
                        <tr key={c.agentId}>
                          <td className="py-1 pr-3 text-slate-900">{c.name}</td>
                          <td className="py-1 pr-3 text-right tabular-nums">{c.score}</td>
                          <td className="py-1 pr-3 text-right tabular-nums">{c.workload}</td>
                          <td className="py-1 text-slate-600">{c.specialist ? 'Specialist' : 'Generalist'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          ) : null}

          <form
            className="space-y-2 border-t border-slate-200 pt-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (agentId) assign(agentId)
            }}
          >
            <SelectInput
              label={currentId ? 'Reassign to' : 'Assign to'}
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              placeholder="Choose an agent"
              options={options}
              hint="Inactive and offline agents cannot be selected."
            />
            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={!agentId} loading={busy}>
                {currentId ? 'Reassign' : 'Assign'}
              </Button>
            </div>
          </form>
          {agents.length ? (
            <div className="border-t border-slate-200 pt-3">
            <p className="mb-1.5 text-xs font-medium text-slate-700">Active agents covering this category</p>
            <ul className="space-y-1 text-xs text-slate-600">
              {agents
                .filter((a) => a.isActive && a.supportedCategories?.includes(ticket.category))
                .map((a) => (
                  <li key={a._id} className="flex items-center justify-between gap-2">
                    <span>{a.name}</span>
                    <span className="flex items-center gap-1.5">
                      <AvailabilityBadge availability={a.availabilityStatus} />
                      <span className="tabular-nums">{a.activeWorkload} active</span>
                    </span>
                  </li>
                ))}
            </ul>
            </div>
          ) : null}
        </div>
      )}
    </Card>
  )
}
