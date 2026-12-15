import { describe, expect, it } from 'vitest'
import { formatRemaining, parseExpiry, remainingMs } from '../session'

describe('session utils', () => {
  it('parses ISO expiry strings and millisecond timestamps', () => {
    expect(parseExpiry('2026-01-02T03:04:05Z')).toBe(Date.parse('2026-01-02T03:04:05Z'))
    expect(parseExpiry(1000)).toBe(1000)
    expect(parseExpiry('not-a-date')).toBe(0)
    expect(parseExpiry('')).toBe(0)
  })

  it('returns null when the expiry is unknown', () => {
    expect(remainingMs('', Date.now())).toBeNull()
  })

  it('never returns a negative remaining time', () => {
    const now = Date.parse('2026-01-01T00:00:10Z')
    expect(remainingMs('2026-01-01T00:00:00Z', now)).toBe(0)
    expect(remainingMs('2026-01-01T00:01:00Z', now)).toBe(50000)
  })

  it('formats remaining time as hh:mm:ss', () => {
    expect(formatRemaining(0)).toBe('00:00:00')
    expect(formatRemaining(61_000)).toBe('00:01:01')
    expect(formatRemaining(3_661_000)).toBe('01:01:01')
    expect(formatRemaining(90_000_000)).toBe('25:00:00')
  })
})
