import { labelize } from '../utils/format'
import { CHANNEL_LABELS } from '../utils/constants'

const BASE = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset'

const PRIORITY_STYLES = {
  CRITICAL: 'bg-red-50 text-red-800 ring-red-200',
  HIGH: 'bg-orange-50 text-orange-800 ring-orange-200',
  MEDIUM: 'bg-sky-50 text-sky-800 ring-sky-200',
  LOW: 'bg-slate-100 text-slate-700 ring-slate-200',
}

const STATUS_STYLES = {
  OPEN: 'bg-blue-50 text-blue-800 ring-blue-200',
  ASSIGNED: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
  IN_PROGRESS: 'bg-violet-50 text-violet-800 ring-violet-200',
  WAITING_FOR_CUSTOMER: 'bg-amber-50 text-amber-900 ring-amber-200',
  RESOLVED: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  CLOSED: 'bg-slate-100 text-slate-700 ring-slate-200',
}

const AVAILABILITY_STYLES = {
  AVAILABLE: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  BUSY: 'bg-amber-50 text-amber-900 ring-amber-200',
  OFFLINE: 'bg-slate-100 text-slate-700 ring-slate-200',
}

const DOT = {
  CRITICAL: 'bg-red-600',
  HIGH: 'bg-orange-500',
  MEDIUM: 'bg-sky-500',
  LOW: 'bg-slate-400',
}

export function PriorityBadge({ priority }) {
  if (!priority) return null
  return (
    <span className={`${BASE} ${PRIORITY_STYLES[priority] ?? PRIORITY_STYLES.LOW}`} title={`Priority: ${labelize(priority)}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${DOT[priority] ?? DOT.LOW}`} aria-hidden="true" />
      {labelize(priority)}
    </span>
  )
}

export function StatusBadge({ status }) {
  if (!status) return null
  return (
    <span className={`${BASE} ${STATUS_STYLES[status] ?? STATUS_STYLES.CLOSED}`} title={`Status: ${labelize(status)}`}>
      {labelize(status)}
    </span>
  )
}

export function AvailabilityBadge({ availability }) {
  if (!availability) return null
  return <span className={`${BASE} ${AVAILABILITY_STYLES[availability] ?? AVAILABILITY_STYLES.OFFLINE}`}>{labelize(availability)}</span>
}

const CHANNEL_STYLES = {
  WEB: 'bg-slate-100 text-slate-700 ring-slate-200',
  EMAIL: 'bg-cyan-50 text-cyan-800 ring-cyan-200',
  SYSTEM: 'bg-fuchsia-50 text-fuchsia-800 ring-fuchsia-200',
}

const CHANNEL_TITLES = {
  WEB: 'Created from the web form',
  EMAIL: 'Created from an email',
  SYSTEM: 'Opened automatically by ResolveIQ when an order problem was detected',
}

// Where the ticket came from. `quiet` hides the common WEB case (used in dense lists).
export function ChannelBadge({ channel, quiet = false }) {
  const value = channel || 'WEB'
  if (quiet && value === 'WEB') return null
  return (
    <span className={`${BASE} ${CHANNEL_STYLES[value] ?? CHANNEL_STYLES.WEB}`} title={CHANNEL_TITLES[value]}>
      {CHANNEL_LABELS[value] ?? labelize(value)}
    </span>
  )
}

export function Tag({ children, tone = 'slate', title }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700 ring-slate-200',
    red: 'bg-red-50 text-red-800 ring-red-200',
    amber: 'bg-amber-50 text-amber-900 ring-amber-200',
    green: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    indigo: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
  }
  return (
    <span className={`${BASE} ${tones[tone] ?? tones.slate}`} title={title}>
      {children}
    </span>
  )
}
