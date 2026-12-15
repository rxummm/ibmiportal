import { describe, expect, it } from 'vitest'
import { formatAmount, formatNumber } from '../intl'
import { filenameFromDisposition } from '../download'

describe('intl utils', () => {
  it('formats numbers per locale', () => {
    expect(formatNumber(1234.5, 'en-US')).toBe('1,234.5')
    expect(formatNumber(1234.5, 'zh-CN')).toBe('1,234.5')
    expect(formatNumber(1234567, 'en-US', { maximumFractionDigits: 0 })).toBe('1,234,567')
  })

  it('formats amounts with two decimals', () => {
    expect(formatAmount(1234.5, 'en-US')).toBe('1,234.50')
    expect(formatAmount(0, 'en-US')).toBe('0.00')
  })

  it('returns a placeholder for invalid numbers', () => {
    expect(formatNumber('abc', 'en-US')).toBe('-')
    expect(formatAmount(null, 'en-US')).toBe('0.00')
  })
})

describe('filenameFromDisposition', () => {
  it('prefers the RFC 5987 filename* value', () => {
    expect(
      filenameFromDisposition("attachment; filename=\"fallback.xlsx\"; filename*=UTF-8''%E8%AE%A2%E5%8D%95.xlsx"),
    ).toBe('订单.xlsx')
  })

  it('falls back to the plain filename', () => {
    expect(filenameFromDisposition('attachment; filename="orders.xlsx"')).toBe('orders.xlsx')
  })

  it('returns an empty string when the header is missing', () => {
    expect(filenameFromDisposition('')).toBe('')
  })
})
