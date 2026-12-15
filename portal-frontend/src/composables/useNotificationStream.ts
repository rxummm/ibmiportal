import { onBeforeUnmount, onMounted } from 'vue'
import { useInterval } from './useInterval'

/**
 * 通知 SSE 订阅：GET /portal/notifications/stream（同源 Cookie 认证）。
 *
 * 服务端事件：
 * - `unread`：`{"count": N}`，未读数以服务端为准。
 * - `notification`：单条通知对象。
 * - `: ping` 心跳注释不会触发事件，仅用于保活连接。
 *
 * 连接异常时浏览器会自动重连；若连续失败 3 次或超过 30 秒没有活动，
 * 则关闭 SSE 并静默降级为每 60 秒轮询一次未读数。
 */

const STREAM_URL = '/portal/notifications/stream'
const POLL_INTERVAL = 60_000
const MAX_FAILURES = 3
const MAX_SILENCE = 30_000

/** SSE 订阅回调。 */
export interface NotificationStreamHandlers {
  onUnread?: (count: number) => void
  onNotification?: (notification: Record<string, unknown>) => void
  onPoll?: () => void
}

export function useNotificationStream({
  onUnread,
  onNotification,
  onPoll,
}: NotificationStreamHandlers = {}): void {
  let source: EventSource | null = null
  // 降级轮询同样受组件生命周期管理：卸载 / keep-alive 停用时自动停止。
  const poll = useInterval(() => onPoll?.(), POLL_INTERVAL, { immediate: false })
  let failures = 0
  let lastActivityAt = 0

  function parsePayload(event: MessageEvent): Record<string, unknown> | null {
    try {
      const payload = JSON.parse(event.data)
      return payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null
    } catch {
      return null
    }
  }

  function markActivity(): void {
    failures = 0
    lastActivityAt = Date.now()
  }

  function handleUnread(event: MessageEvent): void {
    markActivity()
    const payload = parsePayload(event)
    if (!payload) return
    const count = Number(payload.count ?? payload.COUNT)
    if (Number.isFinite(count) && count >= 0) onUnread?.(Math.floor(count))
  }

  function handleNotification(event: MessageEvent): void {
    markActivity()
    const payload = parsePayload(event)
    if (payload) onNotification?.(payload)
  }

  function stopPolling(): void {
    poll.stop()
  }

  function startPolling(): void {
    if (poll.active.value) return
    onPoll?.()
    poll.start()
  }

  function closeSource(): void {
    if (source) {
      source.close()
      source = null
    }
  }

  function handleError(): void {
    failures += 1
    const silentFor = lastActivityAt ? Date.now() - lastActivityAt : 0
    if (failures >= MAX_FAILURES || silentFor > MAX_SILENCE) {
      closeSource()
      startPolling()
    }
  }

  function connect(): void {
    if (source || typeof EventSource === 'undefined') return
    markActivity()
    try {
      source = new EventSource(STREAM_URL)
    } catch {
      startPolling()
      return
    }
    source.addEventListener('open', markActivity)
    source.addEventListener('unread', handleUnread)
    source.addEventListener('notification', handleNotification)
    source.addEventListener('error', handleError)
  }

  onMounted(connect)
  onBeforeUnmount(() => {
    closeSource()
    stopPolling()
  })
}
