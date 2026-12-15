/**
 * 日历页面的纯函数工具：
 * - 本地日期 key（不受 UTC 偏移影响）
 * - 月网格
 * - 中国法定节假日 / 调休（数据来自后端，按年份加载）
 * - 农历月日（lunar-javascript）
 */
import { shallowRef } from 'vue'
import lunar from 'lunar-javascript'
import type { HolidayEntry } from '../api/holidays'

const { Solar } = lunar

export const DAY_TYPE = Object.freeze({
  WORKDAY: 'WORKDAY',
  WEEKEND: 'WEEKEND',
  HOLIDAY: 'HOLIDAY',
} as const)

/** 日期类型：工作日 / 周末 / 法定节假日。 */
export type DayType = (typeof DAY_TYPE)[keyof typeof DAY_TYPE]

/** 月 / 周网格中的一个日期单元。 */
export interface CalendarCell {
  date: Date
  key: string
  inMonth: boolean
}

/** 某天的节假日信息。 */
export interface HolidayInfo {
  holiday: boolean
  workday: boolean
  nameZh: string
  nameEn: string
}

/** 农历信息。 */
export interface LunarInfo {
  month: number
  day: number
  monthCn: string
  dayCn: string
  text: string
}

const pad = (value: number): string => String(value).padStart(2, '0')

/** Date -> 'YYYY-MM-DD'（本地时区）。 */
export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 'YYYY-MM-DD' -> 本地 Date；非法输入返回 null。 */
export function parseDateKey(key: string | null | undefined): Date | null {
  const [year, month, day] = String(key || '')
    .slice(0, 10)
    .split('-')
    .map(Number)
  if (!year || !month || !day) return null
  const date = new Date(year, month - 1, day)
  return Number.isNaN(date.getTime()) ? null : date
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

export function endOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0)
}

export function isWeekend(date: Date): boolean {
  const day = date.getDay()
  return day === 0 || day === 6
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/** 所在周的周一（本地时间，零点）。 */
export function startOfWeek(date: Date): Date {
  const offset = (date.getDay() + 6) % 7
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - offset)
}

/** 周视图的 7 个日期单元：周一为第一列。 */
export function weekCells(anchor: Date): CalendarCell[] {
  const start = startOfWeek(anchor)
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)
    return { date, key: toDateKey(date), inMonth: true }
  })
}

/** 闭区间内的所有日期（本地时间，逐日递增）。 */
export function eachDate(from: Date, to: Date): Date[] {
  const days: Date[] = []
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
export function monthCells(monthDate: Date): CalendarCell[] {
  const first = startOfMonth(monthDate)
  const daysInMonth = endOfMonth(monthDate).getDate()
  const offset = (first.getDay() + 6) % 7
  const total = Math.ceil((offset + daysInMonth) / 7) * 7
  const cells: CalendarCell[] = []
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

/** 后端节假日数据按年份保存：year -> { 'YYYY-MM-DD': HolidayEntry }。 */
const holidayByYear = shallowRef(new Map<number, Map<string, HolidayEntry>>())

/** 写入某年的节假日 / 调休数据（H=节假日，W=调休上班）。 */
export function setHolidayData(year: number, entries: HolidayEntry[]): void {
  const map = new Map<string, HolidayEntry>()
  for (const entry of Array.isArray(entries) ? entries : []) {
    const key = String(entry?.date || '').slice(0, 10)
    if (key) map.set(key, entry)
  }
  const next = new Map(holidayByYear.value)
  next.set(year, map)
  holidayByYear.value = next
}

/** 接口失败时清空该年份数据：日历只保留公历 / 农历，不再显示节假日标记。 */
export function clearHolidayData(year: number): void {
  if (!holidayByYear.value.has(year)) return
  const next = new Map(holidayByYear.value)
  next.delete(year)
  holidayByYear.value = next
}

/**
 * 某天的节假日信息：
 * { holiday, workday, nameZh, nameEn }。
 * 数据来自后端；没有数据时按普通工作日 / 周末处理。
 */
export function holidayInfo(date: Date): HolidayInfo {
  const key = toDateKey(date)
  const entry = holidayByYear.value.get(date.getFullYear())?.get(key)
  const holiday = entry?.dayType === 'H'
  return {
    holiday,
    workday: entry?.dayType === 'W' ? true : !isWeekend(date),
    nameZh: holiday ? entry?.nameZh || '' : '',
    nameEn: holiday ? entry?.nameEn || '' : '',
  }
}

/** 工作日的统一分类：法定节假日优先，其次是休息日，调休上班按工作日。 */
export function dayType(date: Date): DayType {
  const info = holidayInfo(date)
  if (info.holiday) return DAY_TYPE.HOLIDAY
  if (isWeekend(date) && !info.workday) return DAY_TYPE.WEEKEND
  return DAY_TYPE.WORKDAY
}

const lunarCache = new Map<string, LunarInfo | null>()

/** 计算单日农历信息；lunar-javascript 缺失或日期越界时返回 null。 */
function buildLunarInfo(date: Date): LunarInfo | null {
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
export function lunarInfo(date: Date): LunarInfo | null {
  const key = toDateKey(date)
  if (lunarCache.has(key)) return lunarCache.get(key) ?? null

  const info = buildLunarInfo(date)
  lunarCache.set(key, info)
  return info
}
