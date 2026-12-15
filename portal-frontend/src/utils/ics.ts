/**
 * 纯前端 ICS 生成：把日历事件导出为 iCalendar（RFC 5545）文件。
 * 不依赖后端，可在浏览器里直接下载。
 */

/** 导出的事件条目：date 必填，其余字段可选。 */
export interface IcsEvent {
  date?: string
  summary?: string
  title?: string
  description?: string
  category?: string
  remindAt?: string
}

/** buildIcs 的可选参数。 */
export interface BuildIcsOptions {
  now?: Date
  calendarName?: string
  uidDomain?: string
}

const CRLF = '\r\n'
const pad = (value: number): string => String(value).padStart(2, '0')

/** 转义 TEXT 类型字段：反斜杠、分号、逗号与换行。 */
export function escapeIcsText(value: unknown): string {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

/** 按 75 字符折行，续行以空格开头。 */
export function foldIcsLine(line: unknown, limit = 75): string {
  const text = String(line ?? '')
  if (text.length <= limit) return text
  const parts: string[] = []
  let chunk = ''
  for (const char of text) {
    if (chunk.length >= limit) {
      parts.push(chunk)
      chunk = char
    } else {
      chunk += char
    }
  }
  parts.push(chunk)
  return parts.join(`${CRLF} `)
}

/** 'YYYY-MM-DD' -> 'YYYYMMDD'。 */
export function formatIcsDate(value: unknown): string {
  const key = String(value ?? '').slice(0, 10)
  return key.replace(/-/g, '')
}

/** Date / 可解析时间 -> UTC 'YYYYMMDDTHHMMSSZ'。 */
export function formatIcsDateTime(value: Date | string | number): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  )
}

/**
 * 生成 ICS 文本。
 */
export function buildIcs(
  events: IcsEvent[] | null | undefined,
  options: BuildIcsOptions = {},
): string {
  const { now = new Date(), calendarName = '', uidDomain = 'ibmiportal.local' } = options
  const stamp = formatIcsDateTime(now) || formatIcsDateTime(new Date())
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//IBM i Portal//Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ]
  if (calendarName) lines.push(`X-WR-CALNAME:${escapeIcsText(calendarName)}`)

  const list = Array.isArray(events) ? events : []
  list.forEach((event, index) => {
    const dateKey = String(event?.date ?? '').slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return
    const summary = event?.summary || event?.title || ''
    lines.push('BEGIN:VEVENT')
    lines.push(`UID:${dateKey}-${index}@${uidDomain}`)
    lines.push(`DTSTAMP:${stamp}`)
    lines.push(`DTSTART;VALUE=DATE:${formatIcsDate(dateKey)}`)
    lines.push(`SUMMARY:${escapeIcsText(summary)}`)
    if (event?.description) lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`)
    if (event?.category) lines.push(`CATEGORIES:${escapeIcsText(event.category)}`)

    if (event?.remindAt) {
      const remind = new Date(event.remindAt)
      const dayStart = new Date(`${dateKey}T00:00:00`)
      const minutes = Math.round((remind.getTime() - dayStart.getTime()) / 60000)
      if (Number.isFinite(minutes) && minutes >= 0) {
        lines.push(
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          `DESCRIPTION:${escapeIcsText(summary)}`,
          `TRIGGER:-PT${minutes}M`,
          'END:VALARM',
        )
      }
    }
    lines.push('END:VEVENT')
  })

  lines.push('END:VCALENDAR')
  return `${lines.map((line) => foldIcsLine(line)).join(CRLF)}${CRLF}`
}
