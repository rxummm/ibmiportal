/**
 * 表单校验失败的动效反馈。
 *
 * shake(el) 给目标元素加 300ms 的抖动 class（样式定义在 common.css）。
 * 兼容传入组件实例（取其 $el）或原生 HTMLElement。
 * 系统开启“减少动效”时直接跳过。
 */

const SHAKE_CLASS = 'form-feedback-shake'
const SHAKE_DURATION = 300

interface ElementLike {
  $el?: unknown
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function resolveElement(target: unknown): HTMLElement | null {
  if (typeof HTMLElement === 'undefined') return null
  if (target instanceof HTMLElement) return target
  const el = (target as ElementLike | null | undefined)?.$el
  return el instanceof HTMLElement ? el : null
}

export function useFormFeedback() {
  // 每个元素只保留一个定时器，连续校验失败时重新计时而不是叠加。
  const timers = new WeakMap<HTMLElement, number>()

  function shake(target: unknown): void {
    if (prefersReducedMotion()) return
    const el = resolveElement(target)
    if (!el) return

    // 先移除再强制回流，连续触发时动画才会从头播放。
    el.classList.remove(SHAKE_CLASS)
    void el.offsetWidth
    el.classList.add(SHAKE_CLASS)

    const existing = timers.get(el)
    if (existing) window.clearTimeout(existing)
    const timer = window.setTimeout(() => {
      el.classList.remove(SHAKE_CLASS)
      timers.delete(el)
    }, SHAKE_DURATION)
    timers.set(el, timer)
  }

  return { shake }
}
