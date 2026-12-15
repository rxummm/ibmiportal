import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import enUs from 'element-plus/es/locale/lang/en'
import { useSessionStore } from '../stores/session'
import { fetchCalendar } from '../api/calendar'
import type { CalendarEntry } from '../api/calendar'
import { fetchHolidays } from '../api/holidays'
import { STORAGE_KEYS } from '../constants/storageKeys'
import { readJson, writeJson } from '../utils/storage'
import { categoryOf } from '../constants/calendarEvents'
import type { EventCategory } from '../constants/calendarEvents'
import {
  DAY_TYPE,
  clearHolidayData,
  dayType,
  endOfMonth,
  holidayInfo,
  isSameDay,
  isWeekend,
  lunarInfo,
  monthCells,
  parseDateKey,
  setHolidayData,
  startOfMonth,
  startOfWeek,
  toDateKey,
  weekCells,
} from '../utils/calendar'
import type { DayType, HolidayInfo } from '../utils/calendar'

/** 某一天在本机保存的额外信息（备注本身仍在后端）。 */
export interface CalendarEventMeta {
  category?: string
  remindAt?: string
  browserNotify?: boolean
}

export type CalendarEventMetaMap = Record<string, CalendarEventMeta>

/** 视图：month 月网格 / week 周视图 / list 日程列表。 */
export type CalendarViewMode = 'month' | 'week' | 'list'

/** 单个日期的派生信息：月网格 / 周视图共用。 */
export interface CalendarCellDetail {
  type: DayType
  holiday: boolean
  holidayName: string
  adjustedWorkday: boolean
  lunar: string
  event: string
  eventCategory: EventCategory
  hasReminder: boolean
  synced: boolean
  today: boolean
}

export interface DayCell {
  date: Date
  key: string
  inMonth: boolean
  detail: CalendarCellDetail | null
}

export interface WeekDayCell {
  date: Date
  key: string
  inMonth: boolean
  detail: CalendarCellDetail
}

/** 日程列表项。 */
export interface AgendaItem {
  date: string
  note: string
  category: EventCategory
  remindAt: string
}

/** 同步结果摘要（type 而非 interface：可直接传给 t() 的命名参数）。 */
export type SyncResultSummary = {
  total: number
  workdays: number
  weekends: number
  holidays: number
}

/** 同步对话框提交的数据。 */
export interface CalendarSyncFormPayload {
  from: string
  to: string
  includeWeekends: boolean
  holidays: Array<{ date: string; name: string }>
  lunar: Record<string, string>
}

/** 从 Axios 错误里取 HTTP 状态码；非 HTTP 错误返回 undefined。 */
export function errorStatus(error: unknown): number | undefined {
  return (error as { response?: { status?: number } } | null)?.response?.status
}

function loadEventMeta(): CalendarEventMetaMap {
  const saved = readJson<CalendarEventMetaMap>(STORAGE_KEYS.calendarEventMeta, {})
  return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
}

/**
 * 日历数据：月份 / 周锚点 / 后端记录 / 节假日 / 本机事件元数据，
 * 以及网格、日程和统计所需的派生数据。
 */
