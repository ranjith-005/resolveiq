import Icon from './Icon'
import Button from './Button'

export function LoadingState({ label = 'Loading…', compact = false }) {
  return (
    <div role="status" aria-live="polite" className={`flex items-center justify-center gap-3 text-sm text-slate-500 ${compact ? 'py-4' : 'py-16'}`}>
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" aria-hidden="true" />
      {label}
    </div>
  )
}

export function ErrorState({ error, title = 'Something went wrong', onRetry }) {
  const message = typeof error === 'string' ? error : error?.message
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-6 py-10 text-center">
      <Icon name="alert" className="h-7 w-7 text-red-600" />
      <div>
        <p className="font-semibold text-red-900">{title}</p>
        {message ? <p className="mt-1 text-sm text-red-800">{message}</p> : null}
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={() => onRetry()}>
          <Icon name="refresh" className="h-4 w-4" />
          Try again
        </Button>
      ) : null}
    </div>
  )
}

export function EmptyState({ title = 'Nothing here yet', message, action }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <Icon name="inbox" className="h-8 w-8 text-slate-400" />
      <p className="font-medium text-slate-800">{title}</p>
      {message ? <p className="max-w-md text-sm text-slate-500">{message}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  )
}
