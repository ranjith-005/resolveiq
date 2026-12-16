// Display helpers. Dates are shown in the browser's local time zone.

// "WAITING_FOR_CUSTOMER" -> "Waiting for customer"
export function labelize(value) {
  if (value === null || value === undefined || value === '') return ''
  const text = String(value).toLowerCase().replace(/_/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// Minutes -> "45m", "1h 7m", "2d 3h". null/undefined/NaN -> the fallback.
export function formatMinutes(minutes, fallback = '—') {
  if (minutes === null || minutes === undefined || minutes === '') return fallback
  const value = Number(minutes)
  if (!Number.isFinite(value)) return fallback
  const sign = value < 0 ? '-' : ''
  const total = Math.round(Math.abs(value))
  if (total < 60) return `${sign}${total}m`
  if (total < 24 * 60) {
    const h = Math.floor(total / 60)
    const m = total % 60
    return `${sign}${h}h${m ? ` ${m}m` : ''}`
  }
  const d = Math.floor(total / (24 * 60))
  const h = Math.floor((total % (24 * 60)) / 60)
  return `${sign}${d}d${h ? ` ${h}h` : ''}`
}

const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
const dateFormat = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' })

export function formatDateTime(value, fallback = '—') {
  if (!value) return fallback
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? fallback : dateTimeFormat.format(date)
}

export function formatDate(value, fallback = '—') {
  if (!value) return fallback
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? fallback : dateFormat.format(date)
}

// Minutes from now until `value` (negative when it is in the past).
export function minutesUntil(value, now = Date.now()) {
  if (!value) return null
  return (new Date(value).getTime() - now) / 60000
}

// "due in 2h 5m" / "overdue by 15m"
export function describeDeadline(value, now = Date.now()) {
  const mins = minutesUntil(value, now)
  if (mins === null) return ''
  return mins >= 0 ? `due in ${formatMinutes(mins)}` : `overdue by ${formatMinutes(-mins)}`
}

export function formatPercent(value, fallback = '—') {
  if (value === null || value === undefined) return fallback
  return `${Number(value).toFixed(Number.isInteger(value) ? 0 : 1)}%`
}

export function idOf(ref) {
  if (!ref) return null
  return typeof ref === 'object' ? String(ref._id ?? '') : String(ref)
}

// Money in the order's currency, Indian grouping (e.g. ₹2,499.00).
export function formatAmount(amount, currency = 'INR') {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return '—'
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount)
  } catch {
    return `${currency} ${amount}`
  }
}
