import { PageHeader } from '../../components/Card'
import TicketListView from '../shared/TicketListView'
import NewTicketLink from '../../components/NewTicketLink'

export default function MyTicketsPage() {
  return (
    <>
      <PageHeader title="My tickets" description="Every support request you have raised." actions={<NewTicketLink to="/customer/new-ticket" />} />
      <TicketListView path="/tickets" basePath="/customer/tickets" showSort emptyAction={<NewTicketLink to="/customer/new-ticket" />} />
    </>
  )
}
