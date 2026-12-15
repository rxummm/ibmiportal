import { describe, expect, it } from 'vitest'
import { buildImportErrorCsv } from '../csv'

describe('buildImportErrorCsv', () => {
  it('returns an empty string when there are no errors', () => {
    expect(buildImportErrorCsv([])).toBe('')
    expect(buildImportErrorCsv(null)).toBe('')
  })

  it('collects value columns in first-seen order and uses translated headers', () => {
    const csv = buildImportErrorCsv(
      [
        { row: 2, reason: 'bad amount', values: { orderId: 'A1', amount: 'x' } },
        { row: 3, reason: 'missing customer', values: { customerId: 'C9', orderId: 'A2' } },
      ],
      {
        rowLabel: 'Row',
        reasonLabel: 'Reason',
        headerLabels: { orderId: 'Order', amount: 'Amount' },
      },
    )
    expect(csv.split('\r\n')).toEqual([
      'Row,Reason,Order,Amount,customerId',
      '2,bad amount,A1,x,',
      '3,missing customer,A2,,C9',
    ])
  })

  it('escapes quotes, commas and line breaks', () => {
    const csv = buildImportErrorCsv([
      { row: 1, reason: 'a,b', values: { note: 'say "hi"\nnext' } },
    ])
    expect(csv).toBe('row,reason,note\r\n1,"a,b","say ""hi""\nnext"')
  })
})
