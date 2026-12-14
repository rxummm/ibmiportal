import http from './http'
import { unwrap } from './unwrap'

/**
 * 通知列表（BFF 代理 /portal/notifications）：
 * { content: [{ ID, USERNAME, TITLE, CONTENT, LINK, READ_FLAG, CREATED_AT }], page, size, totalElements }
 *
 * 列名大小写由后端决定，归一化在组件里完成；加载失败由面板内联提示，不弹全局消息。
 */
export function fetchNotifications({ page = 0, size = 10 } = {}) {
  return http
    .get('/notifications', { params: { page, size }, skipErrorMessage: true })
    .then((res) => {
      const data = unwrap(res)
      return data && typeof data === 'object' ? data : {}
    })
}

/** 未读数：{ count: N }。顶栏徽标失败时静默，不打扰用户。 */
export function fetchUnreadCount() {
  return http.get('/notifications/unread-count', { skipErrorMessage: true }).then((res) => {
    const data = unwrap(res)
    const value = data && typeof data === 'object' ? data.count ?? data.COUNT : data
    const count = Number(value)
    return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0
  })
}

/** 标记单条通知为已读。 */
export function markNotificationRead(id) {
  return http
    .post(`/notifications/${encodeURIComponent(id)}/read`)
    .then((res) => unwrap(res))
}

/** 全部标记为已读。 */
export function markAllNotificationsRead() {
  return http.post('/notifications/read-all').then((res) => unwrap(res))
}
