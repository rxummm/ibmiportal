import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { Ref } from 'vue'
import { useTimeout } from './useTimeout'

/** 网络恢复提示的展示时长（毫秒）。 */
export const ONLINE_RESTORED_NOTICE_MS = 3000

export interface OnlineStatus {
  /** 当前是否联网。 */
  online: Ref<boolean>
  /** 刚恢复联网：用于短暂展示“网络已恢复”提示。 */
  restored: Ref<boolean>
}

/**
 * 浏览器网络状态：监听 online / offline 事件。
 * 恢复联网后 restored 置为 true，并在短时间后自动复位。
 */
export function useOnlineStatus(): OnlineStatus {
  const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
  const restored = ref(false)
  const restoredTimer = useTimeout(
    () => {
      restored.value = false
    },
    ONLINE_RESTORED_NOTICE_MS,
    { immediate: false },
  )

  function handleOnline(): void {
    online.value = true
    restored.value = true
    restoredTimer.start()
  }

  function handleOffline(): void {
    online.value = false
    restored.value = false
    restoredTimer.stop()
  }

  onMounted(() => {
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
  })

  onBeforeUnmount(() => {
    window.removeEventListener('online', handleOnline)
    window.removeEventListener('offline', handleOffline)
  })

  return { online, restored }
}
