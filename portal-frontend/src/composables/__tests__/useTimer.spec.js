import { afterEach, describe, expect, it, vi } from 'vitest'
import { KeepAlive, defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { useInterval } from '../useInterval'
import { useTimeout } from '../useTimeout'

// 同时伪造 Date：useTimeout 依赖 Date.now() 计算 keep-alive 暂停后的剩余时间。
function useTimerMocks() {
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  })
}

afterEach(() => {
  vi.useRealTimers()
})

describe('useInterval', () => {
  it('ticks on the given delay and stops on unmount', () => {
    useTimerMocks()
    const tick = vi.fn()
    const wrapper = mount(
      defineComponent({
        setup() {
          useInterval(tick, 100)
          return () => h('div')
        },
      }),
    )

    vi.advanceTimersByTime(250)
    expect(tick).toHaveBeenCalledTimes(2)

    wrapper.unmount()
    vi.advanceTimersByTime(500)
    expect(tick).toHaveBeenCalledTimes(2)
  })

  it('pauses while kept alive and resumes when activated', async () => {
    useTimerMocks()
    const tick = vi.fn()
    const Child = defineComponent({
      name: 'IntervalChild',
      setup() {
        useInterval(tick, 100)
        return () => h('div')
      },
    })
    const show = ref(true)
    const Parent = defineComponent({
      setup() {
        return () => h(KeepAlive, null, { default: () => (show.value ? h(Child) : null) })
      },
    })
    mount(Parent)

    vi.advanceTimersByTime(150)
    expect(tick).toHaveBeenCalledTimes(1)

    show.value = false
    await nextTick()
    vi.advanceTimersByTime(500)
    expect(tick).toHaveBeenCalledTimes(1)

    show.value = true
    await nextTick()
    vi.advanceTimersByTime(150)
    expect(tick).toHaveBeenCalledTimes(2)
  })
})

describe('useTimeout', () => {
  it('starts only on demand and clears on unmount', () => {
    useTimerMocks()
    const done = vi.fn()
    let controller
    const wrapper = mount(
      defineComponent({
        setup() {
          controller = useTimeout(done, 200, { immediate: false })
          return () => h('div')
        },
      }),
    )

    vi.advanceTimersByTime(300)
    expect(done).not.toHaveBeenCalled()

    controller?.start()
    vi.advanceTimersByTime(250)
    expect(done).toHaveBeenCalledTimes(1)

    controller?.start()
    wrapper.unmount()
    vi.advanceTimersByTime(250)
    expect(done).toHaveBeenCalledTimes(1)
  })

  it('resumes with the remaining time after keep-alive deactivation', async () => {
    useTimerMocks()
    const done = vi.fn()
    const Child = defineComponent({
      name: 'TimeoutChild',
      setup() {
        useTimeout(done, 1000)
        return () => h('div')
      },
    })
    const show = ref(true)
    const Parent = defineComponent({
      setup() {
        return () => h(KeepAlive, null, { default: () => (show.value ? h(Child) : null) })
      },
    })
    mount(Parent)

    vi.advanceTimersByTime(400)
    show.value = false
    await nextTick()
    vi.advanceTimersByTime(5000)
    expect(done).not.toHaveBeenCalled()

    show.value = true
    await nextTick()
    vi.advanceTimersByTime(599)
    expect(done).not.toHaveBeenCalled()
    vi.advanceTimersByTime(2)
    expect(done).toHaveBeenCalledTimes(1)
  })
})
