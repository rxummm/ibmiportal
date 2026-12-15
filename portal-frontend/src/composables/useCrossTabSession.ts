import { onBeforeUnmount, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useSessionStore } from '../stores/session'
import { useTagsStore } from '../stores/tags'
import { STORAGE_KEYS } from '../constants/storageKeys'
import { parseExpiry } from '../utils/session'

/**
 * 多标签页会话同步。
 *
 * 同一个浏览器里打开多个标签页时，一处登出或续期要让其他标签页立即跟上，
 * 否则旧标签页会拿着已经失效的会话继续发请求。优先使用 BroadcastChannel，
 * 不支持时退回 localStorage 的 storage 事件。
 */
export type CrossTabSessionEvent = { type: 'logout' } | { type: 'renewed'; expiresAt: string }

/** 线上传输的消息：附带来源标签页 id，避免发送方收到自己的广播。 */
interface CrossTabMessage {
  type: CrossTabSessionEvent['type']
  expiresAt?: string
  source: string
  at: number
}

const CHANNEL_NAME = 'ibmiportal-session'
// 每个标签页一个随机 id；仅用于过滤自己的广播，不做持久化。
const TAB_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

/** 把过期时间换算成 applyExpiresIn 需要的剩余秒数；未知或已过期返回 0。 */
export function expiresInSeconds(expiresAt: string, now: number = Date.now()): number {
  const expiry = parseExpiry(expiresAt)
  if (!expiry) return 0
  return Math.max(0, Math.floor((expiry - now) / 1000))
}

/** 把任意消息收窄成可处理的会话事件；来源是自己时返回 null。 */
function normalizeMessage(raw: unknown): CrossTabSessionEvent | null {
  if (!raw || typeof raw !== 'object') return null
  const message = raw as Partial<CrossTabMessage>
  if (message.source === TAB_ID) return null
  if (message.type === 'logout') return { type: 'logout' }
  if (message.type === 'renewed' && typeof message.expiresAt === 'string') {
    return { type: 'renewed', expiresAt: message.expiresAt }
  }
  return null
}

function normalizeStored(raw: string | null): CrossTabSessionEvent | null {
  if (!raw) return null
  try {
    return normalizeMessage(JSON.parse(raw))
  } catch {
    // 非法 JSON（被其他代码写坏）时忽略。
    return null
  }
}

/** 广播会话事件：优先 BroadcastChannel，不支持时写 localStorage 触发 storage 事件。 */
export function broadcastSessionEvent(event: CrossTabSessionEvent): void {
  if (typeof window === 'undefined') return
  const base = { source: TAB_ID, at: Date.now() }
  const message: CrossTabMessage =
    event.type === 'renewed'
      ? { type: 'renewed', expiresAt: event.expiresAt, ...base }
      : { type: 'logout', ...base }

  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(CHANNEL_NAME)
    channel.postMessage(message)
    channel.close()
    return
  }

  try {
    window.localStorage.setItem(STORAGE_KEYS.sessionSync, JSON.stringify(message))
  } catch {
    // 隐私模式 / 配额不足：会话同步是增强功能，失败时静默降级。
  }
}

/**
 * 在布局组件中订阅跨标签页会话事件（挂载时开始，卸载时关闭）。
 * - logout：清空本地会话与标签并回到登录页；
 * - renewed：用新的过期时间刷新本地倒计时。
 */
export function useCrossTabSession(): void {
  const session = useSessionStore()
  const tags = useTagsStore()
  const router = useRouter()
  let channel: BroadcastChannel | null = null

  function handle(event: CrossTabSessionEvent | null): void {
    if (!event) return
    if (event.type === 'logout') {
      session.clear()
      tags.clear()
      if (router.currentRoute.value.name !== 'login') {
        void router.replace({ name: 'login' })
      }
      return
    }
    const seconds = expiresInSeconds(event.expiresAt)
    if (seconds > 0) session.applyExpiresIn(seconds)
  }

  function handleStorage(event: StorageEvent): void {
    if (event.key !== STORAGE_KEYS.sessionSync) return
    handle(normalizeStored(event.newValue))
  }

  onMounted(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME)
      channel.addEventListener('message', (event: MessageEvent) => {
        handle(normalizeMessage(event.data))
      })
    }
    // 始终监听 storage：既覆盖旧浏览器回退，也便于测试与手工同步。
    window.addEventListener('storage', handleStorage)
  })

  onBeforeUnmount(() => {
    channel?.close()
    channel = null
    window.removeEventListener('storage', handleStorage)
  })
}
