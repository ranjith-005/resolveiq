import { PageHeader } from '../../components/Card'
import TicketListView from '../shared/TicketListView'

export default function AssignedTicketsPage() {
  return (
    <>
      <PageHeader title="Assigned tickets" description="Tickets currently assigned to you. Sort by first response due to work the queue in SLA order." />
      <TicketListView path="/agents/me/tickets" basePath="/agent/tickets" showSort showAttention />
    </>
  )
}
