import { beforeEach, describe, expect, it } from 'vitest'
import { useSavedFilters } from '../useSavedFilters'

describe('useSavedFilters', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('saves a view and persists it per page', () => {
    const orders = useSavedFilters('orders')
    orders.save('My view', { status: 'OPEN' })

    const reloaded = useSavedFilters('orders')
    expect(reloaded.views.value).toHaveLength(1)
    expect(reloaded.views.value[0].name).toBe('My view')
    expect(reloaded.views.value[0].payload).toEqual({ status: 'OPEN' })

    expect(useSavedFilters('query').views.value).toHaveLength(0)
  })

  it('overwrites a view with the same name', () => {
    const store = useSavedFilters('orders')
    store.save('My view', { status: 'OPEN' })
    store.save('My view', { status: 'CLOSED' })

    expect(store.views.value).toHaveLength(1)
    expect(store.views.value[0].payload).toEqual({ status: 'CLOSED' })
  })

  it('removes a view', () => {
    const store = useSavedFilters('orders')
    const view = store.save('My view', { status: 'OPEN' })
    store.remove(view.id)

    expect(store.views.value).toHaveLength(0)
    expect(useSavedFilters('orders').views.value).toHaveLength(0)
  })

  it('ignores empty names and malformed stored entries', () => {
    const store = useSavedFilters('orders')
    expect(store.save('   ', { status: 'OPEN' })).toBeNull()
    expect(store.views.value).toHaveLength(0)

    localStorage.setItem('ibmiportal-saved-filters', JSON.stringify({ orders: [{ name: '' }] }))
    expect(useSavedFilters('orders').views.value).toHaveLength(0)
  })
})
