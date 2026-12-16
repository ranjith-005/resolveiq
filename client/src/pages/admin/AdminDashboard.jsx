import { Link } from 'react-router'
import api from '../../services/api'
import { useApi } from '../../hooks/useApi'
import { Card, PageHeader } from '../../components/Card'
import StatCard from '../../components/StatCard'
import TicketTable from '../../components/TicketTable'
import { AvailabilityBadge } from '../../components/Badges'
import { LoadingState, ErrorState, EmptyState } from '../../components/States'
import { formatMinutes } from '../../utils/format'

async function loadDashboard() {
  const [overview, agents, unassigned] = await Promise.all([
    api.get('/analytics/overview'),
    api.get('/agents'),
    api.get('/tickets', { params: { status: 'OPEN', sort: 'firstResponseDeadline', limit: 5 } }),
  ])
  return { overview, agents, unassigned: unassigned.items, unassignedTotal: unassigned.total }
}

export default function AdminDashboard() {
  const { data, error, loading, reload } = useApi(loadDashboard, [])
  const agentNames = Object.fromEntries((data?.agents ?? []).map((a) => [String(a._id), a.name]))

  return (
    <>
      <PageHeader
        title="Admin dashboard"
        description="Support operations at a glance."
        actions={
          <Link to="/admin/analytics" className="inline-flex items-center rounded-md px-3 py-2 text-sm font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200 hover:bg-indigo-50">
            Full analytics
          </Link>
        }
      />
      {loading && !data ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard label="Total tickets" value={data.overview.total} to="/admin/tickets" tone="accent" />
            <StatCard label="Overdue" value={data.overview.overdue} tone={data.overview.overdue ? 'danger' : 'default'} to="/admin/tickets?view=overdue" hint="Past a first response or resolution deadline" />
            <StatCard label="Needs attention" value={data.overview.needsAttention} tone={data.overview.needsAttention ? 'warning' : 'default'} to="/admin/tickets?view=attention" hint="Flagged for an administrator" />
            <StatCard label="Active" value={data.overview.active} hint="Assigned, in progress or waiting" />
            <StatCard label="Open" value={data.overview.open} to="/admin/tickets?status=OPEN" hint="Open or assigned, not started" />
            <StatCard label="In progress" value={data.overview.inProgress} to="/admin/tickets?status=IN_PROGRESS" hint="Includes waiting for customer" />
            <StatCard label="Resolved" value={data.overview.resolved} to="/admin/tickets?status=RESOLVED" />
            <StatCard label="Closed" value={data.overview.closed} to="/admin/tickets?status=CLOSED" />
            <StatCard label="Avg first response" value={formatMinutes(data.overview.avgFirstResponseMinutes)} />
            <StatCard label="Avg resolution" value={formatMinutes(data.overview.avgResolutionMinutes)} />
          </div>
          <div className="grid gap-6 xl:grid-cols-3">
            <Card
              className="xl:col-span-2"
              title="Unassigned tickets"
              description={`${data.unassignedTotal} ticket(s) waiting for an agent, earliest deadline first.`}
              actions={<Link to="/admin/tickets?status=OPEN&sort=firstResponseDeadline" className="text-sm font-medium text-indigo-700 hover:underline">View all</Link>}
              bodyClassName=""
            >
              {data.unassigned.length ? (
                <TicketTable tickets={data.unassigned} basePath="/admin/tickets" showAgent agentNames={agentNames} showAttention />
              ) : (
                <EmptyState title="Every ticket has an agent" />
              )}
            </Card>
            <Card title="Agent workload" actions={<Link to="/admin/agents" className="text-sm font-medium text-indigo-700 hover:underline">Manage</Link>}>
              <ul className="divide-y divide-slate-100">
                {data.agents.map((a) => (
                  <li key={a._id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <span className={a.isActive ? 'text-slate-900' : 'text-slate-400 line-through'}>{a.name}</span>
                    <span className="flex items-center gap-2">
                      <AvailabilityBadge availability={a.availabilityStatus} />
                      <span className="w-14 text-right tabular-nums text-slate-700">{a.activeWorkload} active</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      )}
    </>
  )
}
