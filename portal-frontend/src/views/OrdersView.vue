<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, reactive, ref, watch } from 'vue'

// 组件名与路由 name 一致，keep-alive 的 include 才能命中缓存。
defineOptions({ name: 'orders' })
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  Delete,
  Download,
  Edit,
  Paperclip,
  Refresh,
  RefreshLeft,
  Search,
  Setting,
  Upload,
  View,
} from '@element-plus/icons-vue'
import type { AxiosRequestConfig } from 'axios'
import { useSessionStore } from '../stores/session'
import { MENU_LEVEL, useMenuStore } from '../stores/menu'
import {
  batchDeleteOrders,
  deleteOrder,
  deleteOrderAttachment,
  downloadOrderAttachment,
  exportOrders,
  fetchOrderAttachments,
  fetchOrderHistory,
  fetchOrderImportTemplate,
  fetchOrders,
  fetchOrdersCursor,
  importOrders,
  updateOrder,
  uploadOrderAttachment,
} from '../api/data'
import type { FilterParams, Order } from '../api/data'
import { STORAGE_KEYS } from '../constants/storageKeys'
import { DICTS, dictMap } from '../constants/dict'
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from '../constants/pagination'
import { readJson, writeJson } from '../utils/storage'
import { saveBlob, saveBlobResponse } from '../utils/download'
import { buildImportErrorCsv } from '../utils/csv'
import { formatAmount, formatNumber } from '../utils/intl'
import { formatDateTime } from '../utils/format'
import { useSavedFilters } from '../composables/useSavedFilters'
import type { SavedFilterView } from '../composables/useSavedFilters'
import { formDraftKey, useFormDraft } from '../composables/useFormDraft'
import type { ImportErrorItem } from '../utils/csv'
import type { DateTimeInput } from '../utils/format'
import RecordTable from '../components/RecordTable.vue'
import DictSelect from '../components/DictSelect.vue'
import SavedFilterBar from '../components/SavedFilterBar.vue'
import StatusTag from '../components/StatusTag.vue'
import TimeText from '../components/TimeText.vue'

