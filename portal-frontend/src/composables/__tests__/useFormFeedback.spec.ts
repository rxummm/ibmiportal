import { afterEach, describe, expect, it, vi } from 'vitest'
import { useFormFeedback } from '../useFormFeedback'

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

describe('useFormFeedback', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('添加抖动 class 并在 300ms 后移除', () => {
    stubMatchMedia(false)
    vi.useFakeTimers()
    const el = document.createElement('div')

    useFormFeedback().shake(el)
    expect(el.classList.contains('form-feedback-shake')).toBe(true)

    vi.advanceTimersByTime(299)
    expect(el.classList.contains('form-feedback-shake')).toBe(true)

    vi.advanceTimersByTime(1)
    expect(el.classList.contains('form-feedback-shake')).toBe(false)
  })

  it('支持传入组件实例（取 $el）', () => {
    stubMatchMedia(false)
    vi.useFakeTimers()
    const el = document.createElement('form')

    useFormFeedback().shake({ $el: el })
    expect(el.classList.contains('form-feedback-shake')).toBe(true)
  })

  it('减少动效时跳过', () => {
    stubMatchMedia(true)
    const el = document.createElement('div')

    useFormFeedback().shake(el)
    expect(el.classList.contains('form-feedback-shake')).toBe(false)
  })
})
