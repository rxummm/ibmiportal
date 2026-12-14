<script setup>
import { computed, nextTick, onActivated, reactive, ref, watch } from 'vue'

// 组件名与路由 name 一致，keep-alive 的 include 才能命中缓存。
defineOptions({ name: 'orders' })
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  Delete,
  Download,
  Edit,
  RefreshLeft,
  Search,
  Setting,
  Upload,
  View,
} from '@element-plus/icons-vue'
import { useSessionStore } from '../stores/session'
import { MENU_LEVEL, useMenuStore } from '../stores/menu'
import {
  batchDeleteOrders,
  deleteOrder,
  exportOrders,
  fetchOrders,
  fetchOrdersCursor,
  importOrders,
  updateOrder,
} from '../api/data'
import { STORAGE_KEYS } from '../constants/storageKeys'
import { readJson, writeJson } from '../utils/storage'
import RecordTable from '../components/RecordTable.vue'

const { t, te } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const menu = useMenuStore()
const unauthorized = ref(false)
const tableRef = ref(null)
const total = ref(0)
const pageAmount = ref(0)
const deletingId = ref('')
const exporting = ref(false)
const importing = ref(false)
// 分页模式：pagination 保持页码分页；loadMore 使用 keyset 游标追加数据。
const paginationMode = ref('pagination')
// 前端快速筛选：只过滤已加载的数据，不请求后端。
const quickTerm = ref('')
const quickFilterCount = ref({ shown: 0, total: 0 })

const MENU_PATH = '/orders'
// 后端订单状态枚举；标签颜色使用 Element 语义类型，不写死颜色值。
const STATUS_OPTIONS = ['OPEN', 'SHIPPED', 'CLOSED']
const STATUS_TAG_TYPES = { OPEN: 'primary', SHIPPED: 'success', CLOSED: 'info' }

/* ---------------- 列设置（持久化） ---------------- */
const COLUMN_KEYS = ['orderId', 'customerId', 'status', 'amount', 'createdAt', 'actions']
const COLUMN_LABEL_KEYS = {
  orderId: 'orders.orderId',
  customerId: 'orders.customerId',
  status: 'orders.status',
  amount: 'orders.amount',
  createdAt: 'orders.createdAt',
  actions: 'orders.action',
}

function loadVisibleColumns() {
  const saved = readJson(STORAGE_KEYS.orderColumns, null)
  if (!Array.isArray(saved)) return [...COLUMN_KEYS]
  const valid = saved.filter((key) => COLUMN_KEYS.includes(key))
  return valid.length ? valid : [...COLUMN_KEYS]
}

const visibleColumns = ref(loadVisibleColumns())
watch(
  visibleColumns,
  (value) => writeJson(STORAGE_KEYS.orderColumns, value),
  { deep: true },
)

