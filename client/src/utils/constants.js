// Enum values from docs/API.md. Keep in sync with server/src/utils/constants.js.
export const ROLES = Object.freeze({ CUSTOMER: 'CUSTOMER', AGENT: 'AGENT', ADMIN: 'ADMIN' })

export const CATEGORIES = ['PAYMENT', 'TECHNICAL', 'ACCOUNT', 'DELIVERY', 'REFUND', 'GENERAL']
export const PRIORITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']
export const STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'RESOLVED', 'CLOSED']
export const AVAILABILITY = ['AVAILABLE', 'BUSY', 'OFFLINE']
export const ACTIVE_STATUSES = ['ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER']

// Where each role lands after login, and where a user is sent when they open another role's page.
export const HOME_PATH = Object.freeze({
  CUSTOMER: '/customer/dashboard',
  AGENT: '/agent/dashboard',
  ADMIN: '/admin/dashboard',
})

export function homePathFor(role) {
  return HOME_PATH[role] ?? '/login'
}

// Base path for ticket pages per role, e.g. /customer/tickets/TKT-1001.
export const TICKET_BASE = Object.freeze({
  CUSTOMER: '/customer/tickets',
  AGENT: '/agent/tickets',
  ADMIN: '/admin/tickets',
})

export const SORT_OPTIONS = [
  { value: '-createdAt', label: 'Newest first' },
  { value: 'createdAt', label: 'Oldest first' },
  { value: 'firstResponseDeadline', label: 'First response due' },
]
