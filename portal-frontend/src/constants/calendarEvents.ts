/**
 * 日历事件分类：颜色全部来自 --app-* 语义变量或 Element Plus 语义类型。
 * 分类与提醒时间保存在前端（localStorage），事件备注本身仍由后端保存。
 */

/** 日历事件分类定义。 */
export interface EventCategory {
  value: string
  labelKey: string
  tagType: string
  notifyType: 'success' | 'warning' | 'info' | 'error'
  colorVar: string
}

export const EVENT_CATEGORIES: EventCategory[] = [
  {
    value: 'MEETING',
    labelKey: 'calendar.categoryValue.meeting',
    tagType: 'primary',
    notifyType: 'info',
    colorVar: 'var(--app-primary)',
  },
  {
    value: 'TASK',
    labelKey: 'calendar.categoryValue.task',
    tagType: 'success',
    notifyType: 'success',
    colorVar: 'var(--app-success)',
  },
  {
    value: 'REMINDER',
    labelKey: 'calendar.categoryValue.reminder',
    tagType: 'warning',
    notifyType: 'warning',
    colorVar: 'var(--app-warning)',
  },
  {
    value: 'OTHER',
    labelKey: 'calendar.categoryValue.other',
    tagType: 'info',
    notifyType: 'info',
    colorVar: 'var(--app-info)',
  },
]

export const DEFAULT_EVENT_CATEGORY = 'OTHER'

/** 未知分类回退到 OTHER，保证颜色和标签始终可用。 */
export function categoryOf(value: unknown): EventCategory {
  const key = String(value || '').toUpperCase()
  return (
    EVENT_CATEGORIES.find((item) => item.value === key) ||
    EVENT_CATEGORIES[EVENT_CATEGORIES.length - 1]
  )
}
