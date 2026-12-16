import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PriorityBadge, StatusBadge } from './Badges'

describe('PriorityBadge', () => {
  it.each([
    ['CRITICAL', 'Critical'],
    ['HIGH', 'High'],
    ['MEDIUM', 'Medium'],
    ['LOW', 'Low'],
  ])('renders %s as "%s"', (priority, label) => {
    render(<PriorityBadge priority={priority} />)
    expect(screen.getByText(label)).toBeInTheDocument()
    expect(screen.getByTitle(`Priority: ${label}`)).toBeInTheDocument()
  })

  it('renders nothing without a priority', () => {
    const { container } = render(<PriorityBadge priority={undefined} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('StatusBadge', () => {
  it.each([
    ['OPEN', 'Open'],
    ['ASSIGNED', 'Assigned'],
    ['IN_PROGRESS', 'In progress'],
    ['WAITING_FOR_CUSTOMER', 'Waiting for customer'],
    ['RESOLVED', 'Resolved'],
    ['CLOSED', 'Closed'],
  ])('renders %s as "%s"', (status, label) => {
    render(<StatusBadge status={status} />)
    expect(screen.getByText(label)).toBeInTheDocument()
  })
})
