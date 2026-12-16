import { labelize } from './format'

// Button label for moving `current` -> `target` (targets come from GET /tickets/:id allowedStatuses).
export function statusActionLabel(current, target) {
  if (current === 'RESOLVED' && (target === 'OPEN' || target === 'IN_PROGRESS')) return 'Reopen ticket'
  if (target === 'CLOSED') return 'Close ticket'
  if (target === 'RESOLVED') return 'Mark as resolved'
  if (target === 'WAITING_FOR_CUSTOMER') return 'Wait for customer'
  if (target === 'IN_PROGRESS') return current === 'ASSIGNED' ? 'Start working' : 'Resume work'
  return `Move to ${labelize(target)}`
}
