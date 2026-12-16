import { useMemo } from 'react'
import { Link } from 'react-router'
import api from '../../services/api'
import { useApi } from '../../hooks/useApi'
import { PageHeader } from '../../components/Card'
import TicketListView from '../shared/TicketListView'

export default function AllTicketsPage() {
  // Ticket lists carry only the agent id; GET /agents resolves names.
  const agents = useApi(() => api.get('/agents'), [])
  const agentNames = useMemo(
    () => Object.fromEntries((agents.data ?? []).map((a) => [String(a._id), a.name])),
    [agents.data],
  )
  return (
    <>
      <PageHeader
        title="All tickets"
        description="Every ticket in the system."
        actions={
          <Link to="/admin/new-ticket" className="inline-flex items-center rounded-md bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700">
            Create ticket for a customer
          </Link>
        }
      />
      <TicketListView path="/tickets" basePath="/admin/tickets" showSort showAgent showAttention agentNames={agentNames} allowSpecialViews />
    </>
  )
}