export function useCalendarData() {
  const { t, locale } = useI18n()
  const session = useSessionStore()

  const unauthorized = ref(false)
  const noCapability = ref(false)
  const loadFailed = ref(false)
  const loading = ref(false)
  const month = ref(startOfMonth(new Date()))
  const records = ref<CalendarEntry[]>([])
  const viewMode = ref<CalendarViewMode>('month')
  const weekAnchor = ref(new Date())
  const today = new Date()

  /* ---------------- 事件分类 / 提醒（本地保存） ---------------- */
  const eventMeta = ref<CalendarEventMetaMap>(loadEventMeta())
  watch(eventMeta, (value) => writeJson(STORAGE_KEYS.calendarEventMeta, value), { deep: true })

  function metaKey(dateKey: string, serverId: string = session.serverId): string {
    return `${serverId}|${dateKey}`
  }

  function metaOf(dateKey: string): CalendarEventMeta {
    return eventMeta.value[metaKey(dateKey)] || {}
  }

  const isZh = computed(() => String(locale.value).startsWith('zh'))

  /** Element Plus 内置文案（日期选择器等）跟随页面语言。 */
  const elementLocale = computed(() => (isZh.value ? zhCn : enUs))

  /* ---------------- 月份与已同步记录 ---------------- */
  const monthTitle = computed(() =>
    new Intl.DateTimeFormat(locale.value, { year: 'numeric', month: 'long' }).format(month.value),
  )

  const weekdays = computed(() => {
    const formatter = new Intl.DateTimeFormat(locale.value, { weekday: 'short' })
    // 由目标日期计算当周周一，避免硬编码某一天。
    const monday = new Date(weekAnchor.value)
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(monday)
      date.setDate(monday.getDate() + index)
      return formatter.format(date)
    })
  })

  /* ---------------- 节假日（后端按年份提供） ---------------- */
  /** 当前需要节假日数据的年份：月视图取本月，周视图再加上所在周（可能跨年）。 */
  const holidayYears = computed(() => {
    const years = new Set<number>([month.value.getFullYear()])
    if (viewMode.value === 'week') {
      const start = startOfWeek(weekAnchor.value)
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)
      years.add(start.getFullYear())
      years.add(end.getFullYear())
    }
    return Array.from(years).sort((a, b) => a - b)
  })

  // 同一年内翻月 / 翻周不需要重复请求，用年份串作为 watch 的 key。
  const holidayYearKey = computed(() => holidayYears.value.join(','))

  let holidayToken = 0

  /** 请求缺少的年份；失败时清空该年数据，只显示公历 / 农历。 */
  async function loadHolidays(): Promise<void> {
    const token = (holidayToken += 1)
    await Promise.all(
      holidayYears.value.map(async (year) => {
        try {
          const entries = await fetchHolidays(year)
          if (token === holidayToken) setHolidayData(year, entries)
        } catch {
          if (token === holidayToken) clearHolidayData(year)
        }
      }),
    )
  }

  watch(holidayYearKey, loadHolidays, { immediate: true })

  const syncedMap = computed(() => {
    const map = new Map<string, CalendarEntry>()
    for (const record of records.value) {
      const key = String(record?.calDate || '').slice(0, 10)
      if (key) map.set(key, record)
    }
    return map
  })

  /** 有事件备注的日期：'YYYY-MM-DD' -> 备注（空备注视为无事件）。 */
  const eventMap = computed(() => {
    const map = new Map<string, string>()
    for (const [key, record] of syncedMap.value) {
      const note = String(record?.eventNote || '').trim()
      if (note) map.set(key, note)
    }
    return map
  })

  const monthPrefix = computed(
    () => `${month.value.getFullYear()}-${String(month.value.getMonth() + 1).padStart(2, '0')}`,
  )

  const monthStats = computed(() => {
    const stats = { total: 0, workdays: 0, weekends: 0, holidays: 0 }
    for (const record of records.value) {
      const key = String(record?.calDate || '').slice(0, 10)
      if (!key.startsWith(monthPrefix.value)) continue
      stats.total += 1
      if (record.dayType === DAY_TYPE.WEEKEND) stats.weekends += 1
      else if (record.dayType === DAY_TYPE.HOLIDAY) stats.holidays += 1
      else stats.workdays += 1
    }
    return stats
  })

  const lastSyncedAt = computed(() => {
    let latest = ''
    let latestTime = 0
    for (const record of records.value) {
      const time = Date.parse(record?.syncedAt ?? '')
      if (Number.isFinite(time) && time > latestTime) {
        latestTime = time
        latest = record.syncedAt ?? ''
      }
    }
    return latest
  })

  function holidayName(info: HolidayInfo | null | undefined): string {
    if (!info) return ''
    return isZh.value ? info.nameZh || info.nameEn : info.nameEn || info.nameZh
  }

  function lunarLabel(date: Date): string {
    const info = lunarInfo(date)
    if (!info) return ''
    return isZh.value
      ? t('calendar.lunarDate', { month: info.monthCn, day: info.dayCn })
      : t('calendar.lunarDate', { month: info.month, day: info.day })
  }

  /** 单个日期的派生信息：月网格 / 周视图共用。 */
  function cellDetail(date: Date, key: string): CalendarCellDetail {
    const info = holidayInfo(date)
    const meta = metaOf(key)
    return {
      type: dayType(date),
      holiday: info.holiday,
      holidayName: holidayName(info),
      adjustedWorkday: isWeekend(date) && info.workday && !info.holiday,
      lunar: lunarLabel(date),
      event: eventMap.value.get(key) || '',
      eventCategory: categoryOf(meta.category),
      hasReminder: Boolean(meta.remindAt),
      synced: syncedMap.value.has(key),
      today: isSameDay(date, today),
    }
  }

  /** 月网格单元格 + 展示所需的派生信息。 */
  const dayCells = computed<DayCell[]>(() =>
    monthCells(month.value).map((cell) => ({
      ...cell,
      detail: cell.inMonth ? cellDetail(cell.date, cell.key) : null,
    })),
  )

  /* ---------------- 周视图 / 日程列表 ---------------- */
  const weekDayCells = computed<WeekDayCell[]>(() =>
    weekCells(weekAnchor.value).map((cell) => ({
      ...cell,
      detail: cellDetail(cell.date, cell.key),
    })),
  )

  const weekTitle = computed(() => {
    const start = startOfWeek(weekAnchor.value)
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)
    const formatter = new Intl.DateTimeFormat(locale.value, { month: 'short', day: 'numeric' })
    return t('calendar.weekRange', {
      from: formatter.format(start),
      to: formatter.format(end),
      year: end.getFullYear(),
    })
  })

  const rangeTitle = computed(() =>
    viewMode.value === 'week' ? weekTitle.value : monthTitle.value,
  )
  const prevRangeLabel = computed(() =>
    viewMode.value === 'week' ? t('calendar.prevWeek') : t('calendar.prevMonth'),
  )
  const nextRangeLabel = computed(() =>
    viewMode.value === 'week' ? t('calendar.nextWeek') : t('calendar.nextMonth'),
  )
  const currentRangeLabel = computed(() =>
    viewMode.value === 'week' ? t('calendar.thisWeek') : t('calendar.thisMonth'),
  )

  /** 日程列表：当前月所有带备注的日期，按日期升序。 */
  const agendaItems = computed<AgendaItem[]>(() => {
    const items: AgendaItem[] = []
    for (const [key, note] of eventMap.value) {
      if (!key.startsWith(monthPrefix.value)) continue
      const meta = metaOf(key)
      items.push({
        date: key,
        note,
        category: categoryOf(meta.category),
        remindAt: meta.remindAt || '',
      })
    }
    return items.sort((a, b) => a.date.localeCompare(b.date))
  })

  function agendaDateLabel(key: string): string {
    const date = parseDateKey(key)
    if (!date) return key
    return new Intl.DateTimeFormat(locale.value, {
      month: 'short',
      day: 'numeric',
      weekday: 'short',
    }).format(date)
  }

  /* ---------------- 年月 / 日期跳转 ---------------- */
  /** 日期选择器高亮的日期（仅用于定位，不参与数据加载）。 */
  const focusKey = ref('')
  const dateJump = ref('')

  /** 切换视图：周视图定位到当前关注日期（否则本月/今天）。 */
  function handleViewChange(mode: unknown): void {
    if (mode !== 'week') return
    const focused = parseDateKey(focusKey.value)
    const base =
      focused ||
      (monthPrefix.value === toDateKey(new Date()).slice(0, 7) ? new Date() : month.value)
    weekAnchor.value = base
  }

  function clearFocus(): void {
    focusKey.value = ''
    dateJump.value = ''
  }

  function jumpToMonth(value: unknown): void {
    const [year, monthNumber] = String(value || '')
      .split('-')
      .map(Number)
    if (!year || !monthNumber) return
    const target = new Date(year, monthNumber - 1, 1)
    if (toDateKey(target).slice(0, 7) === monthPrefix.value) return
    clearFocus()
    month.value = target
    weekAnchor.value = target
  }

  function jumpToDate(value: unknown): void {
    const date = parseDateKey(String(value ?? ''))
    if (!date) {
      focusKey.value = ''
      return
    }
    focusKey.value = toDateKey(date)
    weekAnchor.value = date
    const target = startOfMonth(date)
    if (toDateKey(target).slice(0, 7) !== monthPrefix.value) month.value = target
  }

  function shiftMonth(delta: number): void {
    clearFocus()
    month.value = new Date(month.value.getFullYear(), month.value.getMonth() + delta, 1)
  }

  /** 工具栏前后按钮：月视图翻月，周视图翻周（跨月时同步加载目标月份）。 */
  function shiftRange(delta: number): void {
    if (viewMode.value === 'week') {
      clearFocus()
      const next = new Date(
        weekAnchor.value.getFullYear(),
        weekAnchor.value.getMonth(),
        weekAnchor.value.getDate() + delta * 7,
      )
      weekAnchor.value = next
      const target = startOfMonth(next)
      if (target.getTime() !== month.value.getTime()) month.value = target
      return
    }
    shiftMonth(delta)
  }

  function goCurrentRange(): void {
    clearFocus()
    const now = new Date()
    month.value = startOfMonth(now)
    weekAnchor.value = now
  }

  /* ---------------- 加载 ---------------- */
  let loadToken = 0

  /** 周视图可能跨月：加载范围取当前月与当前周的并集，月统计仍只按月过滤。 */
  function loadRange(): [string, string] {
    let from = startOfMonth(month.value)
    let to = endOfMonth(month.value)
    if (viewMode.value === 'week') {
      const weekStart = startOfWeek(weekAnchor.value)
      const weekEnd = new Date(
        weekStart.getFullYear(),
        weekStart.getMonth(),
        weekStart.getDate() + 6,
      )
      if (weekStart < from) from = weekStart
      if (weekEnd > to) to = weekEnd
    }
    return [toDateKey(from), toDateKey(to)]
  }

  async function loadMonth(): Promise<void> {
    if (!session.serverId) return
    const token = (loadToken += 1)
    const [from, to] = loadRange()
    loading.value = true
    loadFailed.value = false
    try {
      const list = await fetchCalendar(session.serverId, from, to)
      // 快速切换月份时丢弃过期响应，避免旧月份数据覆盖新月份。
      if (token === loadToken) records.value = list
    } catch (error) {
      if (token !== loadToken) return
      records.value = []
      const status = errorStatus(error)
      if (status === 403) unauthorized.value = true
      else if (status === 404 || status === 501) noCapability.value = true
      else loadFailed.value = true
    } finally {
      if (token === loadToken) loading.value = false
    }
  }

  watch([month, viewMode, weekAnchor], loadMonth)

  return {
    // 状态
    unauthorized,
    noCapability,
    loadFailed,
    loading,
    month,
    records,
    viewMode,
    weekAnchor,
    eventMeta,
    // 基础
    isZh,
    elementLocale,
    // 派生
    monthTitle,
    weekdays,
    weekTitle,
    rangeTitle,
    prevRangeLabel,
    nextRangeLabel,
    currentRangeLabel,
    monthPrefix,
    syncedMap,
    eventMap,
    monthStats,
    lastSyncedAt,
    dayCells,
    weekDayCells,
    agendaItems,
    focusKey,
    dateJump,
    // 方法
    metaKey,
    metaOf,
    holidayName,
    lunarLabel,
    agendaDateLabel,
    handleViewChange,
    clearFocus,
    jumpToMonth,
    jumpToDate,
    shiftMonth,
    shiftRange,
    goCurrentRange,
    loadRange,
    loadMonth,
  }
}