const { t, te, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const menu = useMenuStore()
const unauthorized = ref(false)
/** RecordTable 通过 defineExpose 暴露的方法。 */
interface RecordTableInstance {
  reload: () => Promise<void>
  search: (filters?: Record<string, unknown>, page?: number) => Promise<void>
  reloadAfterDelete: (deleted?: number) => Promise<void>
  clearSelection: () => void
}
const tableRef = ref<RecordTableInstance | null>(null)
const total = ref(0)
const pageAmount = ref(0)
const deletingId = ref('')
const exporting = ref(false)
const importing = ref(false)
const templateDownloading = ref(false)
// 分页模式：pagination 保持页码分页；loadMore 使用 keyset 游标追加数据。
const paginationMode = ref<'pagination' | 'loadMore'>('pagination')
// 前端快速筛选：只过滤已加载的数据，不请求后端。
const quickTerm = ref('')
const quickFilterCount = ref({ shown: 0, total: 0 })

const MENU_PATH = '/orders'
// 后端订单状态枚举由 DICTS.ORDER_STATUS 派生；标签颜色与文案也统一在那里维护。
const STATUS_OPTIONS = DICTS.ORDER_STATUS.map((item) => item.value)
const STATUS_MAP = dictMap('ORDER_STATUS')

/* ---------------- 列设置（持久化） ---------------- */
const COLUMN_KEYS = ['orderId', 'customerId', 'status', 'amount', 'createdAt', 'actions']
const COLUMN_LABEL_KEYS: Record<string, string> = {
  orderId: 'orders.orderId',
  customerId: 'orders.customerId',
  status: 'orders.status',
  amount: 'orders.amount',
  createdAt: 'orders.createdAt',
  actions: 'orders.action',
}

function loadVisibleColumns(): string[] {
  const saved = readJson<string[] | null>(STORAGE_KEYS.orderColumns, null)
  if (!Array.isArray(saved)) return [...COLUMN_KEYS]
  const valid = saved.filter((key) => COLUMN_KEYS.includes(key))
  return valid.length ? valid : [...COLUMN_KEYS]
}

const visibleColumns = ref<string[]>(loadVisibleColumns())
watch(
  visibleColumns,
  (value) => writeJson(STORAGE_KEYS.orderColumns, value),
  { deep: true },
)

/** 列设置至少保留一列，避免表格变成空白。 */
function handleColumnsChange(value: Array<string | number | boolean>) {
  if (!value.length) visibleColumns.value = [COLUMN_KEYS[0]]
}

const columns = computed(() =>
  COLUMN_KEYS.filter((key) => visibleColumns.value.includes(key)).map((key) => {
    if (key === 'actions') {
      return { key, label: t('orders.action'), width: 250, showOverflowTooltip: false }
    }
    // 金额是数值列：右对齐，配合全局 tabular-nums 对齐小数位。
    if (key === 'amount') return { key, align: 'right' }
    return key
  }),
)

/* ---------------- 筛选 ---------------- */
/** 表单里的原始筛选值（输入框都是字符串）。 */
interface OrderFilterForm {
  status: string
  customerId: string
  orderId: string
  minAmount: string
  maxAmount: string
}

/** 只包含有值条件的查询参数。 */
type OrderFilters = {
  status?: string
  customerId?: string
  orderId?: string
  minAmount?: number
  maxAmount?: number
}

function createFilters(): OrderFilterForm {
  return { status: '', customerId: '', orderId: '', minAmount: '', maxAmount: '' }
}

const form = reactive<OrderFilterForm>(createFilters())

/* ---------------- 保存的筛选视图 ---------------- */
const { views: savedViews, save: saveView, remove: removeView } = useSavedFilters('orders')
const appliedViewId = ref('')

function filtersEqual(
  a: Record<string, unknown> | null | undefined,
  b: Record<string, unknown> | null | undefined,
) {
  return Object.keys(createFilters()).every(
    (key) => String(a?.[key] ?? '') === String(b?.[key] ?? ''),
  )
}

/** 手动修改条件后再查询时，清除不再匹配的已选视图。 */
function syncAppliedView() {
  const view = savedViews.value.find((item) => item.id === appliedViewId.value)
  if (view && !filtersEqual(form, view.payload)) appliedViewId.value = ''
}

function handleSaveView(name: string) {
  const view = saveView(name, { ...form })
  if (view) appliedViewId.value = view.id
  ElMessage.success(t('savedFilters.saved'))
}

function handleApplyView(view: SavedFilterView) {
  Object.assign(form, createFilters(), view.payload || {})
  appliedViewId.value = view.id
  handleSearch()
}

async function handleRemoveView(view: SavedFilterView) {
  try {
    await ElMessageBox.confirm(
      t('savedFilters.deleteConfirm', { name: view.name }),
      t('savedFilters.deleteTitle'),
      {
        type: 'warning',
        confirmButtonText: t('savedFilters.delete'),
        cancelButtonText: t('common.cancel'),
      },
    )
  } catch {
    return
  }
  removeView(view.id)
  if (appliedViewId.value === view.id) appliedViewId.value = ''
  ElMessage.success(t('savedFilters.deleted'))
}

/* ---------------- URL query 同步 ---------------- */
function queryString(value: unknown) {
  return typeof value === 'string' ? value : ''
}

/** URL 里的 page 从 1 开始，表格内部从 0 开始。 */
function queryPage(value: unknown) {
  const parsed = Number.parseInt(String(value ?? ''), 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed - 1 : 0
}

function querySize(value: unknown) {
  const parsed = Number.parseInt(String(value ?? ''), 10)
  return PAGE_SIZES.includes(parsed) ? parsed : DEFAULT_PAGE_SIZE
}

/** 进入页面时从 URL 恢复筛选条件、页码、每页条数和分页模式。 */
function restoreFromUrl() {
  const query = route.query
  Object.assign(form, {
    status: queryString(query.status),
    customerId: queryString(query.customerId),
    orderId: queryString(query.orderId),
    minAmount: queryString(query.minAmount),
    maxAmount: queryString(query.maxAmount),
  })
  page.value = queryPage(query.page)
  size.value = querySize(query.size)
  paginationMode.value = query.mode === 'loadMore' ? 'loadMore' : 'pagination'
  // 加载更多模式没有页码，避免把无意义的 page 留在 URL 里。
  if (paginationMode.value === 'loadMore') page.value = 0
}

const page = ref(0)
const size = ref(DEFAULT_PAGE_SIZE)

function buildQuery() {
  const query: Record<string, string> = {}
  if (form.status) query.status = form.status
  const customerId = (form.customerId || '').trim()
  if (customerId) query.customerId = customerId
  const orderId = (form.orderId || '').trim()
  if (orderId) query.orderId = orderId
  if (form.minAmount !== '' && form.minAmount !== null) query.minAmount = String(form.minAmount)
  if (form.maxAmount !== '' && form.maxAmount !== null) query.maxAmount = String(form.maxAmount)
  if (page.value > 0 && paginationMode.value === 'pagination') {
    query.page = String(page.value + 1)
  }
  if (size.value !== DEFAULT_PAGE_SIZE) query.size = String(size.value)
  if (paginationMode.value !== 'pagination') query.mode = paginationMode.value
  return query
}

function querySignature(query: Record<string, unknown>) {
  return Object.keys(query)
    .filter((key) => query[key] !== undefined && query[key] !== null && query[key] !== '')
    .sort()
    .map((key) => `${key}=${query[key]}`)
    .join('&')
}

let suppressUrlSync = false

/** 用 replace 回写 URL：筛选 / 翻页不新增历史记录，刷新后仍可恢复。 */
function syncUrl() {
  if (suppressUrlSync) return
  const next = buildQuery()
  if (querySignature(next) === querySignature(route.query)) return
  router.replace({ query: next })
}

watch([page, size, paginationMode, form], syncUrl, { deep: true })

restoreFromUrl()

// keep-alive 重新进入时把当前状态同步回 URL（例如从标签栏切回）。
onActivated(syncUrl)

// 菜单由服务器能力派生：菜单里没有 /orders 即该服务器不提供此能力；
// 有但 level=1 表示可见却无权限。
const unavailable = computed(() => menu.loaded && !menu.hasPath(MENU_PATH))
const locked = computed(() => menu.loaded && menu.levelOf(MENU_PATH) === MENU_LEVEL.LOCKED)
// 是否具备任一写权限：没有时空态引导去申请权限，而不是提示清空筛选。
const canWrite = computed(() =>
  ['orders.edit', 'orders.delete', 'orders.import'].some((item) =>
    session.permissions.includes(item),
  ),
)
const hasActiveFilters = computed(() =>
  Object.values(form).some((value) => value !== '' && value !== null && value !== undefined),
)

/* ---------------- 空态引导 ---------------- */
const emptyDescription = computed(() => {
  if (!canWrite.value) return t('orders.readOnlyHint')
  return hasActiveFilters.value ? t('orders.emptyFiltered') : t('orders.emptyNoData')
})

const emptyActionLabel = computed(() => {
  if (!canWrite.value) return t('orders.requestAccess')
  return hasActiveFilters.value ? t('orders.clearFilters') : t('common.refresh')
})

function handleEmptyAction() {
  if (!canWrite.value) router.push('/access')
  else if (hasActiveFilters.value) handleReset()
  else tableRef.value?.reload()
}

// config 由 RecordTable 传入（AbortController signal），用于取消过期请求。
function load(
  page: number,
  size: number,
  filters: FilterParams,
  config: AxiosRequestConfig = {},
) {
  return fetchOrders(session.serverId, page, size, filters, config).catch((error) => {
    if (error?.response?.status === 403) unauthorized.value = true
    throw error
  })
}

/** 加载更多模式：afterOrderId 为空表示第一页，否则从上一页的 nextCursor 继续。 */
function loadMore(
  afterOrderId: string,
  size: number,
  filters: FilterParams,
  config: AxiosRequestConfig = {},
) {
  return fetchOrdersCursor(session.serverId, size, afterOrderId, filters, config).catch((error) => {
    if (error?.response?.status === 403) unauthorized.value = true
    throw error
  })
}

function toAmount(value: unknown): number | undefined {
  if (value === '' || value === null || value === undefined) return undefined
  const amount = Number(value)
  return Number.isFinite(amount) ? amount : undefined
}

/** 只把有值的条件交给后端，空输入不参与查询。 */
function normalizeFilters(): OrderFilters {
  const filters: OrderFilters = {
    status: form.status || undefined,
    customerId: (form.customerId || '').trim() || undefined,
    orderId: (form.orderId || '').trim() || undefined,
    minAmount: toAmount(form.minAmount),
    maxAmount: toAmount(form.maxAmount),
  }
  return Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value !== undefined),
  ) as OrderFilters
}

