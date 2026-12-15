import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { ONLINE_RESTORED_NOTICE_MS, useOnlineStatus } from '../useOnlineStatus'

afterEach(() => {
  vi.useRealTimers()
})

describe('useOnlineStatus', () => {
  it('tracks offline / online and briefly flags a restored connection', () => {
    vi.useFakeTimers()
    let status
    const wrapper = mount(
      defineComponent({
        setup() {
          status = useOnlineStatus()
          return () => h('div')
        },
      }),
    )

    window.dispatchEvent(new Event('offline'))
    expect(status.online.value).toBe(false)
    expect(status.restored.value).toBe(false)

    window.dispatchEvent(new Event('online'))
    expect(status.online.value).toBe(true)
    expect(status.restored.value).toBe(true)

    vi.advanceTimersByTime(ONLINE_RESTORED_NOTICE_MS)
    expect(status.restored.value).toBe(false)

    wrapper.unmount()
  })
})
