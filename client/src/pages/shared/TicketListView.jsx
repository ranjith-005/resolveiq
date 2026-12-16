import api from '../../services/api'
import { cleanParams } from '../../services/tickets'
import { useApi } from '../../hooks/useApi'
import { useTicketFilters } from '../../hooks/useTicketFilters'
import { Card } from '../../components/Card'
import SearchFilterBar from '../../components/SearchFilterBar'
import TicketTable from '../../components/TicketTable'
import Pagination from '../../components/Pagination'
import { LoadingState, ErrorState, EmptyState } from '../../components/States'
import { SPECIAL_VIEWS } from '../../utils/ticketViews'

const PAGE_SIZE = 20

export default function TicketListView({ path = '/tickets', basePath, showSort = false, showAgent = false, showAttention = false, agentNames, emptyAction, allowSpecialViews = false }) {
  const { filters, setFilters } = useTicketFilters()
  const view = allowSpecialViews ? SPECIAL_VIEWS[filters.view] : undefined

  const { data, error, loading, reload } = useApi(() => {
    return api.get(path, {
      params: cleanParams({
        ...(view?.params ?? {}),
        status: filters.status,
        category: filters.category,
        priority: filters.priority,
        channel: filters.channel,
        q: filters.q,
        sort: filters.sort,
        page: filters.page,
        limit: PAGE_SIZE,
      }),
    })
  }, [path, filters.status, filters.category, filters.priority, filters.channel, filters.q, filters.sort, filters.page, filters.view])

  const hasFilters = Boolean(filters.q || filters.status || filters.category || filters.priority || filters.channel || view)

  return (
    <Card bodyClassName="">
      {view ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          <span>
            Showing <strong>{view.label.toLowerCase()}</strong> only.
          </span>
          <button type="button" className="font-medium text-indigo-700 hover:underline" onClick={() => setFilters({ view: '' })}>
            Show all tickets
          </button>
        </div>
      ) : null}
      <SearchFilterBar filters={filters} onChange={setFilters} showSort={showSort} showChannel />
      {loading && !data ? (
        <LoadingState label="Loading tickets…" />
      ) : error ? (
        <div className="p-4">
          <ErrorState error={error} title="Could not load tickets" onRetry={reload} />
        </div>
      ) : data.items.length === 0 ? (
        <EmptyState
          title={hasFilters ? 'No tickets match these filters' : 'No tickets yet'}
          message={hasFilters ? 'Try a different search or clear the filters.' : undefined}
          action={hasFilters ? null : emptyAction}
        />
      ) : (
        <div className={loading ? 'opacity-60 transition-opacity' : ''}>
          <TicketTable tickets={data.items} basePath={basePath} showAgent={showAgent} agentNames={agentNames} showAttention={showAttention} />
          <Pagination page={data.page} limit={data.limit} total={data.total} onPageChange={(page) => setFilters({ page })} />
        </div>
      )}
    </Card>
  )
}
