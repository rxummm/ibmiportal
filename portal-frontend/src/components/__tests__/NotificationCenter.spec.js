import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key) => key, locale: { value: 'en-US' } }),
}))

vi.mock('../../api/notifications', () => ({
  fetchNotifications: vi.fn(() => Promise.resolve({ content: [], totalElements: 0 })),
  fetchUnreadCount: vi.fn(() => Promise.resolve(0)),
  markAllNotificationsRead: vi.fn(() => Promise.resolve()),
  markNotificationRead: vi.fn(() => Promise.resolve()),
}))

import NotificationCenter from '../NotificationCenter.vue'
import { fetchUnreadCount } from '../../api/notifications'

class MockEventSource {
  static instances = []

  constructor(url) {
    this.url = url
    this.listeners = new Map()
    this.closed = false
    MockEventSource.instances.push(this)
  }

  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, [])
    this.listeners.get(type).push(handler)
  }

  close() {
    this.closed = true
  }

  emit(type, data) {
    for (const handler of this.listeners.get(type) || []) {
      handler({ type, data: JSON.stringify(data) })
    }
  }

  emitError() {
    for (const handler of this.listeners.get('error') || []) {
      handler({ type: 'error' })
    }
  }
}

const PopoverStub = {
  name: 'ElPopover',
  props: ['visible', 'trigger', 'placement', 'width', 'popperClass'],
  emits: ['update:visible', 'show'],
  template: '<div class="popover-stub"><slot name="reference" /><slot /></div>',
}

const BadgeStub = {
  name: 'ElBadge',
  props: ['value', 'max', 'hidden'],
  template: '<span class="badge-stub"><slot /></span>',
}

const ButtonStub = {
  name: 'ElButton',
  props: ['text', 'size', 'disabled', 'loading'],
  template: '<button type="button"><slot /></button>',
}

const ScrollbarStub = {
  name: 'ElScrollbar',
  props: ['maxHeight'],
  template: '<div><slot /></div>',
}

const EmptyStub = {
  name: 'ElEmpty',
  props: ['imageSize', 'description'],
  template: '<div class="empty-stub"><slot /></div>',
}

const IconStub = {
  name: 'ElIcon',
  props: ['size'],
  template: '<span><slot /></span>',
}

function mountCenter() {
  return mount(NotificationCenter, {
    global: {
      stubs: {
        'el-popover': PopoverStub,
        'el-badge': BadgeStub,
        'el-button': ButtonStub,
        'el-scrollbar': ScrollbarStub,
        'el-empty': EmptyStub,
        'el-icon': IconStub,
      },
      directives: { loading: {} },
    },
  })
}

describe('NotificationCenter SSE', () => {
  beforeEach(() => {
    MockEventSource.instances = []
    vi.stubGlobal('EventSource', MockEventSource)
    fetchUnreadCount.mockResolvedValue(0)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('updates the unread badge from SSE and closes the stream on unmount', async () => {
    const wrapper = mountCenter()
    await flushPromises()

    expect(MockEventSource.instances).toHaveLength(1)
    const source = MockEventSource.instances[0]
    expect(source.url).toBe('/portal/notifications/stream')

    source.emit('unread', { count: 7 })
    await nextTick()
    expect(wrapper.findComponent(BadgeStub).props('value')).toBe(7)

    wrapper.unmount()
    expect(source.closed).toBe(true)
  })

  it('prepends a notification and bumps the count when the panel is open', async () => {
    const wrapper = mountCenter()
    await flushPromises()
    const source = MockEventSource.instances[0]

    wrapper.findComponent(PopoverStub).vm.$emit('update:visible', true)
    await nextTick()

    source.emit('notification', {
      ID: 42,
      TITLE: 'New order',
      CONTENT: 'Order SO-1 was created',
      READ_FLAG: 0,
    })
    await nextTick()

    expect(wrapper.findComponent(BadgeStub).props('value')).toBe(1)
    const rows = wrapper.findAll('.notification-item')
    expect(rows).toHaveLength(1)
    expect(rows[0].text()).toContain('New order')
    expect(rows[0].classes()).toContain('is-unread')
  })

  it('falls back to polling after repeated stream errors', async () => {
    const wrapper = mountCenter()
    await flushPromises()
    const source = MockEventSource.instances[0]

    vi.useFakeTimers()
    source.emitError()
    source.emitError()
    source.emitError()

    expect(source.closed).toBe(true)
    const calls = fetchUnreadCount.mock.calls.length
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchUnreadCount.mock.calls.length).toBeGreaterThan(calls)

    wrapper.unmount()
  })
})