/** 金额区间校验：查询与导出共用，避免导出非法条件。 */
function filtersValid(filters: OrderFilters) {
  if (
    filters.minAmount !== undefined &&
    filters.maxAmount !== undefined &&
    filters.minAmount > filters.maxAmount
  ) {
    ElMessage.warning(t('orders.amountRangeInvalid'))
    return false
  }
  return true
}

/** 首次挂载时从 URL 恢复的筛选条件（RecordTable 只在初始化时读取）。 */
const initialFilters = normalizeFilters()

function handleSearch() {
  const filters = normalizeFilters()
  if (!filtersValid(filters)) return
  syncAppliedView()
  quickTerm.value = ''
  tableRef.value?.search(filters, 0)
}

/** 状态筛选变化后立即查询（与原先 el-select 的 change 行为一致）。 */
function handleStatusChange(value: string | number | boolean) {
  form.status = value === undefined || value === null ? '' : String(value)
  handleSearch()
}

/** 重置：清空筛选条件、页码和 URL query。 */
function handleReset() {
  Object.assign(form, createFilters())
  appliedViewId.value = ''
  quickTerm.value = ''
  page.value = 0
  suppressUrlSync = true
  router.replace({ query: {} })
  nextTick(() => {
    suppressUrlSync = false
  })
  tableRef.value?.search({}, 0)
}

/** 切换分页模式时页码失去意义，回到第一页。 */
function handleModeChange(value: unknown) {
  if (value === 'loadMore') page.value = 0
}

// 统计只基于后端已返回的数据：命中总数 + 当前页金额合计。
function handleLoaded({ records, total: count }: { records: Order[]; total: number }) {
  total.value = count
  pageAmount.value = records.reduce((sum, order) => {
    const amount = Number(order?.amount)
    return Number.isFinite(amount) ? sum + amount : sum
  }, 0)
}

