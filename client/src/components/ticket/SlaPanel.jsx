import { Card } from '../Card'
import { Tag } from '../Badges'
import { describeDeadline, formatDateTime } from '../../utils/format'

function Target({ label, deadline, achievedAt, achievedLabel, overdue, done }) {
  let status
  if (achievedAt) {
    const late = deadline && new Date(achievedAt) > new Date(deadline)
    status = (
      <p className="text-xs text-slate-600">
        {achievedLabel} {formatDateTime(achievedAt)} <Tag tone={late ? 'red' : 'green'}>{late ? 'Late' : 'On time'}</Tag>
      </p>
    )
  } else if (done) {
    status = <p className="text-xs text-slate-500">Ticket closed before this target was reached</p>
  } else if (overdue) {
    status = <p className="text-xs font-semibold text-red-700">{describeDeadline(deadline)}</p>
  } else {
    status = <p className="text-xs text-slate-600">{describeDeadline(deadline)}</p>
  }
  return (
    <div className={`rounded-md border px-3 py-2.5 ${overdue ? 'border-red-300 bg-red-50' : 'border-slate-200'}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-slate-800">{label}</p>
        {overdue ? <Tag tone="red">Overdue</Tag> : null}
      </div>
      <p className="mt-0.5 text-sm text-slate-900">{formatDateTime(deadline)}</p>
      <div className="mt-1">{status}</div>
    </div>
  )
}

export default function SlaPanel({ ticket }) {
  const done = ticket.status === 'RESOLVED' || ticket.status === 'CLOSED'
  return (
    <Card title="SLA deadlines" description="Set from the ticket priority when it was created.">
      <div className="space-y-3">
        <Target
          label="First response"
          deadline={ticket.firstResponseDeadline}
          achievedAt={ticket.firstResponseAt}
          achievedLabel="Responded"
          overdue={ticket.sla?.isFirstResponseOverdue}
          done={done}
        />
        <Target
          label="Resolution"
          deadline={ticket.resolutionDeadline}
          achievedAt={ticket.resolvedAt}
          achievedLabel="Resolved"
          overdue={ticket.sla?.isResolutionOverdue}
          done={done}
        />
      </div>
    </Card>
  )
}
