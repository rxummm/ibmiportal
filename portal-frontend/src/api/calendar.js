import http from './http'
import { unwrap } from './unwrap'

const enc = (value) => encodeURIComponent(value)

/**
 * 读取指定服务器在日期范围内的日历记录：
 * GET /portal/servers/{serverId}/calendar?from=YYYY-MM-DD&to=YYYY-MM-DD
 * -> [{ calDate, dayType: 'WORKDAY' | 'WEEKEND' | 'HOLIDAY', holidayName, lunarDate, eventNote, syncedAt }]
 *
 * 错误由页面统一处理（403 无权限 / 404 无能力），这里不再弹全局提示。
 */
export function fetchCalendar(serverId, from, to) {
  return http
    .get(`/servers/${enc(serverId)}/calendar`, {
      params: { from, to },
      skipErrorMessage: true,
    })
    .then((res) => {
      const data = unwrap(res)
      return Array.isArray(data) ? data : []
    })
}

/**
 * 把日期范围内的节假日与农历数据写入 IBM i：
 * POST /portal/servers/{serverId}/calendar/sync
 * body { from, to, includeWeekends, holidays: [{ date, name }], lunar: { 'YYYY-MM-DD': '农历' } }
 * -> { total, workdays, weekends, holidays }
 *
 * 需要 calendar.write 权限，普通用户会收到 403。
 */
export function syncCalendar(serverId, payload) {
  return http
    .post(`/servers/${enc(serverId)}/calendar/sync`, payload, { skipErrorMessage: true })
    .then((res) => unwrap(res) || {})
}

/**
 * 保存（或清除）某一天的事件备注：
 * POST /portal/servers/{serverId}/calendar/event
 * body { date: 'YYYY-MM-DD', note: '最多 200 字，空字符串表示清除' }
 * -> { calDate, dayType, holidayName, lunarDate, eventNote, syncedAt }
 *
 * 错误由页面统一处理（403 无权限 / 404 无能力），这里不再弹全局提示。
 */
export function saveCalendarEvent(serverId, { date, note }) {
  return http
    .post(`/servers/${enc(serverId)}/calendar/event`, { date, note }, { skipErrorMessage: true })
    .then((res) => unwrap(res) || {})
}
