/**
 * Intl 数字/金额格式化：locale 由调用方传入当前 i18n 语言。
 * 非法数字统一返回 '-'，避免页面出现 NaN。
 */

/** 可格式化的数字入参。 */
export type NumberInput = number | string | null | undefined

export function formatNumber(
  value: NumberInput,
  locale?: string,
  options?: Intl.NumberFormatOptions,
): string {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return '-'
  try {
    return new Intl.NumberFormat(locale || undefined, options).format(number)
  } catch {
    return String(number)
  }
}

/** 金额：固定两位小数，千分位跟随 locale。 */
export function formatAmount(value: NumberInput, locale?: string): string {
  return formatNumber(value, locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}
