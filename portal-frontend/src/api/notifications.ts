import http from './http'
import { unwrap } from './unwrap'

/**
 * 通知行：后端列名为大写（ID / USERNAME / TITLE / CONTENT / LINK / READ_FLAG / CREATED_AT），
 * 大小写归一化在组件里完成，这里保持原始记录。
 */
export type NotificationRow = Record<string, unknown>

/** 通知分页结构；生成契约只声明为 Map<String,Object>，字段按运行时为准。 */
export interface NotificationPage {
  content?: NotificationRow[]
  page?: number
  size?: number
  totalElements?: number
  [key: string]: unknown
}

export interface NotificationQuery {
  page?: number
  size?: number
}

/**
 * 通知列表（BFF 代理 /portal/notifications）：
 * { content: [{ ID, USERNAME, TITLE, CONTENT, LINK, READ_FLAG, CREATED_AT }], page, size, totalElements }
 *
 * 列名大小写由后端决定，归一化在组件里完成；加载失败由面板内联提示，不弹全局消息。
 */
export function fetchNotifications({
  page = 0,
  size = 10,
}: NotificationQuery = {}): Promise<NotificationPage> {
  return http
    .get('/notifications', { params: { page, size }, skipErrorMessage: true })
    .then((res) => {
      const data = unwrap<unknown>(res)
      return data && typeof data === 'object' ? (data as NotificationPage) : {}
    })
}

/** 未读数：{ count: N }。顶栏徽标失败时静默，不打扰用户。 */
export function fetchUnreadCount(): Promise<number> {
  return http.get('/notifications/unread-count', { skipErrorMessage: true }).then((res) => {
    const data = unwrap<Record<string, unknown> | number>(res)
    const value =
      data && typeof data === 'object'
        ? ((data as Record<string, unknown>).count ?? (data as Record<string, unknown>).COUNT)
        : data
    const count = Number(value)
    return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0
  })
}

/** 标记单条通知为已读。 */
export function markNotificationRead(id: string | number): Promise<unknown> {
  return http
    .post(`/notifications/${encodeURIComponent(id)}/read`)
    .then((res) => unwrap<unknown>(res))
}

/** 全部标记为已读。 */
export function markAllNotificationsRead(): Promise<unknown> {
  return http.post('/notifications/read-all').then((res) => unwrap<unknown>(res))
}
