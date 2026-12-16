import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import api from '../../services/api'
import { useApi } from '../../hooks/useApi'
import { Card, PageHeader } from '../../components/Card'
import StatCard from '../../components/StatCard'
import Button from '../../components/Button'
import { PriorityBadge, AvailabilityBadge, Tag } from '../../components/Badges'
import { TextInput } from '../../components/FormFields'
import { LoadingState, ErrorState, EmptyState } from '../../components/States'
import { formatMinutes, formatPercent, labelize } from '../../utils/format'
import { CHANNEL_LABELS } from '../../utils/constants'

const PRIORITY_COLORS = { CRITICAL: '#dc2626', HIGH: '#ea580c', MEDIUM: '#0284c7', LOW: '#64748b' }
const ACCENT = '#4f46e5'
const SLA_COLORS = { met: '#059669', breached: '#dc2626', pending: '#94a3b8' }

async function loadAnalytics(range) {
  const params = Object.fromEntries(Object.entries(range).filter(([, v]) => v))
  const [overview, byCategory, byPriority, byChannel, agents, sla] = await Promise.all([
    api.get('/analytics/overview', { params }),
    api.get('/analytics/tickets-by-category', { params }),
    api.get('/analytics/tickets-by-priority', { params }),
    api.get('/analytics/tickets-by-channel', { params }),
    api.get('/analytics/agent-performance', { params }),
    api.get('/analytics/sla-performance', { params }),
  ])
  return { overview, byCategory, byPriority, byChannel, agents, sla }
}

function ChartBox({ children, label }) {
  return (
    <div className="h-64 w-full" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </div>
  )
}

