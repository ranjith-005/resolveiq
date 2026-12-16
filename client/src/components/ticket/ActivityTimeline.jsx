import { Card } from '../Card'
import { EmptyState } from '../States'
import { formatDateTime, labelize } from '../../utils/format'

const DOTS = {
  TICKET_CREATED: 'bg-indigo-600',
  STATUS_CHANGED: 'bg-violet-500',
  TICKET_REOPENED: 'bg-violet-500',
  PRIORITY_CHANGED: 'bg-orange-500',
  CATEGORY_CHANGED: 'bg-sky-500',
  TICKET_ASSIGNED: 'bg-emerald-500',
  TICKET_REASSIGNED: 'bg-emerald-500',
  NEEDS_ATTENTION_FLAGGED: 'bg-amber-500',
  COMMENT_ADDED: 'bg-slate-400',
}

export default function ActivityTimeline({ activity, isStaff }) {
  return (
    <Card title="Activity">
      {activity.length === 0 ? (
        <EmptyState title="No activity recorded" />
      ) : (
        <ol className="relative space-y-4 border-l border-slate-200 pl-5">
          {activity.map((entry) => {
            const reason = isStaff ? entry.newValue?.reason : null
            return (
              <li key={entry._id} className="relative">
                <span className={`absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white ${DOTS[entry.action] ?? 'bg-slate-400'}`} aria-hidden="true" />
                <p className="text-sm text-slate-800">{entry.description}</p>
                {reason ? <p className="mt-0.5 text-xs text-slate-600">Reason: {reason}</p> : null}
                <p className="mt-0.5 text-xs text-slate-500">
                  {entry.performedBy ? `${entry.performedBy.name} (${labelize(entry.performedBy.role)})` : 'System'} · {formatDateTime(entry.createdAt)}
                </p>
              </li>
            )
          })}
        </ol>
      )}
    </Card>
  )
}
