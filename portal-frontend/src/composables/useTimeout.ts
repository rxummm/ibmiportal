import { getCurrentInstance, onActivated, onDeactivated, onUnmounted, readonly, ref } from 'vue'
import type { Ref } from 'vue'
import type { TimerOptions } from './useInterval'

/** useTimeout 返回的控制器。 */
export interface TimeoutController {
  /** 是否有一个尚未触发的定时器。 */
  readonly pending: Readonly<Ref<boolean>>
  /** 开始计时；可传入本次使用的毫秒数覆盖构造时的 delay。 */
  start: (overrideDelay?: number) => void
  /** 清除定时器。 */
  stop: () => void
  /** 重新开始计时（等价于先 stop 再 start）。 */
  restart: (overrideDelay?: number) => void
}

/**
 * 受组件生命周期管理的 setTimeout。
 *
 * - 组件卸载（onUnmounted）时自动清除；
 * - keep-alive 页面停用（onDeactivated）时暂停并记录剩余时间，重新激活（onActivated）后继续；
 * - 在组件 setup 之外（如 store、普通函数）调用时不注册生命周期，仍可手动 start / stop。
 */
export function useTimeout(
  callback: () => void,
  delay: number,
  options: TimerOptions = {},
): TimeoutController {
  const { immediate = true } = options
  const pending = ref(false)
  const initialDelay = Math.max(0, delay)
  let timer: ReturnType<typeof setTimeout> | null = null
  // 本轮剩余时间与开始时刻：keep-alive 停用后据此续跑。
  let remaining = initialDelay
  let startedAt = 0
  // keep-alive 停用期间不启动计时；激活后按剩余时间（或停用期间的新请求）恢复。
  let pausedByDeactivation = false
  let resumeDelay: number | null = null

  function clear(): void {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    pending.value = false
  }

  function arm(ms: number): void {
    clear()
    remaining = ms
    startedAt = Date.now()
    timer = setTimeout(() => {
      timer = null
      remaining = 0
      pending.value = false
      callback()
    }, ms)
    pending.value = true
  }

  function start(overrideDelay?: number): void {
    const ms = Math.max(0, overrideDelay ?? initialDelay)
    if (pausedByDeactivation) {
      resumeDelay = ms
      return
    }
    resumeDelay = null
    arm(ms)
  }

  function stop(): void {
    resumeDelay = null
    remaining = 0
    clear()
  }

  function restart(overrideDelay?: number): void {
    start(overrideDelay)
  }

  if (getCurrentInstance()) {
    onUnmounted(stop)
    onDeactivated(() => {
      pausedByDeactivation = true
      if (timer === null) return
      resumeDelay = Math.max(0, remaining - (Date.now() - startedAt))
      clear()
    })
    onActivated(() => {
      pausedByDeactivation = false
      if (resumeDelay === null) return
      const ms = resumeDelay
      resumeDelay = null
      arm(ms)
    })
  }

  if (immediate) start()

  return { pending: readonly(pending), start, stop, restart }
}