/* ---------------- Excel 导出 / 导入 ---------------- */
/** 用当前筛选条件导出 xlsx，并触发浏览器下载。 */
async function handleExport() {
  const filters = normalizeFilters()
  if (!filtersValid(filters)) return
  exporting.value = true
  try {
    const response = await exportOrders(session.serverId, filters)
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

/** 只接受 xlsx：accept 只是浏览器提示，选择文件后仍需校验。 */
function beforeImport(file: File) {
  const valid = /\.xlsx$/i.test(file?.name || '')
  if (!valid) ElMessage.warning(t('orders.importInvalidFile'))
  return valid
}

/** 失败行导出为 CSV（带 BOM，Excel 打开中文不乱码）。 */
function exportImportErrors(errors: ImportErrorItem[]) {
  const headerLabels = Object.fromEntries(
    Object.entries(COLUMN_LABEL_KEYS).map(([key, labelKey]) => [key, t(labelKey)]),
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

async function handleImport(options: { file: File }) {
  importing.value = true
  try {
    const result = await importOrders(session.serverId, options.file)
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
    await tableRef.value?.reload()
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    importing.value = false
  }
}

/* ---------------- 多选 / 批量删除 ---------------- */
const selectedRows = ref<Order[]>([])
const batchDeleting = ref(false)
const selectedIds = computed<Array<string | number>>(() =>
  selectedRows.value
    .map((row) => row?.orderId as string | number | undefined)
    .filter((id): id is string | number => id !== undefined && id !== null && id !== ''),
)

function handleSelectionChange(rows: Order[]) {
  selectedRows.value = Array.isArray(rows) ? rows : []
}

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
    tableRef.value?.clearSelection?.()
    await tableRef.value?.reloadAfterDelete(ids.length)
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    batchDeleting.value = false
  }
}

/* ---------------- 单条删除 ---------------- */
/** 删除订单：二次确认后调用 BFF，成功刷新当前页；失败提示由拦截器负责。 */
async function handleDelete(row: Order) {
  const orderId = row?.orderId
  if (orderId === undefined || orderId === null || String(orderId) === '') return
  try {
    await ElMessageBox.confirm(
      t('orders.deleteConfirm', { orderId }),
      t('orders.deleteTitle'),
      {
        type: 'warning',
        confirmButtonText: t('orders.delete'),
        cancelButtonText: t('common.cancel'),
      },
    )
  } catch {
    return
  }

  deletingId.value = String(orderId)
  try {
    await deleteOrder(session.serverId, orderId)
    ElMessage.success(t('orders.deleteSuccess'))
    await tableRef.value?.reloadAfterDelete()
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    deletingId.value = ''
  }
}

/* ---------------- 详情抽屉：历史 + 附件 ---------------- */
/** 后端动态行（历史 / 附件）：字段名不固定，在边界处按 unknown 收窄。 */
type DynamicRow = Record<string, unknown>
/** 一条字段变更记录。 */
interface HistoryChange {
  field: string
  oldValue: unknown
  newValue: unknown
}

/** 依次取第一个非空字段，等价于原来的 `a || b || c` 链。 */
function firstValue(row: DynamicRow | null | undefined, keys: string[]): unknown {
  if (!row) return undefined
  for (const key of keys) {
    const value = row[key]
    if (value) return value
  }
  return undefined
}

const detailVisible = ref(false)
const detailRow = ref<Order | null>(null)
const historyLoading = ref(false)
const historyError = ref('')
const historyItems = ref<DynamicRow[]>([])
const attachments = ref<DynamicRow[]>([])
const attachmentsLoading = ref(false)
const attachmentError = ref('')
const attachmentUploading = ref(false)
const attachmentDownloadingId = ref('')
const attachmentDeletingId = ref('')
const attachmentPreviewVisible = ref(false)
const attachmentPreviewLoadingId = ref('')
const attachmentPreviewUrl = ref('')
const attachmentPreviewKind = ref('')
const attachmentPreviewName = ref('')

const detailOrderId = computed(() => detailRow.value?.orderId ?? '')

function openDetail(row: Order) {
  detailRow.value = row
  detailVisible.value = true
  loadHistory()
  loadAttachments()
}

/** 404 / 501 视为后端未提供该能力，其余按加载失败提示。 */
function detailErrorText(error: unknown, unavailableKey: string, failedKey: string) {
  const status = (error as { response?: { status?: number } } | null)?.response?.status
  return status === 404 || status === 501 ? t(unavailableKey) : t(failedKey)
}

async function loadHistory() {
  const orderId = detailOrderId.value
  if (!orderId) return
  historyLoading.value = true
  historyError.value = ''
  try {
    const list = await fetchOrderHistory(session.serverId, orderId)
    if (detailOrderId.value !== orderId) return
    historyItems.value = list
  } catch (error) {
    if (detailOrderId.value !== orderId) return
    historyItems.value = []
    historyError.value = detailErrorText(
      error,
      'orders.historyUnavailable',
      'orders.historyFailed',
    )
  } finally {
    if (detailOrderId.value === orderId) historyLoading.value = false
  }
}

async function loadAttachments() {
  const orderId = detailOrderId.value
  if (!orderId) return
  attachmentsLoading.value = true
  attachmentError.value = ''
  try {
    const list = await fetchOrderAttachments(session.serverId, orderId)
    if (detailOrderId.value !== orderId) return
    attachments.value = list
  } catch (error) {
    if (detailOrderId.value !== orderId) return
    attachments.value = []
    attachmentError.value = detailErrorText(
      error,
      'orders.attachmentUnavailable',
      'orders.attachmentFailed',
    )
  } finally {
    if (detailOrderId.value === orderId) attachmentsLoading.value = false
  }
}

/* ---- 历史记录展示：兼容常见的字段命名 ---- */
/** 依次取第一个非 null/undefined 字段，等价于原来的 `a ?? b ?? c` 链。 */
function firstDefined(row: DynamicRow | null | undefined, keys: string[]): unknown {
  if (!row) return undefined
  for (const key of keys) {
    const value = row[key]
    if (value !== undefined && value !== null) return value
  }
  return undefined
}

function historyTime(item: DynamicRow): DateTimeInput {
  const value = firstValue(item, [
    'changedAt',
    'changeTime',
    'createdAt',
    'time',
    'operatedAt',
    'timestamp',
  ])
  return typeof value === 'string' || typeof value === 'number' || value instanceof Date
    ? value
    : ''
}

function historyTimeText(item: DynamicRow): string {
  return formatDateTime(historyTime(item), locale.value)
}

function historyActor(item: DynamicRow): string {
  return String(
    firstValue(item, [
      'operator',
      'operatorName',
      'changedBy',
      'updatedBy',
      'user',
      'userName',
      'createdBy',
    ]) ?? '',
  )
}

function historyAction(item: DynamicRow): string {
  return String(firstValue(item, ['action', 'operation', 'changeType', 'type']) ?? '')
}

function historyActionLabel(item: DynamicRow): string {
  const action = historyAction(item)
  if (!action) return ''
  const key = `orders.historyAction.${action.toUpperCase()}`
  return te(key) ? t(key) : action
}

function historyFieldLabel(field: unknown): string {
  if (!field) return ''
  const key = `orders.${field}`
  return te(key) ? t(key) : String(field)
}

function historyChanges(item: DynamicRow): HistoryChange[] {
  const raw = item?.changes || item?.details || item?.diff
  if (Array.isArray(raw)) {
    return raw.map((change) => {
      const entry = (change ?? {}) as DynamicRow
      return {
        field: String(firstValue(entry, ['field', 'name', 'key']) ?? ''),
        oldValue: firstDefined(entry, ['oldValue', 'before', 'from']) ?? '',
        newValue: firstDefined(entry, ['newValue', 'after', 'to']) ?? '',
      }
    })
  }
  const field = firstValue(item, ['field', 'fieldName', 'column'])
  if (!field) return []
  return [
    {
      field: String(field),
      oldValue: firstDefined(item, ['oldValue', 'before']) ?? '',
      newValue: firstDefined(item, ['newValue', 'after']) ?? '',
    },
  ]
}

function historyTitle(item: DynamicRow): string {
  const action = historyActionLabel(item)
  if (action) return action
  const fields = historyChanges(item)
    .map((change) => historyFieldLabel(change.field))
    .filter(Boolean)
  return fields.length ? fields.join(', ') : t('orders.historyChanged')
}

function historyItemType(item: DynamicRow): string {
  const action = historyAction(item).toUpperCase()
  if (action.includes('DELETE')) return 'danger'
  if (action.includes('CREATE') || action.includes('ADD')) return 'success'
  return 'primary'
}

function displayValue(value: unknown): string {
  return value === null || value === undefined || value === '' ? '-' : String(value)
}

/* ---- 附件 ---- */
function attachmentId(row: DynamicRow): string {
  return String(firstDefined(row, ['id', 'attachmentId', 'attId', 'fileId']) ?? '')
}

function attachmentName(row: DynamicRow): string {
  return String(
    firstValue(row, ['fileName', 'filename', 'originalName', 'name']) ?? `#${attachmentId(row)}`,
  )
}

function attachmentSize(row: DynamicRow): string {
  const size = Number(firstDefined(row, ['size', 'fileSize']))
  if (!Number.isFinite(size)) return '-'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = size
  let index = 0
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024
    index += 1
  }
  return `${formatNumber(value, locale.value, { maximumFractionDigits: index ? 1 : 0 })} ${
    units[index]
  }`
}

function attachmentUploadedAt(row: DynamicRow): DateTimeInput {
  const value = firstValue(row, ['uploadedAt', 'createdAt', 'uploadTime'])
  return typeof value === 'string' || typeof value === 'number' || value instanceof Date
    ? value
    : ''
}

const IMAGE_NAME = /\.(png|jpe?g|gif|webp|bmp|svg)$/i

/** 可内联预览的附件类型：image/* 与 PDF，其余保持下载。 */
function attachmentKind(row: DynamicRow): string {
  const mime = String(
    firstValue(row, ['mimeType', 'contentType', 'fileType', 'type']) ?? '',
  ).toLowerCase()
  if (mime.startsWith('image/')) return 'image'
  if (mime === 'application/pdf') return 'pdf'
  const name = attachmentName(row)
  if (IMAGE_NAME.test(name)) return 'image'
  if (/\.pdf$/i.test(name)) return 'pdf'
  return ''
}

function imageMime(name: string): string {
  const ext = String(name).toLowerCase().split('.').pop() ?? ''
  const types: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    webp: 'image/webp',
    bmp: 'image/bmp',
    svg: 'image/svg+xml',
  }
  return types[ext] || 'image/png'
}

