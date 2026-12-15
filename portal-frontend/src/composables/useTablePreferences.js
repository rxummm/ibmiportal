import { ref, watch } from 'vue'
import { STORAGE_KEYS } from '../constants/storageKeys'
import { readJson, readString, writeJson, writeString } from '../utils/storage'

/** 行密度档位，与 el-table 的 size 取值一致。 */
export const TABLE_DENSITIES = ['small', 'default', 'large']

function normalizeDensity(value) {
  return TABLE_DENSITIES.includes(value) ? value : 'default'
}

// 行密度是全局偏好：同一页面多个表格共享同一状态，切换后立即同步。
const density = ref(normalizeDensity(readString(STORAGE_KEYS.tableDensity)))
// 同步写回：切换后立即持久化，多个表格控件也立刻共享同一状态。
watch(density, (value) => writeString(STORAGE_KEYS.tableDensity, value), { flush: 'sync' })

/**
 * 表格偏好：行密度（全局持久化） + 列宽（按 tableId 持久化）。
 *
 * 列宽来自 el-table 的 header-dragend 事件，key 使用 column.property；
 * 没有 tableId 的表格不写存储，保持原有行为。
 */
export function useTablePreferences(tableId = '') {
  const widths = ref(readWidths(tableId))

  function readWidths(id) {
    if (!id) return {}
    const all = readJson(STORAGE_KEYS.tableColumnWidths, {})
    const saved = all?.[id]
    return saved && typeof saved === 'object' ? { ...saved } : {}
  }

  /** 保存过的列宽优先，否则使用列声明的宽度（可能为 undefined）。 */
  function columnWidth(key, fallback) {
    const saved = Number(widths.value[key])
    if (Number.isFinite(saved) && saved > 0) return saved
    return fallback
  }

  function handleHeaderDragend(newWidth, _oldWidth, column) {
    if (!tableId) return
    const key = column?.property
    if (!key || !Number.isFinite(newWidth)) return
    const all = readJson(STORAGE_KEYS.tableColumnWidths, {})
    all[tableId] = { ...(all[tableId] || {}), [key]: Math.round(newWidth) }
    writeJson(STORAGE_KEYS.tableColumnWidths, all)
    widths.value = all[tableId]
  }

  /** 清除该表格保存的列宽，恢复列声明值。 */
  function resetColumnWidths() {
    if (!tableId) return
    const all = readJson(STORAGE_KEYS.tableColumnWidths, {})
    delete all[tableId]
    writeJson(STORAGE_KEYS.tableColumnWidths, all)
    widths.value = {}
  }

  return { density, widths, columnWidth, handleHeaderDragend, resetColumnWidths }
}
