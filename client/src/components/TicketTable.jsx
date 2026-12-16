import { Link } from 'react-router'
import { ChannelBadge, PriorityBadge, StatusBadge, Tag } from './Badges'
import { describeDeadline, formatDateTime, idOf, labelize } from '../utils/format'

function SlaCell({ ticket }) {
  const { sla } = ticket
  if (ticket.status === 'RESOLVED' || ticket.status === 'CLOSED') return <span className="text-slate-500">Done</span>
  if (sla?.isFirstResponseOverdue || sla?.isResolutionOverdue) {
    return (
      <Tag tone="red" title={sla.isFirstResponseOverdue ? 'First response overdue' : 'Resolution overdue'}>
        {sla.isFirstResponseOverdue ? 'Response overdue' : 'Resolution overdue'}
      </Tag>
    )
  }
  const target = ticket.firstResponseAt ? ticket.resolutionDeadline : ticket.firstResponseDeadline
  return (
    <span className="text-slate-600">
      {ticket.firstResponseAt ? 'Resolve ' : 'Respond '}
      {describeDeadline(target)}
    </span>
  )
}

// Ticket list. `agentNames` maps agent id -> name (admin view); `showAgent` adds that column.
export default function TicketTable({ tickets, basePath, showAgent = false, agentNames = {}, showAttention = false }) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <thead className="bg-slate-50">
          <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
            <th scope="col" className="px-4 py-3">Ticket</th>
            <th scope="col" className="px-4 py-3">Subject</th>
            <th scope="col" className="px-4 py-3">Priority</th>
            <th scope="col" className="px-4 py-3">Status</th>
            {showAgent ? <th scope="col" className="px-4 py-3">Agent</th> : null}
            <th scope="col" className="px-4 py-3">SLA</th>
            <th scope="col" className="px-4 py-3">Created</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {tickets.map((t) => {
            const agentId = idOf(t.assignedAgentId)
            return (
              <tr key={t._id} className="align-top hover:bg-slate-50">
                <td className="whitespace-nowrap px-4 py-3">
                  <Link to={`${basePath}/${t.ticketId}`} className="font-mono text-xs font-semibold text-indigo-700 hover:underline">
                    {t.ticketId}
                  </Link>
                </td>
                <td className="max-w-sm px-4 py-3">
                  <Link to={`${basePath}/${t.ticketId}`} className="line-clamp-2 font-medium text-slate-900 hover:text-indigo-700">
                    {t.title}
                  </Link>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                    <span>{labelize(t.category)}</span>
                    <ChannelBadge channel={t.channel} quiet />
                    {showAttention && t.needsAttention ? <Tag tone="amber">Needs attention</Tag> : null}
                  </div>
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <PriorityBadge priority={t.priority} />
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <StatusBadge status={t.status} />
                </td>
                {showAgent ? (
                  <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                    {agentId ? agentNames[agentId] ?? 'Unknown agent' : <span className="text-slate-400">Unassigned</span>}
                  </td>
                ) : null}
                <td className="whitespace-nowrap px-4 py-3 text-xs">
                  <SlaCell ticket={t} />
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">{formatDateTime(t.createdAt)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
