import api from '../../services/api'
import { useAuth } from '../../hooks/useAuth'
import { useApi } from '../../hooks/useApi'
import { Card, PageHeader } from '../../components/Card'
import StatCard from '../../components/StatCard'
import { StatusBadge, Tag } from '../../components/Badges'
import { LoadingState, ErrorState } from '../../components/States'
import { STATUSES } from '../../utils/constants'
import { formatMinutes, formatPercent, labelize } from '../../utils/format'

export default function WorkloadPage() {
  const { user } = useAuth()
  const { data, error, loading, reload } = useApi(async () => {
    const [workload, performance] = await Promise.all([
      api.get(`/agents/${user._id}/workload`),
      api.get('/analytics/agent-performance'),
    ])
    // For an agent this endpoint returns only their own row.
    const row = performance.find((p) => String(p.agent._id) === String(user._id)) ?? null
    return { workload, row }
  }, [user._id])

  return (
    <>
      <PageHeader title="Workload overview" description="Your current load and SLA performance across all tickets ever assigned to you." />
      {loading && !data ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard label="Active" value={data.workload.active} tone="accent" />
            <StatCard label="Total assigned" value={data.workload.totalAssigned} />
            <StatCard label="Overdue" value={data.workload.overdue} tone={data.workload.overdue ? 'danger' : 'default'} />
            <StatCard label="Needs attention" value={data.workload.needsAttention} tone={data.workload.needsAttention ? 'warning' : 'default'} />
            <StatCard label="Resolved (7 days)" value={data.workload.resolvedLast7Days} tone="success" />
            <StatCard label="Avg first response" value={formatMinutes(data.workload.avgFirstResponseMinutes)} />
            <StatCard label="Avg resolution" value={formatMinutes(data.workload.avgResolutionMinutes)} />
            <StatCard label="Availability" value={labelize(data.workload.agent.availabilityStatus)} />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Tickets by status">
              <ul className="divide-y divide-slate-100">
                {STATUSES.map((s) => (
                  <li key={s} className="flex items-center justify-between py-2">
                    <StatusBadge status={s} />
                    <span className="text-sm font-semibold tabular-nums text-slate-900">{data.workload.byStatus?.[s] ?? 0}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Performance" description="Same figures the administrator sees for you.">
              {data.row ? (
                <dl className="grid grid-cols-2 gap-4 text-sm">
                  {[
                    ['Assigned', data.row.assigned],
                    ['Active', data.row.active],
                    ['Resolved', data.row.resolved],
                    ['Overdue', data.row.overdue],
                    ['Avg first response', formatMinutes(data.row.avgFirstResponseMinutes)],
                    ['Avg resolution', formatMinutes(data.row.avgResolutionMinutes)],
                    ['First response SLA met', formatPercent(data.row.firstResponseSlaMetPercent)],
                    ['Resolution SLA met', formatPercent(data.row.resolutionSlaMetPercent)],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-xs text-slate-500">{label}</dt>
                      <dd className="mt-0.5 text-base font-semibold tabular-nums text-slate-900">{value}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-sm text-slate-600">No performance data yet.</p>
              )}
              <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-200 pt-3">
                <span className="text-xs text-slate-500">Categories you cover:</span>
                {(data.workload.agent.supportedCategories ?? []).map((c) => (
                  <Tag key={c}>{labelize(c)}</Tag>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}
    </>
  )
}