function revokeAttachmentPreview() {
  if (attachmentPreviewUrl.value) URL.revokeObjectURL(attachmentPreviewUrl.value)
  attachmentPreviewUrl.value = ''
}

/** 图片 / PDF 先用 blob 生成对象 URL 内联预览；其他类型直接下载。 */
async function handleAttachmentPreview(row: DynamicRow) {
  const id = attachmentId(row)
  const orderId = detailOrderId.value
  const kind = attachmentKind(row)
  if (!id || !orderId || !kind) {
    await handleAttachmentDownload(row)
    return
  }

  attachmentPreviewLoadingId.value = String(id)
  try {
    const response = await downloadOrderAttachment(session.serverId, orderId, id)
    const data = response?.data instanceof Blob ? response.data : new Blob([response?.data])
    // 后端常以 octet-stream 返回，按预览类型补一个浏览器可识别的 MIME。
    const type =
      kind === 'pdf'
        ? 'application/pdf'
        : data.type?.startsWith('image/')
          ? data.type
          : imageMime(attachmentName(row))
    revokeAttachmentPreview()
    attachmentPreviewUrl.value = URL.createObjectURL(new Blob([data], { type }))
    attachmentPreviewKind.value = kind
    attachmentPreviewName.value = attachmentName(row)
    attachmentPreviewVisible.value = true
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    attachmentPreviewLoadingId.value = ''
  }
}

function openAttachmentPreviewWindow() {
  if (attachmentPreviewUrl.value) window.open(attachmentPreviewUrl.value, '_blank', 'noopener')
}

watch(attachmentPreviewVisible, (visible) => {
  if (!visible) revokeAttachmentPreview()
})
onBeforeUnmount(revokeAttachmentPreview)

async function handleAttachmentUpload(options: { file: File }) {
  const orderId = detailOrderId.value
  if (!orderId) return
  attachmentUploading.value = true
  try {
    await uploadOrderAttachment(session.serverId, orderId, options.file)
    ElMessage.success(t('orders.attachmentUploadSuccess'))
    await loadAttachments()
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    attachmentUploading.value = false
  }
}

async function handleAttachmentDownload(row: DynamicRow) {
  const id = attachmentId(row)
  const orderId = detailOrderId.value
  if (!id || !orderId) return
  attachmentDownloadingId.value = String(id)
  try {
    const response = await downloadOrderAttachment(session.serverId, orderId, id)
    saveBlobResponse(response, attachmentName(row))
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    attachmentDownloadingId.value = ''
  }
}

async function handleAttachmentDelete(row: DynamicRow) {
  const id = attachmentId(row)
  const orderId = detailOrderId.value
  if (!id || !orderId) return
  try {
    await ElMessageBox.confirm(
      t('orders.attachmentDeleteConfirm', { name: attachmentName(row) }),
      t('orders.attachmentDeleteTitle'),
      {
        type: 'warning',
        confirmButtonText: t('common.delete'),
        cancelButtonText: t('common.cancel'),
      },
    )
  } catch {
    return
  }
  attachmentDeletingId.value = String(id)
  try {
    await deleteOrderAttachment(session.serverId, orderId, id)
    ElMessage.success(t('orders.attachmentDeleteSuccess'))
    await loadAttachments()
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    attachmentDeletingId.value = ''
  }
}

/* ---------------- 编辑对话框 ---------------- */
const editVisible = ref(false)
const editSaving = ref(false)
const editDraftReady = ref(false)
const editFormRef = ref()
interface EditForm {
  orderId: string | number
  status: string
  amount: number | null
  customerId: number | null
}
const editForm = reactive<EditForm>({
  orderId: '',
  status: 'OPEN',
  amount: null,
  customerId: null,
})

// 草稿按订单号隔离：关闭对话框后未提交的修改仍可恢复。
const editDraftKey = computed(() =>
  editForm.orderId ? formDraftKey('order-edit', String(editForm.orderId)) : '',
)
const { restore: restoreEditDraft, clear: clearEditDraft } = useFormDraft(editDraftKey, editForm, {
  pick: ['status', 'amount', 'customerId'],
  enabled: () => editVisible.value && editDraftReady.value,
})

