import { describe, expect, it } from 'vitest'
import { formatAmount, formatMinutes, labelize } from './format'

describe('formatMinutes', () => {
  it.each([
    [0, '0m'],
    [45, '45m'],
    [59.4, '59m'],
    [60, '1h'],
    [67, '1h 7m'],
    [240, '4h'],
    [1439, '23h 59m'],
    [1440, '1d'],
    [3060, '2d 3h'],
    [3061, '2d 3h'],
    [10080, '7d'],
    [-90, '-1h 30m'],
  ])('formats %s minutes as "%s"', (minutes, expected) => {
    expect(formatMinutes(minutes)).toBe(expected)
  })

  it('returns the fallback for missing values', () => {
    expect(formatMinutes(null)).toBe('—')
    expect(formatMinutes(undefined)).toBe('—')
    expect(formatMinutes('abc', 'n/a')).toBe('n/a')
  })
})

describe('labelize', () => {
  it('turns enum values into sentence case', () => {
    expect(labelize('WAITING_FOR_CUSTOMER')).toBe('Waiting for customer')
    expect(labelize('PAYMENT')).toBe('Payment')
  })
})

describe('formatAmount', () => {
  it('formats rupees with Indian grouping', () => {
    expect(formatAmount(249999, 'INR')).toBe('₹2,49,999.00')
  })
  it('returns a dash for missing amounts', () => {
    expect(formatAmount(undefined)).toBe('—')
  })
})
