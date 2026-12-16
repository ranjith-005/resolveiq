import api from '../../services/api'
import { useAuth } from '../../hooks/useAuth'
import { useApi } from '../../hooks/useApi'
import { Card, PageHeader } from '../../components/Card'
import StatCard from '../../components/StatCard'
import TicketTable from '../../components/TicketTable'
import { LoadingState, ErrorState, EmptyState } from '../../components/States'
import { STATUSES } from '../../utils/constants'
import { labelize } from '../../utils/format'
import NewTicketLink from '../../components/NewTicketLink'
import { Link } from 'react-router'

// Customers have no analytics endpoint, so status counts come from the `total` of
// GET /tickets?status=X&limit=1 (one small request per status).
async function loadDashboard() {
  const [recent, ...counts] = await Promise.all([
    api.get('/tickets', { params: { limit: 5, sort: '-createdAt' } }),
    ...STATUSES.map((status) => api.get('/tickets', { params: { status, limit: 1 } })),
  ])
  const byStatus = Object.fromEntries(STATUSES.map((s, i) => [s, counts[i].total]))
  return { recent: recent.items, total: recent.total, byStatus }
}

export default function CustomerDashboard() {
  const { user } = useAuth()
  const { data, error, loading, reload } = useApi(loadDashboard, [])
  const firstName = user.name.split(' ')[0]

  return (
    <>
      <PageHeader title={`Welcome back, ${firstName}`} description="An overview of your support requests." actions={<NewTicketLink to="/customer/new-ticket" />} />
      {loading && !data ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-7">
            <StatCard label="All tickets" value={data.total} to="/customer/tickets" tone="accent" />
            {STATUSES.map((s) => (
              <StatCard key={s} label={labelize(s)} value={data.byStatus[s]} to={`/customer/tickets?status=${s}`} tone={s === 'WAITING_FOR_CUSTOMER' && data.byStatus[s] ? 'warning' : 'default'} />
            ))}
          </div>
          {data.byStatus.WAITING_FOR_CUSTOMER ? (
            <p className="rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
              {data.byStatus.WAITING_FOR_CUSTOMER} ticket(s) are waiting for your reply.{' '}
              <Link to="/customer/tickets?status=WAITING_FOR_CUSTOMER" className="font-medium underline">
                View them
              </Link>
            </p>
          ) : null}
          <Card title="Recent tickets" actions={<Link to="/customer/tickets" className="text-sm font-medium text-indigo-700 hover:underline">View all</Link>} bodyClassName="">
            {data.recent.length ? (
              <TicketTable tickets={data.recent} basePath="/customer/tickets" />
            ) : (
              <EmptyState title="You have not raised any tickets" message="When something goes wrong, create a ticket and our team will pick it up." action={<NewTicketLink to="/customer/new-ticket" />} />
            )}
          </Card>
        </div>
      )}
    </>
  )
}
