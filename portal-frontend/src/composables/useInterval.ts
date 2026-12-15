import { getCurrentInstance, onActivated, onDeactivated, onUnmounted, readonly, ref } from 'vue'
import type { Ref } from 'vue'

/** useInterval / useTimeout 的公共选项。 */
export interface TimerOptions {
  /** 创建后是否立即开始计时，默认 true。 */
  immediate?: boolean
}

/** useInterval 返回的控制器。 */
export interface IntervalController {
  /** 当前是否真的在计时：keep-alive 页面停用期间为 false。 */
  readonly active: Readonly<Ref<boolean>>
  /** 开始计时；已在计时时先清除再重新开始。 */
  start: () => void
  /** 停止计时。 */
  stop: () => void
}

/**
 * 受组件生命周期管理的 setInterval。
 *
 * - 组件卸载（onUnmounted）时自动清除，避免定时器泄漏；
 * - keep-alive 页面停用（onDeactivated）时暂停，重新激活（onActivated）时恢复；
 * - 在组件 setup 之外（如 store、普通函数）调用时不注册生命周期，仍可手动 start / stop。
 */
export function useInterval(
  callback: () => void,
  delay: number,
  options: TimerOptions = {},
): IntervalController {
  const { immediate = true } = options
  const active = ref(false)
  const interval = Math.max(0, delay)
  let timer: ReturnType<typeof setInterval> | null = null
  // keep-alive 停用期间不启动计时；激活后按停用前的状态恢复。
  let pausedByDeactivation = false
  let resumeOnActivate = false

  function clear(): void {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
    active.value = false
  }

  function start(): void {
    clear()
    if (pausedByDeactivation) {
      resumeOnActivate = true
      return
    }
    resumeOnActivate = false
    timer = setInterval(callback, interval)
    active.value = true
  }

  function stop(): void {
    resumeOnActivate = false
    clear()
  }

  if (getCurrentInstance()) {
    onUnmounted(stop)
    onDeactivated(() => {
      pausedByDeactivation = true
      resumeOnActivate = timer !== null
      clear()
    })
    onActivated(() => {
      pausedByDeactivation = false
      if (resumeOnActivate) start()
    })
  }

  if (immediate) start()

  return { active: readonly(active), start, stop }
}