function SlaTable({ title, rows, field }) {
  return (
    <div className="overflow-x-auto">
      <h3 className="mb-2 text-sm font-semibold text-slate-800">{title}</h3>
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <thead>
          <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
            <th scope="col" className="py-2 pr-3">Priority</th>
            <th scope="col" className="py-2 pr-3 text-right">Met</th>
            <th scope="col" className="py-2 pr-3 text-right">Breached</th>
            <th scope="col" className="py-2 pr-3 text-right">Pending</th>
            <th scope="col" className="py-2 text-right">Met %</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.priority ?? 'overall'} className={r.priority ? '' : 'font-semibold'}>
              <td className="py-2 pr-3">{r.priority ? <PriorityBadge priority={r.priority} /> : 'All priorities'}</td>
              <td className="py-2 pr-3 text-right tabular-nums text-emerald-700">{r[field].met}</td>
              <td className="py-2 pr-3 text-right tabular-nums text-red-700">{r[field].breached}</td>
              <td className="py-2 pr-3 text-right tabular-nums text-slate-600">{r[field].pending}</td>
              <td className="py-2 text-right tabular-nums">{formatPercent(r[field].metPercent)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function AnalyticsPage() {
  const [draft, setDraft] = useState({ from: '', to: '' })
  const [range, setRange] = useState({ from: '', to: '' })
  const { data, error, loading, reload } = useApi(() => loadAnalytics(range), [range.from, range.to])
  const rangeInvalid = draft.from && draft.to && draft.from > draft.to

  const slaChart = data
    ? data.sla.byPriority.map((r) => ({
        priority: labelize(r.priority),
        Met: r.resolution.met,
        Breached: r.resolution.breached,
        Pending: r.resolution.pending,
      }))
    : []

  return (
    <>
      <PageHeader title="Analytics" description="Ticket volume, SLA compliance and agent performance." />
      <Card className="mb-6">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (!rangeInvalid) setRange(draft)
          }}
        >
          <TextInput label="From" type="date" value={draft.from} max={draft.to || undefined} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
          <TextInput label="To" type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => setDraft({ ...draft, to: e.target.value })} error={rangeInvalid ? 'Must be on or after From' : undefined} />
          <Button type="submit" disabled={rangeInvalid}>
            Apply
          </Button>
          {range.from || range.to ? (
            <Button
              variant="ghost"
              onClick={() => {
                setDraft({ from: '', to: '' })
                setRange({ from: '', to: '' })
              }}
            >
              Clear dates
            </Button>
          ) : null}
          <p className="w-full text-xs text-slate-500 sm:w-auto">Filters on ticket creation date. Leave empty for all time.</p>
        </form>
      </Card>

      {loading && !data ? (
        <LoadingState label="Crunching numbers…" />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <div className={`space-y-6 ${loading ? 'opacity-60' : ''}`}>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
            <StatCard label="Total" value={data.overview.total} tone="accent" />
            <StatCard label="Open" value={data.overview.open} />
            <StatCard label="In progress" value={data.overview.inProgress} />
            <StatCard label="Resolved" value={data.overview.resolved} tone="success" />
            <StatCard label="Closed" value={data.overview.closed} />
            <StatCard label="Overdue" value={data.overview.overdue} tone={data.overview.overdue ? 'danger' : 'default'} to="/admin/tickets?view=overdue" />
            <StatCard label="Needs attention" value={data.overview.needsAttention} tone={data.overview.needsAttention ? 'warning' : 'default'} to="/admin/tickets?view=attention" />
            <StatCard label="Active" value={data.overview.active} />
            <StatCard label="Avg first response" value={formatMinutes(data.overview.avgFirstResponseMinutes)} />
            <StatCard label="Avg resolution" value={formatMinutes(data.overview.avgResolutionMinutes)} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2 2xl:grid-cols-3">
            <Card title="Tickets by category">
              <ChartBox label={`Tickets by category: ${data.byCategory.map((r) => `${labelize(r.category)} ${r.count}`).join(', ')}`}>
                <BarChart data={data.byCategory.map((r) => ({ name: labelize(r.category), count: r.count }))} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} interval={0} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip cursor={{ fill: '#eef2ff' }} />
                  <Bar dataKey="count" name="Tickets" fill={ACCENT} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartBox>
            </Card>
            <Card title="Tickets by priority">
              <ChartBox label={`Tickets by priority: ${data.byPriority.map((r) => `${labelize(r.priority)} ${r.count}`).join(', ')}`}>
                <BarChart data={data.byPriority.map((r) => ({ name: labelize(r.priority), key: r.priority, count: r.count }))} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip cursor={{ fill: '#f1f5f9' }} />
                  <Bar dataKey="count" name="Tickets" radius={[4, 4, 0, 0]}>
                    {data.byPriority.map((r) => (
                      <Cell key={r.priority} fill={PRIORITY_COLORS[r.priority]} />
                    ))}
                  </Bar>
                </BarChart>
              </ChartBox>
            </Card>
            <Card title="Tickets by channel" description="Proactive = opened by ResolveIQ itself when an order problem was detected, before the customer complained.">
              <ChartBox label={`Tickets by channel: ${data.byChannel.map((r) => `${CHANNEL_LABELS[r.channel]} ${r.count}`).join(', ')}`}>
                <BarChart data={data.byChannel.map((r) => ({ name: CHANNEL_LABELS[r.channel], count: r.count }))} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip cursor={{ fill: '#ecfeff' }} />
                  <Bar dataKey="count" name="Tickets" fill="#0891b2" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartBox>
            </Card>
          </div>

          <Card title="SLA performance" description="Met = achieved by the deadline. Breached = achieved late, or still open past the deadline. Pending = still open, deadline not reached.">
            <div className="grid gap-6 xl:grid-cols-3">
              <div className="xl:col-span-1">
                <h3 className="mb-2 text-sm font-semibold text-slate-800">Resolution targets by priority</h3>
                <ChartBox label="Resolution SLA met, breached and pending per priority">
                  <BarChart data={slaChart} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="priority" tick={{ fontSize: 12, fill: '#475569' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                    <Tooltip cursor={{ fill: '#f1f5f9' }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="Met" stackId="sla" fill={SLA_COLORS.met} />
                    <Bar dataKey="Breached" stackId="sla" fill={SLA_COLORS.breached} />
                    <Bar dataKey="Pending" stackId="sla" fill={SLA_COLORS.pending} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ChartBox>
              </div>
              <div className="space-y-6 xl:col-span-2">
                <SlaTable title="First response" rows={[...data.sla.byPriority, data.sla.overall]} field="firstResponse" />
                <SlaTable title="Resolution" rows={[...data.sla.byPriority, data.sla.overall]} field="resolution" />
              </div>
            </div>
          </Card>

          <Card title="Agent performance" bodyClassName="">
            {data.agents.length === 0 ? (
              <EmptyState title="No agents yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50">
                    <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <th scope="col" className="px-4 py-3">Agent</th>
                      <th scope="col" className="px-4 py-3 text-right">Assigned</th>
                      <th scope="col" className="px-4 py-3 text-right">Active</th>
                      <th scope="col" className="px-4 py-3 text-right">Resolved</th>
                      <th scope="col" className="px-4 py-3 text-right">Overdue</th>
                      <th scope="col" className="px-4 py-3 text-right">Avg first response</th>
                      <th scope="col" className="px-4 py-3 text-right">Avg resolution</th>
                      <th scope="col" className="px-4 py-3 text-right">Response SLA met</th>
                      <th scope="col" className="px-4 py-3 text-right">Resolution SLA met</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {data.agents.map((r) => (
                      <tr key={r.agent._id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{r.agent.name}</p>
                          <div className="mt-1 flex items-center gap-1.5">
                            <AvailabilityBadge availability={r.agent.availabilityStatus} />
                            {!r.agent.isActive ? <Tag tone="red">Inactive</Tag> : null}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{r.assigned}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{r.active}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{r.resolved}</td>
                        <td className={`px-4 py-3 text-right tabular-nums ${r.overdue ? 'font-semibold text-red-700' : ''}`}>{r.overdue}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatMinutes(r.avgFirstResponseMinutes)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatMinutes(r.avgResolutionMinutes)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatPercent(r.firstResponseSlaMetPercent)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatPercent(r.resolutionSlaMetPercent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </>
  )
}
