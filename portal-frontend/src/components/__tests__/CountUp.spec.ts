import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import CountUp from '../CountUp.vue'

// jsdom 没有 matchMedia；按用例返回是否开启“减少动效”。
function stubMatchMedia(reduced: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

describe('CountUp', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('减少动效时直接显示最终值', () => {
    stubMatchMedia(true)
    const wrapper = mount(CountUp, { props: { value: 42 } })
    expect(wrapper.text()).toBe('42')
  })

  it('按 decimals 格式化显示值', () => {
    stubMatchMedia(true)
    const wrapper = mount(CountUp, { props: { value: 3.14159, decimals: 2 } })
    expect(wrapper.text()).toBe('3.14')
  })

  it('值变化后最终收敛到新值', async () => {
    stubMatchMedia(true)
    const wrapper = mount(CountUp, { props: { value: 1 } })
    await wrapper.setProps({ value: 99 })
    expect(wrapper.text()).toBe('99')
  })
})
