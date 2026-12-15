<script setup lang="ts">
import { computed, ref, watch } from 'vue'

// 组件名与路由 name 一致，keep-alive 的 include 才能命中缓存。
defineOptions({ name: 'orders' })
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Delete, Edit, View } from '@element-plus/icons-vue'
import type { AxiosRequestConfig } from 'axios'
import { useSessionStore } from '../stores/session'
import { MENU_LEVEL, useMenuStore } from '../stores/menu'
import { fetchOrders, fetchOrdersCursor } from '../api/data'
import type { FilterParams, Order } from '../api/data'
import { STORAGE_KEYS } from '../constants/storageKeys'
import { dictMap } from '../constants/dict'
import { readJson, writeJson } from '../utils/storage'
import { formatAmount } from '../utils/intl'
import { useOrderFilters } from '../composables/useOrderFilters'
import { useOrderActions } from '../composables/useOrderActions'
import EmptyState from '../components/EmptyState.vue'
import ErrorResult from '../components/ErrorResult.vue'
import RecordTable from '../components/RecordTable.vue'
import StatusTag from '../components/StatusTag.vue'
import TimeText from '../components/TimeText.vue'
import OrderFilterBar from '../components/orders/OrderFilterBar.vue'
import OrderToolbar from '../components/orders/OrderToolbar.vue'
import OrderDetailDrawer from '../components/orders/OrderDetailDrawer.vue'
import OrderEditDialog from '../components/orders/OrderEditDialog.vue'

const { t, locale } = useI18n()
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
const quickFilterCount = ref({ shown: 0, total: 0 })

const MENU_PATH = '/orders'
// 后端订单状态枚举由 DICTS.ORDER_STATUS 派生；标签颜色与文案也统一在那里维护。
const STATUS_MAP = dictMap('ORDER_STATUS')

/* ---------------- 列设置（持久化） ---------------- */
const COLUMN_KEYS = ['orderId', 'customerId', 'status', 'amount', 'createdAt', 'actions']
const COLUMN_LABEL_KEYS: Record<string, string> = {
  orderId: 'orders.orderId',
  customerId: 'orders.customerId',
  status: 'orders.status',
  amount: 'orders.amount',
  createdAt: 'orders.createdAt',
  actions: 'orders.actions',
}

function loadVisibleColumns(): string[] {
  const saved = readJson<string[] | null>(STORAGE_KEYS.orderColumns, null)
  if (!Array.isArray(saved)) return [...COLUMN_KEYS]
  const valid = saved.filter((key) => COLUMN_KEYS.includes(key))
  return valid.length ? valid : [...COLUMN_KEYS]
}

const visibleColumns = ref<string[]>(loadVisibleColumns())
watch(visibleColumns, (value) => writeJson(STORAGE_KEYS.orderColumns, value), { deep: true })

/** 列设置至少保留一列，避免表格变成空白。 */
function handleColumnsChange(value: Array<string | number | boolean>) {
  if (!value.length) visibleColumns.value = [COLUMN_KEYS[0]]
}

const columns = computed(() =>
  COLUMN_KEYS.filter((key) => visibleColumns.value.includes(key)).map((key) => {
    if (key === 'actions') {
      return { key, label: t('orders.actions'), width: 250, showOverflowTooltip: false }
    }
    // 金额是数值列：右对齐，配合全局 tabular-nums 对齐小数位。
    if (key === 'amount') return { key, align: 'right' }
    return key
  }),
)

/* ---------------- 筛选 / 分页 / URL 同步 ---------------- */
const {
  form,
  page,
  size,
  paginationMode,
  quickTerm,
  savedViews,
  appliedViewId,
  initialFilters,
  hasActiveFilters,
  normalizeFilters,
  filtersValid,
  handleSearch,
  handleStatusChange,
  handleReset,
  handleModeChange,
  handleSaveView,
  handleApplyView,
  handleRemoveView,
} = useOrderFilters({ tableRef })

/* ---------------- 删除 / 批量 / 导出 / 导入 ---------------- */
const {
  exporting,
  importing,
  templateDownloading,
  deletingId,
  batchDeleting,
  selectedIds,
  handleSelectionChange,
  handleExport,
  handleDownloadTemplate,
  handleImport,
  handleBatchDelete,
  handleDelete,
} = useOrderActions({
  tableRef,
  normalizeFilters,
  filtersValid,
  columnLabelKeys: COLUMN_LABEL_KEYS,
})

/* ---------------- 详情 / 编辑 ---------------- */
const detailRef = ref<{ open: (row: Order) => void } | null>(null)
const editRef = ref<{ open: (row: Order) => void } | null>(null)

// RecordTable 的行是动态字段；进入订单详情 / 编辑前在边界处断言为契约类型。
function asOrder(row: Record<string, unknown>): Order {
  return row as Order
}

function openDetail(row: Record<string, unknown>) {
  detailRef.value?.open(asOrder(row))
}

function openEdit(row: Record<string, unknown>) {
  editRef.value?.open(asOrder(row))
}

function handleEditSaved() {
  tableRef.value?.reload()
}

