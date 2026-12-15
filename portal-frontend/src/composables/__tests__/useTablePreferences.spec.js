import { beforeEach, describe, expect, it } from 'vitest'
import { useTablePreferences } from '../useTablePreferences'

describe('useTablePreferences', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('persists column widths per table id', () => {
    const table = useTablePreferences('orders')
    table.handleHeaderDragend(180, 120, { property: 'amount' })

    expect(table.columnWidth('amount')).toBe(180)
    expect(useTablePreferences('orders').columnWidth('amount')).toBe(180)
    expect(useTablePreferences('customers').columnWidth('amount')).toBeUndefined()
  })

  it('falls back to the declared width when nothing is saved', () => {
    const table = useTablePreferences('orders')
    expect(table.columnWidth('status', 110)).toBe(110)
  })

  it('does not persist when no table id is provided', () => {
    const table = useTablePreferences('')
    table.handleHeaderDragend(180, 120, { property: 'amount' })

    expect(table.columnWidth('amount')).toBeUndefined()
    expect(localStorage.getItem('ibmiportal-table-column-widths')).toBeNull()
  })

  it('resets saved widths', () => {
    const table = useTablePreferences('orders')
    table.handleHeaderDragend(180, 120, { property: 'amount' })
    table.resetColumnWidths()

    expect(table.columnWidth('amount')).toBeUndefined()
  })

  it('persists the shared row density', () => {
    const first = useTablePreferences('orders')
    const second = useTablePreferences('customers')

    second.density.value = 'small'
    expect(first.density.value).toBe('small')
    expect(localStorage.getItem('ibmiportal-table-density')).toBe('small')
  })
})
