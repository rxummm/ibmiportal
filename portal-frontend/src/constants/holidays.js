/**
 * 2026 年中国法定节假日 / 调休上班静态表（兜底数据）。
 *
 * 数据来源：2026 年官方节假日安排（国务院办公厅节假日通知）对应的公开日历数据，
 * 与 npm 包 chinese-days 内置的数据保持一致。页面正常情况下优先使用
 * chinese-days 自动判断；只有该包缺少对应年份数据或调用失败时才回退到这里。
 *
 * 注意：这里只影响日历标记和同步内容，不参与任何权限判断。
 */

/** [起始日期, 结束日期, 中文名, 英文名] */
const HOLIDAY_RANGES = [
  ['2026-01-01', '2026-01-03', '元旦', "New Year's Day"],
  ['2026-02-15', '2026-02-23', '春节', 'Spring Festival'],
  ['2026-04-04', '2026-04-06', '清明节', 'Qingming Festival'],
  ['2026-05-01', '2026-05-05', '劳动节', 'Labour Day'],
  ['2026-06-19', '2026-06-21', '端午节', 'Dragon Boat Festival'],
  ['2026-09-25', '2026-09-27', '中秋节', 'Mid-Autumn Festival'],
  ['2026-10-01', '2026-10-07', '国庆节', 'National Day'],
]

/** 法定节假日期间调休上班的周末。 */
const WORKDAY_KEYS = [
  '2026-01-04',
  '2026-02-14',
  '2026-02-28',
  '2026-05-09',
  '2026-09-20',
  '2026-10-10',
]

function dateKey(date) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function expandRanges() {
  const map = {}
  for (const [from, to, zh, en] of HOLIDAY_RANGES) {
    const cursor = new Date(`${from}T00:00:00`)
    const end = new Date(`${to}T00:00:00`)
    while (cursor <= end) {
      map[dateKey(cursor)] = { zh, en }
      cursor.setDate(cursor.getDate() + 1)
    }
  }
  return map
}

/** { 'YYYY-MM-DD': { zh, en } } */
export const STATIC_HOLIDAYS = expandRanges()

/** 调休上班的周末日期，当天按工作日处理。 */
export const STATIC_WORKDAYS = new Set(WORKDAY_KEYS)