const editRules = computed(() => ({
  status: [{ required: true, message: t('orders.statusRequired'), trigger: 'change' }],
  amount: [{ required: true, message: t('orders.amountRequired'), trigger: 'blur' }],
  customerId: [{ required: true, message: t('orders.customerRequired'), trigger: 'blur' }],
}))

function toNumberOrNull(value: unknown): number | null {
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function openEdit(row: Order) {
  editDraftReady.value = false
  editForm.orderId = row?.orderId ?? ''
  editForm.status = row?.status || 'OPEN'
  editForm.amount = toNumberOrNull(row?.amount)
  editForm.customerId = toNumberOrNull(row?.customerId)
  editVisible.value = true
  nextTick(() => {
    restoreEditDraft()
    editDraftReady.value = true
    editFormRef.value?.clearValidate()
  })
}

async function handleEditSave() {
  if (editSaving.value || !editFormRef.value) return
  const valid = await editFormRef.value.validate().catch(() => false)
  if (!valid) return

  editSaving.value = true
  try {
    await updateOrder(session.serverId, editForm.orderId, {
      status: editForm.status,
      amount: editForm.amount,
      customerId: editForm.customerId,
    })
    ElMessage.success(t('orders.updateSuccess'))
    clearEditDraft()
    editVisible.value = false
    await tableRef.value?.reload()
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    editSaving.value = false
  }
}

/* ---------------- 展示辅助 ---------------- */
function statusLabel(status: string) {
  if (!status) return '-'
  const key = `orders.statusValue.${status}`
  return te(key) ? t(key) : status
}
</script>

<template>
  <div class="page-container">
    <el-card shadow="never" class="orders-card">
      <el-result
        v-if="unavailable"
        icon="warning"
        :title="t('orders.unavailable')"
        :sub-title="t('orders.unavailableHint')"
      >
        <template #extra>
          <el-button type="primary" @click="router.push('/')">
            {{ t('common.backToHome') }}
          </el-button>
        </template>
      </el-result>

      <el-result
        v-else-if="locked || unauthorized"
        icon="warning"
        :title="t('orders.unauthorized')"
        :sub-title="t('orders.unauthorizedHint')"
      >
        <template #extra>
          <el-button type="primary" @click="router.push('/')">
            {{ t('common.backToHome') }}
          </el-button>
        </template>
      </el-result>

      <template v-else>
        <div class="search-bar">
          <DictSelect
            :model-value="form.status"
            dict="ORDER_STATUS"
            :placeholder="t('orders.allStatus')"
            :aria-label="t('orders.status')"
            @update:model-value="handleStatusChange"
          />
          <el-input
            v-model="form.customerId"
            :placeholder="t('orders.customerIdPlaceholder')"
            :aria-label="t('orders.customerId')"
            clearable
            @keyup.enter="handleSearch"
          />
          <el-input
            v-model="form.orderId"
            :placeholder="t('orders.orderIdPlaceholder')"
            :aria-label="t('orders.orderId')"
            clearable
            @keyup.enter="handleSearch"
          />
          <el-input
            v-model="form.minAmount"
            :placeholder="t('orders.minAmount')"
            :aria-label="t('orders.minAmount')"
            clearable
            @keyup.enter="handleSearch"
          />
          <el-input
            v-model="form.maxAmount"
            :placeholder="t('orders.maxAmount')"
            :aria-label="t('orders.maxAmount')"
            clearable
            @keyup.enter="handleSearch"
          />
          <el-button type="primary" :icon="Search" @click="handleSearch">
            {{ t('common.query') }}
          </el-button>
          <el-button plain :icon="RefreshLeft" @click="handleReset">
            {{ t('common.reset') }}
          </el-button>

          <SavedFilterBar
            v-model="appliedViewId"
            :views="savedViews"
            @save="handleSaveView"
            @apply="handleApplyView"
            @remove="handleRemoveView"
          />
        </div>

        <div class="orders-toolbar">
          <div class="stats-row">
            <div class="stat-item">{{ t('orders.totalRecords', { total }) }}</div>
            <div class="stat-item">
              {{ t('orders.pageAmount') }}
              <span class="stat-amount">{{ formatAmount(pageAmount, locale) }}</span>
            </div>
            <div class="stat-item quick-filter-stat">
              <el-input
                v-model="quickTerm"
                :placeholder="t('table.quickFilterPlaceholder')"
                :aria-label="t('table.quickFilter')"
                clearable
              >
                <template #prefix>
                  <el-icon><Search /></el-icon>
                </template>
              </el-input>
              <span v-if="quickTerm" class="quick-filter-count">
                {{ t('table.quickFilterCount', quickFilterCount) }}
              </span>
            </div>
          </div>

          <div class="toolbar-actions">
            <el-radio-group v-model="paginationMode" class="mode-switch" @change="handleModeChange">
              <el-radio-button value="pagination">
                {{ t('orders.modePagination') }}
              </el-radio-button>
              <el-radio-button value="loadMore">
                {{ t('orders.modeLoadMore') }}
              </el-radio-button>
            </el-radio-group>

            <el-button plain :icon="Download" :loading="exporting" @click="handleExport">
              {{ t('orders.exportExcel') }}
            </el-button>

            <el-button
              plain
              :icon="Download"
              :loading="templateDownloading"
              @click="handleDownloadTemplate"
            >
              {{ t('orders.downloadTemplate') }}
            </el-button>

            <el-upload
              v-permission="'orders.import'"
              accept=".xlsx"
              :show-file-list="false"
              :disabled="importing"
              :before-upload="beforeImport"
              :http-request="handleImport"
            >
              <el-button plain :icon="Upload" :loading="importing" :disabled="importing">
                {{ t('orders.importExcel') }}
              </el-button>
            </el-upload>

            <el-button
              v-permission="'orders.delete'"
              type="danger"
              plain
              :icon="Delete"
              :disabled="!selectedIds.length"
              :loading="batchDeleting"
              @click="handleBatchDelete"
            >
              {{ t('orders.batchDelete') }}
              <span v-if="selectedIds.length">({{ selectedIds.length }})</span>
            </el-button>

            <el-popover placement="bottom-end" :width="200" trigger="click">
              <template #reference>
                <el-button plain :icon="Setting">{{ t('orders.columnSettings') }}</el-button>
              </template>
              <el-checkbox-group
                v-model="visibleColumns"
                class="column-settings"
                @change="handleColumnsChange"
              >
                <el-checkbox
                  v-for="key in COLUMN_KEYS"
                  :key="key"
                  :value="key"
                  class="column-option"
                >
                  {{ t(COLUMN_LABEL_KEYS[key]) }}
                </el-checkbox>
              </el-checkbox-group>
            </el-popover>
          </div>
        </div>

        <RecordTable
          ref="tableRef"
          :load="load"
          :load-more="loadMore"
          :mode="paginationMode"
          :columns="columns"
          :page="page"
          :size="size"
          :initial-filters="initialFilters"
          label-namespace="orders"
          table-id="orders"
          :filter-term="quickTerm"
          selectable
          @update:page="page = $event"
          @update:size="size = $event"
          @loaded="handleLoaded"
          @filtered-count="quickFilterCount = $event"
          @selection-change="handleSelectionChange"
        >
          <template #cell-status="{ value }">
            <StatusTag :value="value" :map="STATUS_MAP" />
          </template>
          <template #cell-amount="{ value }">{{ formatAmount(value, locale) }}</template>
          <template #cell-createdAt="{ value }">
            <TimeText :value="value" />
          </template>
          <template #empty>
            <el-empty :description="emptyDescription" :image-size="72">
              <el-button :type="canWrite ? 'default' : 'primary'" @click="handleEmptyAction">
                {{ emptyActionLabel }}
              </el-button>
            </el-empty>
          </template>

          <template #cell-actions="{ row }">
            <div class="row-actions">
              <el-button link type="primary" :icon="View" @click="openDetail(row)">
                {{ t('orders.detail') }}
              </el-button>
              <el-button
                v-permission="'orders.edit'"
                link
                type="primary"
                :icon="Edit"
                @click="openEdit(row)"
              >
                {{ t('orders.edit') }}
              </el-button>
              <el-button
                v-permission="'orders.delete'"
                link
                type="danger"
                :icon="Delete"
                :loading="deletingId === String(row.orderId)"
                @click="handleDelete(row)"
              >
                {{ t('orders.delete') }}
              </el-button>
            </div>
          </template>
        </RecordTable>
      </template>
    </el-card>

    <!-- 详情：订单字段 + 编辑历史 + 附件 -->
    <el-drawer
      v-model="detailVisible"
      :title="t('orders.detailTitle')"
      size="min(560px, 92vw)"
    >
      <el-descriptions v-if="detailRow" :column="1" border>
        <el-descriptions-item :label="t('orders.orderId')">
          {{ detailRow.orderId ?? '-' }}
        </el-descriptions-item>
        <el-descriptions-item :label="t('orders.customerId')">
          {{ detailRow.customerId ?? '-' }}
        </el-descriptions-item>
        <el-descriptions-item :label="t('orders.status')">
          <StatusTag :value="detailRow.status" :map="STATUS_MAP" />
        </el-descriptions-item>
        <el-descriptions-item :label="t('orders.amount')">
          {{ formatAmount(detailRow.amount, locale) }}
        </el-descriptions-item>
        <el-descriptions-item :label="t('orders.createdAt')">
          <TimeText :value="detailRow.createdAt" />
        </el-descriptions-item>
      </el-descriptions>

      <el-divider content-position="left">{{ t('orders.history') }}</el-divider>
      <div v-loading="historyLoading" class="detail-section">
        <el-alert
          v-if="historyError"
          type="warning"
          :closable="false"
          show-icon
          :title="historyError"
        >
          <el-button link type="primary" @click="loadHistory">
            {{ t('common.reload') }}
          </el-button>
        </el-alert>
        <el-timeline v-else-if="historyItems.length" class="history-timeline">
          <el-timeline-item
            v-for="(item, index) in historyItems"
            :key="index"
            :timestamp="historyTimeText(item)"
            :type="historyItemType(item)"
            placement="top"
          >
            <div class="history-item">
              <div class="history-item__title">{{ historyTitle(item) }}</div>
              <ul v-if="historyChanges(item).length" class="history-item__changes">
                <li v-for="(change, changeIndex) in historyChanges(item)" :key="changeIndex">
                  <span class="history-item__field">{{ historyFieldLabel(change.field) }}</span>
                  <span class="history-item__old">{{ displayValue(change.oldValue) }}</span>
                  <span class="history-item__arrow">→</span>
                  <span class="history-item__new">{{ displayValue(change.newValue) }}</span>
                </li>
              </ul>
              <div v-if="historyActor(item)" class="history-item__meta">
                {{ t('orders.historyOperator', { name: historyActor(item) }) }}
              </div>
            </div>
          </el-timeline-item>
        </el-timeline>
        <el-empty
          v-else-if="!historyLoading"
          :description="t('orders.historyEmpty')"
          :image-size="48"
        />
      </div>

      <el-divider content-position="left">{{ t('orders.attachments') }}</el-divider>
      <div class="detail-section">
        <div class="attachment-toolbar">
          <el-upload
            :show-file-list="false"
            :disabled="attachmentUploading"
            :http-request="handleAttachmentUpload"
          >
            <el-button
              size="small"
              plain
              :icon="Upload"
              :loading="attachmentUploading"
              :disabled="attachmentUploading"
            >
              {{ t('orders.uploadAttachment') }}
            </el-button>
          </el-upload>
          <el-button
            size="small"
            plain
            :icon="Refresh"
            :loading="attachmentsLoading"
            @click="loadAttachments"
          >
            {{ t('common.refresh') }}
          </el-button>
        </div>

        <el-alert
          v-if="attachmentError"
          type="warning"
          :closable="false"
          show-icon
          :title="attachmentError"
        />

        <el-table
          v-else
          v-loading="attachmentsLoading"
          :data="attachments"
          size="small"
          border
          class="attachment-table"
        >
          <el-table-column :label="t('orders.attachmentName')" min-width="150">
            <template #default="{ row }">
              <span class="attachment-name">
                <el-icon><Paperclip /></el-icon>
                <span class="attachment-name__text">{{ attachmentName(row) }}</span>
              </span>
            </template>
          </el-table-column>
          <el-table-column :label="t('orders.attachmentSize')" width="90">
            <template #default="{ row }">{{ attachmentSize(row) }}</template>
          </el-table-column>
          <el-table-column :label="t('orders.attachmentUploadedAt')" width="150">
            <template #default="{ row }">
              <TimeText :value="attachmentUploadedAt(row)" />
            </template>
          </el-table-column>
          <el-table-column :label="t('orders.action')" width="150" align="right">
            <template #default="{ row }">
              <el-button
                v-if="attachmentKind(row)"
                link
                type="primary"
                :icon="View"
                :aria-label="t('orders.previewAttachment')"
                :loading="attachmentPreviewLoadingId === String(attachmentId(row))"
                @click="handleAttachmentPreview(row)"
              />
              <el-button
                link
                type="primary"
                :icon="Download"
                :aria-label="t('orders.downloadAttachment')"
                :loading="attachmentDownloadingId === String(attachmentId(row))"
                @click="handleAttachmentDownload(row)"
              />
              <el-button
                link
                type="danger"
                :icon="Delete"
                :aria-label="t('orders.deleteAttachment')"
                :loading="attachmentDeletingId === String(attachmentId(row))"
                @click="handleAttachmentDelete(row)"
              />
            </template>
          </el-table-column>
          <template #empty>
            <el-empty :description="t('orders.attachmentEmpty')" :image-size="40" />
          </template>
        </el-table>
      </div>
    </el-drawer>

    <!-- 附件预览：图片内联展示，PDF 用 iframe；其他类型仍走下载 -->
    <el-dialog
      v-model="attachmentPreviewVisible"
      :title="attachmentPreviewName"
      width="min(900px, 94vw)"
      destroy-on-close
    >
      <div class="attachment-preview">
        <img
          v-if="attachmentPreviewKind === 'image'"
          :src="attachmentPreviewUrl"
          :alt="attachmentPreviewName"
          class="attachment-preview__image"
        />
        <iframe
          v-else-if="attachmentPreviewKind === 'pdf'"
          :src="attachmentPreviewUrl"
          :title="attachmentPreviewName"
          class="attachment-preview__frame"
        />
      </div>
      <template #footer>
        <el-button @click="openAttachmentPreviewWindow">
          {{ t('orders.openInNewWindow') }}
        </el-button>
        <el-button type="primary" @click="attachmentPreviewVisible = false">
          {{ t('common.close') }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 编辑：保存后调用 PUT 并刷新当前页 -->
    <el-dialog v-model="editVisible" :title="t('orders.editTitle')" width="480px">
      <el-form
        ref="editFormRef"
        :model="editForm"
        :rules="editRules"
        label-position="top"
        @submit.prevent="handleEditSave"
      >
        <el-form-item :label="t('orders.orderId')">
          <el-input :model-value="String(editForm.orderId)" disabled />
        </el-form-item>
        <el-form-item :label="t('orders.status')" prop="status">
          <el-select v-model="editForm.status" class="full-width">
            <el-option
              v-for="status in STATUS_OPTIONS"
              :key="status"
              :label="statusLabel(status)"
              :value="status"
            />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('orders.amount')" prop="amount">
          <el-input-number
            v-model="editForm.amount"
            :min="0"
            :precision="2"
            :step="1"
            controls-position="right"
            class="full-width"
          />
        </el-form-item>
        <el-form-item :label="t('orders.customerId')" prop="customerId">
          <el-input-number
            v-model="editForm.customerId"
            :min="0"
            :precision="0"
            :step="1"
            controls-position="right"
            class="full-width"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="editSaving" @click="editVisible = false">
          {{ t('common.cancel') }}
        </el-button>
        <el-button type="primary" :loading="editSaving" @click="handleEditSave">
          {{ t('orders.save') }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.orders-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.orders-toolbar .stats-row {
  margin-bottom: 0;
}

.quick-filter-stat {
  padding: 0;
  background: none;
}

.quick-filter-stat .el-input {
  width: 200px;
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.toolbar-actions :deep(.el-button) {
  margin-left: 0;
}

.mode-switch {
  margin-right: 4px;
}

.column-settings {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.column-option {
  margin-right: 0;
}

.row-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.row-actions :deep(.el-button) {
  margin-left: 0;
}

.full-width {
  width: 100%;
}

.detail-section {
  min-height: 48px;
}

.history-timeline {
  padding-left: 4px;
}

.history-item__title {
  color: var(--app-text);
  font-size: var(--app-font-sm);
  font-weight: 600;
}

.history-item__changes {
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
  color: var(--app-text-secondary);
  font-size: var(--app-font-xs);
}

.history-item__changes li {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  line-height: 1.7;
}

.history-item__field {
  color: var(--app-text-muted);
}

.history-item__old {
  text-decoration: line-through;
  opacity: 0.7;
}

.history-item__arrow {
  color: var(--app-text-muted);
}

.history-item__new {
  color: var(--app-success);
}

.history-item__meta {
  margin-top: 4px;
  color: var(--app-text-muted);
  font-size: var(--app-font-xs);
}

.attachment-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.attachment-table {
  width: 100%;
}

.attachment-name {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.attachment-name__text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attachment-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 320px;
  max-height: 70vh;
  overflow: auto;
}

.attachment-preview__image {
  max-width: 100%;
  max-height: 70vh;
  object-fit: contain;
}

.attachment-preview__frame {
  width: 100%;
  height: 70vh;
  border: 0;
}
</style>
