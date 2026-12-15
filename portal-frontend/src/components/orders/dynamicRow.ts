/**
 * 后端动态行（历史 / 附件）：字段名不固定，在边界处统一按 unknown 收窄。
 * 详情抽屉与附件组件共用这些取值辅助，避免各自维护一套字段兼容逻辑。
 */

export type DynamicRow = Record<string, unknown>

/** 依次取第一个非空字段，等价于原来的 `a || b || c` 链。 */
export function firstValue(row: DynamicRow | null | undefined, keys: string[]): unknown {
  if (!row) return undefined
  for (const key of keys) {
    const value = row[key]
    if (value) return value
  }
  return undefined
}

/** 依次取第一个非 null/undefined 字段，等价于原来的 `a ?? b ?? c` 链。 */
export function firstDefined(row: DynamicRow | null | undefined, keys: string[]): unknown {
  if (!row) return undefined
  for (const key of keys) {
    const value = row[key]
    if (value !== undefined && value !== null) return value
  }
  return undefined
}

/** 表格里展示动态值：空值统一显示 '-'。 */
export function displayValue(value: unknown): string {
  return value === null || value === undefined || value === '' ? '-' : String(value)
}
