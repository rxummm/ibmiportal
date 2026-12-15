import http from './http'
import { unwrap } from './unwrap'

/** 节假日类型：H=节假日，W=调休上班。 */
export type HolidayDayType = 'H' | 'W'

/** 一天的节假日 / 调休安排。 */
export interface HolidayEntry {
  date: string
  nameZh: string
  nameEn: string
  dayType: HolidayDayType | string
}

/**
 * 查询某年的法定节假日与调休安排：
 * GET /portal/calendar/holidays?year=YYYY
 * -> [{ date: 'YYYY-MM-DD', nameZh, nameEn, dayType: 'H' | 'W' }]
 *
 * 门户 BFF 尚未提供该接口的代理时返回 404，
 * 日历页会降级为只显示公历 / 农历。
 */
export function fetchHolidays(year: number): Promise<HolidayEntry[]> {
  return http
    .get('/calendar/holidays', { params: { year }, skipErrorMessage: true })
    .then((res) => {
      const data = unwrap<HolidayEntry[]>(res)
      return Array.isArray(data) ? data : []
    })
}
