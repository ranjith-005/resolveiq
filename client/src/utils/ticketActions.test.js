import { describe, expect, it } from 'vitest'
import { statusActionLabel } from './ticketActions'

describe('statusActionLabel', () => {
  it('labels the transitions from allowedStatuses', () => {
    expect(statusActionLabel('RESOLVED', 'CLOSED')).toBe('Close ticket')
    expect(statusActionLabel('RESOLVED', 'IN_PROGRESS')).toBe('Reopen ticket')
    expect(statusActionLabel('RESOLVED', 'OPEN')).toBe('Reopen ticket')
    expect(statusActionLabel('ASSIGNED', 'IN_PROGRESS')).toBe('Start working')
    expect(statusActionLabel('WAITING_FOR_CUSTOMER', 'IN_PROGRESS')).toBe('Resume work')
    expect(statusActionLabel('IN_PROGRESS', 'RESOLVED')).toBe('Mark as resolved')
  })
})
