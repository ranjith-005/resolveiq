// Work-queue views opened from the dashboard cards; each maps to a server-side list filter.
export const SPECIAL_VIEWS = {
  overdue: { label: 'Overdue tickets', params: { overdue: 'true' } },
  attention: { label: 'Tickets needing attention', params: { needsAttention: 'true' } },
}
