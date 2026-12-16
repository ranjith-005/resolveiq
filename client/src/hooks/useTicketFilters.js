import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'

const KEYS = ['status', 'category', 'priority', 'channel', 'q', 'sort', 'page', 'view']

// Ticket list filters live in the URL, so they survive reloads and can be linked to.
export function useTicketFilters() {
  const [searchParams, setSearchParams] = useSearchParams()

  const filters = useMemo(() => {
    const out = {}
    for (const key of KEYS) out[key] = searchParams.get(key) ?? ''
    out.page = Math.max(1, Number(out.page) || 1)
    return out
  }, [searchParams])

  const setFilters = useCallback(
    (patch) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          for (const [key, value] of Object.entries(patch)) {
            if (value === '' || value === null || value === undefined) next.delete(key)
            else next.set(key, String(value))
          }
          // Changing a filter goes back to the first page.
          if (!('page' in patch)) next.delete('page')
          if (next.get('page') === '1') next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )

  return { filters, setFilters }
}
