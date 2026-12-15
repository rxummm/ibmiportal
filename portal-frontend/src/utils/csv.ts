/**
 * 导入失败行的 CSV 生成：errors 形如 [{ row, reason, values }]。
 * 表头文案由调用方传入（走 i18n），列取所有失败行 values 的并集并保持首次出现顺序。
 */

/** 单条导入失败记录。 */
export interface ImportErrorItem {
  row?: number | string
  reason?: string
  values?: Record<string, unknown>
}

/** buildImportErrorCsv 的可选参数。 */
export interface BuildImportErrorCsvOptions {
  rowLabel?: string
  reasonLabel?: string
  headerLabels?: Record<string, string>
}

function escapeCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

/**
 * @returns CSV 文本（不含 BOM，调用方可自行添加）
 */
export function buildImportErrorCsv(
  errors: ImportErrorItem[] | null | undefined,
  options: BuildImportErrorCsvOptions = {},
): string {
  const list = Array.isArray(errors) ? errors.filter(Boolean) : []
  if (!list.length) return ''

  const { rowLabel = 'row', reasonLabel = 'reason', headerLabels = {} } = options
  const columns: string[] = []
  for (const item of list) {
    for (const key of Object.keys(item?.values || {})) {
      if (!columns.includes(key)) columns.push(key)
    }
  }

  const header = [rowLabel, reasonLabel, ...columns.map((key) => headerLabels[key] || key)]
  const lines: Array<Array<string | number>> = [header]
  for (const item of list) {
    lines.push([
      item?.row ?? '',
      item?.reason ?? '',
      ...columns.map((key) => (item?.values?.[key] ?? '') as string | number),
    ])
  }
  return lines
    .map((line) => line.map(escapeCell).join(','))
    .join('\r\n')
}
