import { computed, ref } from 'vue'
import type { Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  batchDeleteOrders,
  deleteOrder,
  exportOrders,
  fetchOrderImportTemplate,
  importOrders,
} from '../api/data'
import type { FilterParams } from '../api/data'
import { useSessionStore } from '../stores/session'
import { saveBlob, saveBlobResponse } from '../utils/download'
import { buildImportErrorCsv } from '../utils/csv'
import type { ImportErrorItem } from '../utils/csv'
import type { OrderFilters } from './useOrderFilters'

/** 动态表格行：字段来自后端，值类型不固定。 */
type TableRow = Record<string, unknown>

/** RecordTable 暴露的删除 / 批量操作相关方法。 */
export interface OrderTableActions {
  reload: () => Promise<void>
  reloadAfterDelete: (deleted?: number) => Promise<void>
  clearSelection?: () => void
}

/** 从动态行里取订单号：只接受非空字符串或有限数字。 */
function toOrderId(value: unknown): string | number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value !== '') return value
  return null
}

export function useOrderActions(options: {
  tableRef: Ref<OrderTableActions | null>
  normalizeFilters: () => OrderFilters
  filtersValid: (filters: OrderFilters) => boolean
  columnLabelKeys: Record<string, string>
}) {
  const { t } = useI18n()
  const session = useSessionStore()

  const exporting = ref(false)
  const importing = ref(false)
  const templateDownloading = ref(false)
  const deletingId = ref('')
  const batchDeleting = ref(false)
  const selectedRows = ref<TableRow[]>([])

  const selectedIds = computed<Array<string | number>>(() =>
    selectedRows.value
      .map((row) => toOrderId(row?.orderId))
      .filter((id): id is string | number => id !== null),
  )

  function handleSelectionChange(rows: TableRow[]) {
    selectedRows.value = Array.isArray(rows) ? rows : []
  }

  /* ---------------- Excel 导出 / 导入 ---------------- */
  /** 用当前筛选条件导出 xlsx，并触发浏览器下载。 */
  async function handleExport() {
    const filters = options.normalizeFilters()
    if (!options.filtersValid(filters)) return
    exporting.value = true
    try {
      const response = await exportOrders(session.serverId, filters as FilterParams)
      saveBlobResponse(response, 'orders.xlsx')
      ElMessage.success(t('orders.exportSuccess'))
    } catch {
      // 错误提示由 Axios 拦截器统一展示
    } finally {
      exporting.value = false
    }
  }

  /** 下载导入模板（blob），文件名优先取后端响应头。 */
  async function handleDownloadTemplate() {
    templateDownloading.value = true
    try {
      const response = await fetchOrderImportTemplate(session.serverId)
      saveBlobResponse(response, 'orders-import-template.xlsx')
      ElMessage.success(t('orders.templateDownloaded'))
    } catch {
      // 错误提示由 Axios 拦截器统一展示
    } finally {
      templateDownloading.value = false
    }
  }

  /** 失败行导出为 CSV（带 BOM，Excel 打开中文不乱码）。 */
  function exportImportErrors(errors: ImportErrorItem[]): number {
    const headerLabels = Object.fromEntries(
      Object.entries(options.columnLabelKeys).map(([key, labelKey]) => [key, t(labelKey)]),
    )
    const csv = buildImportErrorCsv(errors, {
      rowLabel: t('orders.importErrorRow'),
      reasonLabel: t('orders.importErrorReason'),
      headerLabels,
    })
    if (!csv) return 0
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
    saveBlob(
      new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }),
      `orders-import-errors-${stamp}.csv`,
    )
    return errors.length
  }

  async function handleImport(upload: { file: File }) {
    importing.value = true
    try {
      const result = await importOrders(session.serverId, upload.file)
      const imported = Number(result?.imported) || 0
      const failed = Number(result?.failed) || 0
      const message = t('orders.importResult', { imported, failed })
      if (failed > 0) ElMessage.warning(message)
      else ElMessage.success(message)

      // 后端 errors.values 的实际结构随导入实现而变（数组或对象），CSV 工具按对象字段处理。
      const errors = Array.isArray(result?.errors)
        ? (result.errors.filter(Boolean) as ImportErrorItem[])
        : []
      if (errors.length) {
        const count = exportImportErrors(errors)
        if (count) ElMessage.info(t('orders.importErrorsExported', { count }))
      }
      await options.tableRef.value?.reload()
    } catch {
      // 错误提示由 Axios 拦截器统一展示
    } finally {
      importing.value = false
    }
  }

  /* ---------------- 多选 / 批量删除 ---------------- */
  async function handleBatchDelete() {
    const ids = selectedIds.value
    if (!ids.length) return
    try {
      await ElMessageBox.confirm(
        t('orders.batchDeleteConfirm', { count: ids.length }),
        t('orders.batchDeleteTitle'),
        {
          type: 'warning',
          confirmButtonText: t('orders.batchDelete'),
          cancelButtonText: t('common.cancel'),
        },
      )
    } catch {
      return
    }

    batchDeleting.value = true
    try {
      await batchDeleteOrders(session.serverId, ids)
      ElMessage.success(t('orders.batchDeleteSuccess', { count: ids.length }))
      options.tableRef.value?.clearSelection?.()
      await options.tableRef.value?.reloadAfterDelete(ids.length)
    } catch {
      // 错误提示由 Axios 拦截器统一展示
    } finally {
      batchDeleting.value = false
    }
  }

  /* ---------------- 单条删除 ---------------- */
  /** 删除订单：二次确认后调用 BFF，成功刷新当前页；失败提示由拦截器负责。 */
  async function handleDelete(row: TableRow) {
    const orderId = toOrderId(row?.orderId)
    if (orderId === null) return
    try {
      await ElMessageBox.confirm(t('orders.deleteConfirm', { orderId }), t('orders.deleteTitle'), {
        type: 'warning',
        confirmButtonText: t('orders.delete'),
        cancelButtonText: t('common.cancel'),
      })
    } catch {
      return
    }

    deletingId.value = String(orderId)
    try {
      await deleteOrder(session.serverId, orderId)
      ElMessage.success(t('orders.deleteSuccess'))
      await options.tableRef.value?.reloadAfterDelete()
    } catch {
      // 错误提示由 Axios 拦截器统一展示
    } finally {
      deletingId.value = ''
    }
  }

  return {
    exporting,
    importing,
    templateDownloading,
    deletingId,
    batchDeleting,
    selectedRows,
    selectedIds,
    handleSelectionChange,
    handleExport,
    handleDownloadTemplate,
    handleImport,
    handleBatchDelete,
    handleDelete,
  }
}