/* ---------------- 菜单能力 / 空态 ---------------- */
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

/* ---------------- 数据加载 ---------------- */
/** RecordTable 的筛选条件是 unknown 记录；这里只保留后端接受的标量值。 */
function toFilterParams(filters: Record<string, unknown>): FilterParams {
  const params: FilterParams = {}
  for (const [key, value] of Object.entries(filters)) {
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      value === null ||
      value === undefined
    ) {
      params[key] = value
    }
  }
  return params
}

// config 由 RecordTable 传入（AbortController signal），用于取消过期请求。
function load(
  page: number,
  size: number,
  filters: Record<string, unknown>,
  config: AxiosRequestConfig = {},
) {
  return fetchOrders(session.serverId, page, size, toFilterParams(filters), config).catch(
    (error) => {
      if (error?.response?.status === 403) unauthorized.value = true
      throw error
    },
  )
}

/** 加载更多模式：afterOrderId 为空表示第一页，否则从上一页的 nextCursor 继续。 */
function loadMore(
  afterOrderId: string,
  size: number,
  filters: Record<string, unknown>,
  config: AxiosRequestConfig = {},
) {
  return fetchOrdersCursor(
    session.serverId,
    size,
    afterOrderId,
    toFilterParams(filters),
    config,
  ).catch((error) => {
    if (error?.response?.status === 403) unauthorized.value = true
    throw error
  })
}

// 统计只基于后端已返回的数据：命中总数 + 当前页金额合计。
function handleLoaded({
  records,
  total: count,
}: {
  records: Record<string, unknown>[]
  total: number
}) {
  total.value = count
  pageAmount.value = records.reduce((sum, order) => {
    const amount = Number(order?.amount)
    return Number.isFinite(amount) ? sum + amount : sum
  }, 0)
}
</script>

<template>
  <div class="page-container">
    <el-card shadow="never" class="orders-card">
      <ErrorResult
        v-if="unavailable"
        :code="t('orders.unavailable')"
        :subtitle="t('orders.unavailableHint')"
      />

      <ErrorResult
        v-else-if="locked || unauthorized"
        :code="t('orders.unauthorized')"
        :subtitle="t('orders.unauthorizedHint')"
      />

      <template v-else>
        <OrderFilterBar
          v-model:status="form.status"
          v-model:customer-id="form.customerId"
          v-model:order-id="form.orderId"
          v-model:min-amount="form.minAmount"
          v-model:max-amount="form.maxAmount"
          v-model:applied-view-id="appliedViewId"
          :saved-views="savedViews"
          @search="handleSearch"
          @reset="handleReset"
          @status-change="handleStatusChange"
          @save-view="handleSaveView"
          @apply-view="handleApplyView"
          @remove-view="handleRemoveView"
        />

        <OrderToolbar
          v-model:quick-term="quickTerm"
          v-model:pagination-mode="paginationMode"
          v-model:visible-columns="visibleColumns"
          :total="total"
          :page-amount="pageAmount"
          :quick-filter-count="quickFilterCount"
          :exporting="exporting"
          :template-downloading="templateDownloading"
          :importing="importing"
          :batch-deleting="batchDeleting"
          :selected-count="selectedIds.length"
          :column-keys="COLUMN_KEYS"
          :column-label-keys="COLUMN_LABEL_KEYS"
          @mode-change="handleModeChange"
          @export="handleExport"
          @download-template="handleDownloadTemplate"
          @import="handleImport"
          @batch-delete="handleBatchDelete"
          @columns-change="handleColumnsChange"
        />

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
          @row-dblclick="openDetail"
        >
          <template #cell-status="{ value }">
            <StatusTag :value="value" :map="STATUS_MAP" />
          </template>
          <template #cell-amount="{ value }">{{ formatAmount(value, locale) }}</template>
          <template #cell-createdAt="{ value }">
            <TimeText :value="value" />
          </template>
          <template #empty>
            <EmptyState
              :description="emptyDescription"
              :image-size="72"
              :action-label="emptyActionLabel"
              :action-type="canWrite ? 'default' : 'primary'"
              @action="handleEmptyAction"
            />
          </template>

          <template #cell-actions="{ row }">
            <div class="row-actions">
              <el-button
                link
                type="primary"
                :icon="View"
                :aria-label="`${t('orders.detail')} ${row.orderId}`"
                @click="openDetail(row)"
              >
                {{ t('orders.detail') }}
              </el-button>
              <el-button
                v-permission="'orders.edit'"
                link
                type="primary"
                :icon="Edit"
                :aria-label="`${t('orders.edit')} ${row.orderId}`"
                @click="openEdit(row)"
              >
                {{ t('orders.edit') }}
              </el-button>
              <el-button
                v-permission="'orders.delete'"
                link
                type="danger"
                :icon="Delete"
                :aria-label="`${t('orders.delete')} ${row.orderId}`"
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

    <OrderDetailDrawer ref="detailRef" />
    <OrderEditDialog ref="editRef" @saved="handleEditSaved" />
  </div>
</template>

<style scoped>
.row-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.row-actions :deep(.el-button) {
  margin-left: 0;
}
</style>
