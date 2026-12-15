/** 时间/日期展示：统一走 Intl.DateTimeFormat，无法解析时原样返回后端字符串。 */
export function formatDateTime(value, locale = 'zh-CN') {
  if (value === null || value === undefined || value === '') return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
      date,
    )
  } catch {
    return date.toLocaleString(locale)
  }
}

/** 把 scope 字符串拆成标签列表，如 "ibmi.read orders.read"。 */
export function splitScope(scope) {
  if (!scope) return []
  return String(scope)
    .split(/[\s,]+/)
    .filter(Boolean)
}
