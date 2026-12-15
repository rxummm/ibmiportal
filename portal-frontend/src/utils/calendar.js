/**
 * 日历页面的纯函数工具：
 * - 本地日期 key（不受 UTC 偏移影响）
 * - 月网格
 * - 中国法定节假日 / 调休（chinese-days，失败时回退静态表）
 * - 农历月日（lunar-javascript）
 */
import chineseDays from 'chinese-days'
import lunar from 'lunar-javascript'
import { STATIC_HOLIDAYS, STATIC_WORKDAYS } from '../constants/holidays'

const { Solar } = lunar

export const DAY_TYPE = Object.freeze({
  WORKDAY: 'WORKDAY',
  WEEKEND: 'WEEKEND',
  HOLIDAY: 'HOLIDAY',
})

const pad = (value) => String(value).padStart(2, '0')

/** Date -> 'YYYY-MM-DD'（本地时区）。 */
export function toDateKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 'YYYY-MM-DD' -> 本地 Date；非法输入返回 null。 */
export function parseDateKey(key) {
  const [year, month, day] = String(key || '')
    .slice(0, 10)
    .split('-')
    .map(Number)
  if (!year || !month || !day) return null
  const date = new Date(year, month - 1, day)
  return Number.isNaN(date.getTime()) ? null : date
}

export function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

export function endOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0)
}

export function isWeekend(date) {
  const day = date.getDay()
  return day === 0 || day === 6
}

export function isSameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/** 所在周的周一（本地时间，零点）。 */
export function startOfWeek(date) {
  const offset = (date.getDay() + 6) % 7
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - offset)
}

/** 周视图的 7 个日期单元：周一为第一列。 */
export function weekCells(anchor) {
  const start = startOfWeek(anchor)
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)
    return { date, key: toDateKey(date), inMonth: true }
  })
}

/** 闭区间内的所有日期（本地时间，逐日递增）。 */
export function eachDate(from, to) {
  const days = []
  const cursor = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate())
  while (cursor <= end) {
    days.push(new Date(cursor))
    cursor.setDate(cursor.getDate() + 1)
  }
  return days
}

/**
 * 月网格：周一为第一列，补齐前后相邻月份，保证 7 的整数倍。
 * 返回 [{ date, key, inMonth }]。
 */
export function monthCells(monthDate) {
  const first = startOfMonth(monthDate)
  const daysInMonth = endOfMonth(monthDate).getDate()
  const offset = (first.getDay() + 6) % 7
  const total = Math.ceil((offset + daysInMonth) / 7) * 7
  const cells = []
  for (let index = 0; index < total; index += 1) {
    const dayNumber = index - offset + 1
    const date = new Date(first.getFullYear(), first.getMonth(), dayNumber)
    cells.push({
      date,
      key: toDateKey(date),
      inMonth: dayNumber >= 1 && dayNumber <= daysInMonth,
    })
  }
  return cells
}

const holidayCache = new Map()

/**
 * 某天的节假日信息：
 * { holiday, inLieu, workday, nameZh, nameEn }。
 * chinese-days 提供官方节假日/调休数据；缺失时用静态表兜底。
 */
export function holidayInfo(date) {
  const key = toDateKey(date)
  const cached = holidayCache.get(key)
  if (cached) return cached

  let holiday = false
  let inLieu = false
  let workday = !isWeekend(date)
  let nameZh = ''
  let nameEn = ''

  try {
    const detail = chineseDays.getDayDetail(date)
    holiday = chineseDays.isHoliday(date)
    inLieu = chineseDays.isInLieu(date)
    workday = chineseDays.isWorkday(date)
    // 名称格式："Spring Festival,春节,4"；无节假日数据时只有星期名。
    const parts = String(detail?.name || '').split(',')
    if (parts.length >= 2) {
      nameEn = parts[0].trim()
      nameZh = parts[1].trim()
    }
  } catch {
    // 包数据缺失或日期越界：保持默认值，下面用静态表兜底。
  }

  const staticInfo = STATIC_HOLIDAYS[key]
  if (!holiday && staticInfo) {
    holiday = true
    nameZh = staticInfo.zh
    nameEn = staticInfo.en
  }
  if (STATIC_WORKDAYS.has(key)) workday = true

  const info = { holiday, inLieu, workday, nameZh, nameEn }
  holidayCache.set(key, info)
  return info
}

/** 工作日的统一分类：法定节假日优先，其次是休息日，调休上班按工作日。 */
export function dayType(date) {
  const info = holidayInfo(date)
  if (info.holiday) return DAY_TYPE.HOLIDAY
  if (isWeekend(date) && !info.workday) return DAY_TYPE.WEEKEND
  return DAY_TYPE.WORKDAY
}

const lunarCache = new Map()

/** 计算单日农历信息；lunar-javascript 缺失或日期越界时返回 null。 */
function buildLunarInfo(date) {
  try {
    const value = Solar.fromDate(date).getLunar()
    return {
      month: Math.abs(value.getMonth()),
      day: value.getDay(),
      monthCn: value.getMonthInChinese(),
      dayCn: value.getDayInChinese(),
      text: `${value.getMonthInChinese()}月${value.getDayInChinese()}`,
    }
  } catch {
    return null
  }
}

/**
 * 农历信息：{ month, day, monthCn, dayCn, text }。
 * text 用于同步到 IBM i，例如“冬月十三”。
 */
export function lunarInfo(date) {
  const key = toDateKey(date)
  if (lunarCache.has(key)) return lunarCache.get(key)

  const info = buildLunarInfo(date)
  lunarCache.set(key, info)
  return info
}
