import { Link } from 'react-router'

const TONES = {
  default: 'text-slate-900',
  danger: 'text-red-700',
  warning: 'text-amber-700',
  success: 'text-emerald-700',
  accent: 'text-indigo-700',
}

// A single metric. With `to`, the whole card is a link.
export default function StatCard({ label, value, hint, tone = 'default', to }) {
  const body = (
    <>
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-2 text-2xl font-semibold tabular-nums ${TONES[tone] ?? TONES.default}`}>{value ?? '—'}</p>
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </>
  )
  const base = 'block rounded-lg border border-slate-200 bg-white p-4 shadow-xs'
  if (to) {
    return (
      <Link to={to} className={`${base} transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 focus-visible:outline-2 focus-visible:outline-indigo-600`}>
        {body}
      </Link>
    )
  }
  return <div className={base}>{body}</div>
}
