/**
 * 会话过期相关的纯函数：解析过期时间、计算剩余毫秒、格式化倒计时。
 * 顶栏倒计时与自动登出共用，方便单独测试。
 */

/** 过期时间的原始值：毫秒时间戳、ISO 字符串或空值。 */
export type ExpiryValue = number | string | null | undefined

const pad = (value: number): string => String(value).padStart(2, '0')

/** 过期时间支持毫秒时间戳或 ISO 字符串；非法值返回 0 表示未知。 */
export function parseExpiry(value: ExpiryValue): number {
  if (!value) return 0
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const time = Date.parse(value)
  return Number.isNaN(time) ? 0 : time
}

/** 距过期的剩余毫秒：未知返回 null，已过期返回 0。 */
export function remainingMs(expiresAt: ExpiryValue, now: number = Date.now()): number | null {
  const expiry = parseExpiry(expiresAt)
  if (!expiry) return null
  return Math.max(0, expiry - now)
}

/** 倒计时文案：总是 时:分:秒，小时可以超过 24。 */
export function formatRemaining(ms: number | string | null | undefined): string {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
}
