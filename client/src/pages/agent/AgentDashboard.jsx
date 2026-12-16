import { Link } from 'react-router'
import api from '../../services/api'
import { useAuth } from '../../hooks/useAuth'
import { useApi } from '../../hooks/useApi'
import { Card, PageHeader } from '../../components/Card'
import StatCard from '../../components/StatCard'
import TicketTable from '../../components/TicketTable'
import { LoadingState, ErrorState, EmptyState } from '../../components/States'
import { formatMinutes } from '../../utils/format'
import AvailabilityToggle from './AvailabilityToggle'

export default function AgentDashboard() {
  const { user } = useAuth()
  const { data, error, loading, reload, setData } = useApi(async () => {
    const [overview, workload, queue] = await Promise.all([
      api.get('/analytics/overview'),
      api.get(`/agents/${user._id}/workload`),
      api.get('/agents/me/tickets', { params: { sort: 'firstResponseDeadline', status: 'ASSIGNED', limit: 5 } }),
    ])
    return { overview, workload, queue: queue.items }
  }, [user._id])

  return (
    <>
      <PageHeader
        title="Agent dashboard"
        description="Your queue, SLA risk and availability."
        actions={
          data ? (
            <AvailabilityToggle
              agentId={user._id}
              value={data.workload.agent.availabilityStatus}
              onChange={(availabilityStatus) => setData((d) => ({ ...d, workload: { ...d.workload, agent: { ...d.workload.agent, availabilityStatus } } }))}
            />
          ) : null
        }
      />
      {loading && !data ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard label="Active tickets" value={data.workload.active} to="/agent/tickets" tone="accent" />
            <StatCard label="Overdue" value={data.overview.overdue} tone={data.overview.overdue ? 'danger' : 'default'} to="/agent/tickets?sort=firstResponseDeadline" />
            <StatCard label="Needs attention" value={data.overview.needsAttention} tone={data.overview.needsAttention ? 'warning' : 'default'} />
            <StatCard label="Resolved (7 days)" value={data.workload.resolvedLast7Days} tone="success" />
          </div>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard label="New (not started)" value={data.workload.byStatus?.ASSIGNED ?? 0} to="/agent/tickets?status=ASSIGNED" />
            <StatCard label="In progress" value={data.workload.byStatus?.IN_PROGRESS ?? 0} to="/agent/tickets?status=IN_PROGRESS" />
            <StatCard label="Avg first response" value={formatMinutes(data.overview.avgFirstResponseMinutes)} />
            <StatCard label="Avg resolution" value={formatMinutes(data.overview.avgResolutionMinutes)} />
          </div>
          <Card
            title="Not started yet"
            description="Assigned tickets ordered by first response deadline."
            actions={<Link to="/agent/tickets?sort=firstResponseDeadline" className="text-sm font-medium text-indigo-700 hover:underline">Open queue</Link>}
            bodyClassName=""
          >
            {data.queue.length ? (
              <TicketTable tickets={data.queue} basePath="/agent/tickets" showAttention />
            ) : (
              <EmptyState title="All caught up" message="You have no assigned tickets waiting to be started." />
            )}
          </Card>
        </div>
      )}
    </>
  )
}
