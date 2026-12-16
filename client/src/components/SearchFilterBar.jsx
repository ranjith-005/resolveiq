import { useEffect, useState } from 'react'
import Icon from './Icon'
import { SelectInput } from './FormFields'
import { CATEGORIES, PRIORITIES, STATUSES, SORT_OPTIONS, CHANNELS, CHANNEL_LABELS } from '../utils/constants'
import { labelize } from '../utils/format'
import { useDebouncedValue } from '../hooks/useDebouncedValue'

const toOptions = (values) => values.map((v) => ({ value: v, label: labelize(v) }))

// Search box + status/category/priority (and optional channel, sort) selects. `filters` holds strings.
export default function SearchFilterBar({ filters, onChange, showSort = false, showChannel = false, searchPlaceholder = 'Search title and description' }) {
  const [q, setQ] = useState(filters.q ?? '')
  const debouncedQ = useDebouncedValue(q.trim(), 400)

  // Keep the box in sync when the URL changes from elsewhere (back button, a link).
  const [syncedQ, setSyncedQ] = useState(filters.q ?? '')
  if ((filters.q ?? '') !== syncedQ) {
    setSyncedQ(filters.q ?? '')
    setQ(filters.q ?? '')
  }

  useEffect(() => {
    if (debouncedQ !== (filters.q ?? '')) onChange({ q: debouncedQ })
    // Only react to the debounced text, not to filter changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQ])

  const hasFilters = Boolean(filters.q || filters.status || filters.category || filters.priority || filters.channel)

  return (
    <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-end">
      <div className="min-w-0 flex-1">
        <label htmlFor="ticket-search" className="mb-1 block text-sm font-medium text-slate-800">
          Search
        </label>
        <div className="relative">
          <Icon name="search" className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <input
            id="ticket-search"
            type="search"
            value={q}
            maxLength={200}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onChange({ q: q.trim() })
            }}
            placeholder={searchPlaceholder}
            className="block w-full rounded-md border-0 py-2 pl-8 pr-3 text-sm text-slate-900 shadow-xs ring-1 ring-inset ring-slate-300 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600"
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:flex lg:flex-none">
        <SelectInput
          label="Status"
          value={filters.status ?? ''}
          onChange={(e) => onChange({ status: e.target.value })}
          placeholder="All statuses"
          options={toOptions(STATUSES)}
          className="lg:w-44"
        />
        <SelectInput
          label="Category"
          value={filters.category ?? ''}
          onChange={(e) => onChange({ category: e.target.value })}
          placeholder="All categories"
          options={toOptions(CATEGORIES)}
          className="lg:w-36"
        />
        <SelectInput
          label="Priority"
          value={filters.priority ?? ''}
          onChange={(e) => onChange({ priority: e.target.value })}
          placeholder="All priorities"
          options={toOptions(PRIORITIES)}
          className="lg:w-36"
        />
        {showChannel ? (
          <SelectInput
            label="Channel"
            value={filters.channel ?? ''}
            onChange={(e) => onChange({ channel: e.target.value })}
            placeholder="All channels"
            options={CHANNELS.map((c) => ({ value: c, label: CHANNEL_LABELS[c] }))}
            className="lg:w-36"
          />
        ) : null}
        {showSort ? (
          <SelectInput
            label="Sort"
            value={filters.sort || '-createdAt'}
            onChange={(e) => onChange({ sort: e.target.value === '-createdAt' ? '' : e.target.value })}
            options={SORT_OPTIONS}
            className="lg:w-44"
          />
        ) : null}
      </div>
      {hasFilters ? (
        <button
          type="button"
          onClick={() => {
            setQ('')
            onChange({ q: '', status: '', category: '', priority: '', channel: '' })
          }}
          className="self-start rounded-md px-2 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 lg:self-end"
        >
          Clear filters
        </button>
      ) : null}
    </div>
  )
}