/** 列设置至少保留一列，避免表格变成空白。 */
function handleColumnsChange(value) {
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
function createFilters() {
  return { status: '', customerId: '', orderId: '', minAmount: '', maxAmount: '' }
}

const form = reactive(createFilters())

/* ---------------- URL query 同步 ---------------- */
const DEFAULT_PAGE_SIZE = 10
const PAGE_SIZES = [10, 20, 50, 100]

function queryString(value) {
  return typeof value === 'string' ? value : ''
}

/** URL 里的 page 从 1 开始，表格内部从 0 开始。 */
function queryPage(value) {
  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed - 1 : 0
}

function querySize(value) {
  const parsed = Number.parseInt(value, 10)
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
  const query = {}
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

function querySignature(query) {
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

function load(page, size, filters) {
  return fetchOrders(session.serverId, page, size, filters).catch((error) => {
    if (error?.response?.status === 403) unauthorized.value = true
    throw error
  })
}

/** 加载更多模式：afterOrderId 为空表示第一页，否则从上一页的 nextCursor 继续。 */
function loadMore(afterOrderId, size, filters) {
  return fetchOrdersCursor(session.serverId, size, afterOrderId, filters).catch((error) => {
    if (error?.response?.status === 403) unauthorized.value = true
    throw error
  })
}

function toAmount(value) {
  if (value === '' || value === null || value === undefined) return undefined
  const amount = Number(value)
  return Number.isFinite(amount) ? amount : undefined
}

/** 只把有值的条件交给后端，空输入不参与查询。 */
function normalizeFilters() {
  const filters = {
    status: form.status || undefined,
    customerId: (form.customerId || '').trim() || undefined,
    orderId: (form.orderId || '').trim() || undefined,
    minAmount: toAmount(form.minAmount),
    maxAmount: toAmount(form.maxAmount),
  }
  return Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined))
}

/** 金额区间校验：查询与导出共用，避免导出非法条件。 */
function filtersValid(filters) {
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
  quickTerm.value = ''
  tableRef.value?.search(filters, 0)
}

/** 重置：清空筛选条件、页码和 URL query。 */
function handleReset() {
  Object.assign(form, createFilters())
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
function handleModeChange(value) {
  if (value === 'loadMore') page.value = 0
}

// 统计只基于后端已返回的数据：命中总数 + 当前页金额合计。
function handleLoaded({ records, total: count }) {
  total.value = count
  pageAmount.value = records.reduce((sum, order) => {
    const amount = Number(order?.amount)
    return Number.isFinite(amount) ? sum + amount : sum
  }, 0)
}

/* ---------------- Excel 导出 / 导入 ---------------- */
/** 从 Content-Disposition 解析文件名，兼容 filename* 与普通 filename。 */
function filenameFromDisposition(disposition) {
  if (!disposition) return ''
  const encoded = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(disposition)
  if (encoded?.[1]) {
    const name = encoded[1].trim().replace(/^"|"$/g, '')
    try {
      return decodeURIComponent(name)
    } catch {
      return name
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(disposition)
  return plain?.[1]?.trim() ?? ''
}

/** 用当前筛选条件导出 xlsx，并触发浏览器下载。 */
async function handleExport() {
  const filters = normalizeFilters()
  if (!filtersValid(filters)) return
  exporting.value = true
  try {
    const response = await exportOrders(session.serverId, filters)
    const blob = response.data instanceof Blob ? response.data : new Blob([response.data])
    const filename =
      filenameFromDisposition(response.headers?.['content-disposition']) || 'orders.xlsx'
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 0)
    ElMessage.success(t('orders.exportSuccess'))
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    exporting.value = false
  }
}

/** 只接受 xlsx：accept 只是浏览器提示，选择文件后仍需校验。 */
function beforeImport(file) {
  const valid = /\.xlsx$/i.test(file?.name || '')
  if (!valid) ElMessage.warning(t('orders.importInvalidFile'))
  return valid
}

async function handleImport(options) {
  importing.value = true
  try {
    const result = await importOrders(session.serverId, options.file)
    const imported = Number(result?.imported) || 0
    const failed = Number(result?.failed) || 0
    const message = t('orders.importResult', { imported, failed })
    if (failed > 0) ElMessage.warning(message)
    else ElMessage.success(message)
    await tableRef.value?.reload()
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    importing.value = false
  }
}

/* ---------------- 多选 / 批量删除 ---------------- */
const selectedRows = ref([])
const batchDeleting = ref(false)
const selectedIds = computed(() =>
  selectedRows.value
    .map((row) => row?.orderId)
    .filter((id) => id !== undefined && id !== null && id !== ''),
)

function handleSelectionChange(rows) {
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
async function handleDelete(row) {
  const orderId = row?.orderId
  if (orderId === undefined || orderId === null || orderId === '') return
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

/* ---------------- 详情抽屉 ---------------- */
const detailVisible = ref(false)
const detailRow = ref(null)

function openDetail(row) {
  detailRow.value = row
  detailVisible.value = true
}

/* ---------------- 编辑对话框 ---------------- */
const editVisible = ref(false)
const editSaving = ref(false)
const editFormRef = ref()
const editForm = reactive({ orderId: '', status: 'OPEN', amount: null, customerId: null })

const editRules = computed(() => ({
  status: [{ required: true, message: t('orders.statusRequired'), trigger: 'change' }],
  amount: [{ required: true, message: t('orders.amountRequired'), trigger: 'blur' }],
  customerId: [{ required: true, message: t('orders.customerRequired'), trigger: 'blur' }],
}))

function toNumberOrNull(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function openEdit(row) {
  editForm.orderId = row?.orderId ?? ''
  editForm.status = row?.status || 'OPEN'
  editForm.amount = toNumberOrNull(row?.amount)
  editForm.customerId = toNumberOrNull(row?.customerId)
  editVisible.value = true
  nextTick(() => editFormRef.value?.clearValidate())
}

async function handleEditSave() {
  if (!editFormRef.value) return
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
    editVisible.value = false
    await tableRef.value?.reload()
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    editSaving.value = false
  }
}

/* ---------------- 展示辅助 ---------------- */
function statusLabel(status) {
  if (!status) return '-'
  const key = `orders.statusValue.${status}`
  return te(key) ? t(key) : status
}

function statusTagType(status) {
  return STATUS_TAG_TYPES[status] || 'info'
}

function formatAmount(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return '-'
  return amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function formatDate(value) {
  if (!value) return '-'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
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
          <el-select
            v-model="form.status"
            :placeholder="t('orders.allStatus')"
            :aria-label="t('orders.status')"
            clearable
            @change="handleSearch"
          >
            <el-option :label="t('orders.allStatus')" value="" />
            <el-option
              v-for="status in STATUS_OPTIONS"
              :key="status"
              :label="statusLabel(status)"
              :value="status"
            />
          </el-select>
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
        </div>

        <div class="orders-toolbar">
          <div class="stats-row">
            <div class="stat-item">{{ t('orders.totalRecords', { total }) }}</div>
            <div class="stat-item">
              {{ t('orders.pageAmount') }}
              <span class="stat-amount">{{ formatAmount(pageAmount) }}</span>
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
          :filter-term="quickTerm"
          selectable
          @update:page="page = $event"
          @update:size="size = $event"
          @loaded="handleLoaded"
          @filtered-count="quickFilterCount = $event"
          @selection-change="handleSelectionChange"
        >
          <template #cell-status="{ value }">
            <el-tag :type="statusTagType(value)">{{ statusLabel(value) }}</el-tag>
          </template>
          <template #cell-amount="{ value }">{{ formatAmount(value) }}</template>
          <template #cell-createdAt="{ value }">{{ formatDate(value) }}</template>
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

    <!-- 详情：只读展示订单全部字段 -->
    <el-drawer v-model="detailVisible" :title="t('orders.detailTitle')" size="420px">
      <el-descriptions v-if="detailRow" :column="1" border>
        <el-descriptions-item :label="t('orders.orderId')">
          {{ detailRow.orderId ?? '-' }}
        </el-descriptions-item>
        <el-descriptions-item :label="t('orders.customerId')">
          {{ detailRow.customerId ?? '-' }}
        </el-descriptions-item>
        <el-descriptions-item :label="t('orders.status')">
          <el-tag :type="statusTagType(detailRow.status)">{{ statusLabel(detailRow.status) }}</el-tag>
        </el-descriptions-item>
        <el-descriptions-item :label="t('orders.amount')">
          {{ formatAmount(detailRow.amount) }}
        </el-descriptions-item>
        <el-descriptions-item :label="t('orders.createdAt')">
          {{ formatDate(detailRow.createdAt) }}
        </el-descriptions-item>
      </el-descriptions>
    </el-drawer>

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
</style>
