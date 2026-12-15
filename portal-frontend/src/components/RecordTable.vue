<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { CopyDocument, Search } from '@element-plus/icons-vue'
import TableDensitySelect from './TableDensitySelect.vue'
import PageSizeSelect from './PageSizeSelect.vue'
import EmptyState from './EmptyState.vue'
import RxSkeleton from './RxSkeleton.vue'
import { useTablePreferences } from '../composables/useTablePreferences'
import { useTimeout } from '../composables/useTimeout'
import { copyText } from '../utils/clipboard'
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from '../constants/pagination'

// 实体分页表格：列可由调用方显式声明，也可由第一条记录动态推导；
// 表头优先用 i18n（<namespace>.<field>），单元格可用 #cell-<field> 插槽自定义。

/** 表格行：后端字段动态，单元格值类型不固定，统一按 unknown 收窄。 */
type TableRow = Record<string, unknown>

/** 查询条件：只做透传，具体字段由调用方的加载器解释。 */
type TableFilters = Record<string, unknown>

/** 显式列声明。 */
interface ColumnInput {
  key: string
  label?: string
  width?: number
  minWidth?: number
  align?: string
  showOverflowTooltip?: boolean
}

/** 归一化后的列。 */
interface NormalizedColumn {
  key: string
  label: string
  width?: number
  minWidth: number
  align?: string
  showOverflowTooltip: boolean
}

/** 分页加载结果。 */
interface LoadResult {
  records: TableRow[]
  total: number
}

/** keyset 加载更多结果。 */
interface LoadMoreResult {
  records: TableRow[]
  hasMore?: boolean
  nextCursor?: string
}

type LoadFn = (
  page: number,
  size: number,
  filters: TableFilters,
  options: { signal: AbortSignal },
) => Promise<LoadResult>

type LoadMoreFn = (
  afterOrderId: string,
  size: number,
  filters: TableFilters,
  options: { signal: AbortSignal },
) => Promise<LoadMoreResult>

const props = withDefaults(
  defineProps<{
    /** (page, size, filters) => Promise<{ records, total }> */
    load: LoadFn
    labelNamespace: string
    pageSize?: number
    /** 显式列：['orderId'] 或 [{ key, label?, width?, minWidth? }]；缺省时按首条记录推导 */
    columns?: Array<string | ColumnInput> | null
    /** 是否显示多选列（批量操作场景按需开启） */
    selectable?: boolean
    /** 分页模式：'pagination' 页码分页（默认）；'loadMore' keyset 游标 + 加载更多 */
    mode?: 'pagination' | 'loadMore'
    /** 加载更多模式的加载器：(afterOrderId, size, filters) => Promise<{ records, hasMore, nextCursor }> */
    loadMore?: LoadMoreFn | null
    /** 是否显示“在当前结果中筛选”输入框 */
    quickFilter?: boolean
    /** 受控页码（0 开始）；提供后翻页通过 update:page 回传，便于与 URL 同步 */
    page?: number | null
    /** 受控每页条数；提供后改页大小通过 update:size 回传 */
    size?: number | null
    /** 首次加载使用的筛选条件（例如从 URL 恢复） */
    initialFilters?: TableFilters | null
    /** 外部快速筛选词：传入时隐藏内部输入框（输入框放在父级工具栏） */
    filterTerm?: string | null
    /** 列宽 / 行密度持久化的表格标识；提供后显示行密度切换 */
    tableId?: string
  }>(),
  {
    pageSize: DEFAULT_PAGE_SIZE,
    columns: null,
    selectable: false,
    mode: 'pagination',
    loadMore: null,
    quickFilter: true,
    page: null,
    size: null,
    initialFilters: null,
    filterTerm: null,
    tableId: '',
  },
)

const emit = defineEmits<{
  loaded: [payload: { records: TableRow[]; total: number }]
  'selection-change': [rows: TableRow[]]
  'update:page': [page: number]
  'update:size': [size: number]
  'filtered-count': [payload: { shown: number; total: number }]
  'row-dblclick': [row: TableRow]
}>()

const { t, te } = useI18n()
const tableRef = ref<{ clearSelection: () => void } | null>(null)
const loading = ref(false)
const failed = ref(false)
const records = ref<TableRow[]>([])
const total = ref(0)
const page = ref(props.page ?? 0)
const size = ref(props.size ?? props.pageSize)
// 当前生效的查询条件：翻页 / 改每页条数时继续沿用，只有 search() 才会替换。
const activeFilters = ref<TableFilters>(props.initialFilters ? { ...props.initialFilters } : {})
// 加载更多模式的游标状态：nextCursor 为空表示还没有下一页。
const hasMore = ref(false)
const nextCursor = ref('')
const loadingMore = ref(false)
// 前端快速筛选：只过滤已加载的数据，不请求后端。
const quickTerm = ref('')
// 搜索输入防抖：输入停止 300ms 后才重新过滤，避免长列表逐字抖动。
const DEBOUNCE_MS = 300
const rawTerm = computed(() => (props.filterTerm === null ? quickTerm.value : props.filterTerm))
const debouncedTerm = ref(rawTerm.value ?? '')
const pendingTerm = ref('')
const applyTerm = useTimeout(
  () => {
    debouncedTerm.value = pendingTerm.value
  },
  DEBOUNCE_MS,
  { immediate: false },
)
watch(rawTerm, (value) => {
  pendingTerm.value = value ?? ''
  applyTerm.start()
})

const effectiveTerm = computed(() => debouncedTerm.value)

// 列宽 / 行密度偏好（按 tableId 持久化）。
const { density, columnWidth, handleHeaderDragend } = useTablePreferences(props.tableId)

const visibleRecords = computed<TableRow[]>(() => {
  const term = effectiveTerm.value.trim().toLowerCase()
  if (!term) return records.value
  const tokens = term.split(/\s+/)
  return records.value.filter((row) => {
    const values = Object.values(row ?? {}).map((value) => String(value ?? '').toLowerCase())
    return tokens.every((token) => values.some((value) => value.includes(token)))
  })
})

watch(
  visibleRecords,
  (rows) => {
    emit('filtered-count', { shown: rows.length, total: records.value.length })
  },
  { immediate: true },
)

function normalizeColumn(column: ColumnInput): NormalizedColumn {
  const i18nKey = `${props.labelNamespace}.${column.key}`
  return {
    key: column.key,
    label: column.label ?? (te(i18nKey) ? t(i18nKey) : column.key),
    width: column.width,
    minWidth: column.minWidth ?? 120,
    align: column.align,
    showOverflowTooltip: column.showOverflowTooltip ?? true,
  }
}

const columns = computed<NormalizedColumn[]>(() => {
  if (Array.isArray(props.columns) && props.columns.length) {
    return props.columns.map((column) =>
      normalizeColumn(typeof column === 'string' ? { key: column } : column),
    )
  }
  const first = records.value[0]
  if (!first) return []
  return Object.keys(first).map((key) => normalizeColumn({ key }))
})

/* ---------------- 请求取消 ---------------- */
// 每次加载都取消上一次请求；序号兜底防止忽略 signal 的加载器把旧结果写回。
let requestController: AbortController | null = null
let requestSeq = 0

function beginRequest(): { signal: AbortSignal; seq: number } {
  requestController?.abort()
  requestController = new AbortController()
  return { signal: requestController.signal, seq: ++requestSeq }
}

function isCurrent(seq: number): boolean {
  return seq === requestSeq
}

function isCanceled(error: unknown, signal: AbortSignal): boolean {
  const err = error as { code?: string; name?: string } | null
  return (
    signal.aborted ||
    err?.code === 'ERR_CANCELED' ||
    err?.name === 'CanceledError' ||
    err?.name === 'AbortError'
  )
}

/** 加载更多模式：afterOrderId 为空表示第一页；append 为 true 时追加到现有数据。 */
async function loadMorePage(afterOrderId: string, append: boolean): Promise<void> {
  const loadMore = props.loadMore
  if (typeof loadMore !== 'function') return
  const { signal, seq } = beginRequest()
  if (append) loadingMore.value = true
  else loading.value = true
  failed.value = false
  try {
    const result = await loadMore(afterOrderId, size.value, activeFilters.value, { signal })
    if (!isCurrent(seq)) return
    const items = Array.isArray(result?.records) ? result.records : []
    records.value = append ? [...records.value, ...items] : items
    hasMore.value = Boolean(result?.hasMore)
    nextCursor.value = result?.nextCursor ?? ''
    total.value = records.value.length
    emit('loaded', { records: records.value, total: total.value })
  } catch (error) {
    if (isCanceled(error, signal) || !isCurrent(seq)) return
    failed.value = true
    if (!append) {
      records.value = []
      total.value = 0
      emit('loaded', { records: [], total: 0 })
    }
  } finally {
    if (isCurrent(seq)) {
      loading.value = false
      loadingMore.value = false
    }
  }
}

async function reload(): Promise<void> {
  if (props.mode === 'loadMore') return loadMorePage('', false)
  const { signal, seq } = beginRequest()
  loading.value = true
  failed.value = false
  try {
    const result = await props.load(page.value, size.value, activeFilters.value, { signal })
    if (!isCurrent(seq)) return
    records.value = result.records
    total.value = result.total
    emit('loaded', { records: result.records, total: result.total })
  } catch (error) {
    if (isCanceled(error, signal) || !isCurrent(seq)) return
    failed.value = true
    records.value = []
    total.value = 0
    emit('loaded', { records: [], total: 0 })
  } finally {
    if (isCurrent(seq)) {
      loading.value = false
      loadingMore.value = false
    }
  }
}

/** 应用新的筛选条件并从指定页重新查询（切换筛选时重置游标）。 */
function search(filters: TableFilters = {}, targetPage = 0): Promise<void> {
  activeFilters.value = { ...filters }
  page.value = targetPage
  emit('update:page', page.value)
  hasMore.value = false
  nextCursor.value = ''
  return reload()
}

/** 加载更多模式：把 nextCursor 作为 afterOrderId 追加下一页。 */
function appendMore(): Promise<void> | undefined {
  if (!hasMore.value || loadingMore.value || nextCursor.value === '') return
  return loadMorePage(nextCursor.value, true)
}

// 分页 / 加载更多切换后从第一页重新加载，避免两种模式的数据混在一起。
watch(
  () => props.mode,
  () => {
    page.value = 0
    hasMore.value = false
    nextCursor.value = ''
    reload()
  },
)

// 外部（例如 URL）改变页码 / 每页条数时同步并重新加载；内部翻页已直接 reload，不重复请求。
watch(
  () => [props.page, props.size],
  ([nextPage, nextSize]) => {
    if (props.mode === 'loadMore') return
    let changed = false
    if (nextSize !== null && nextSize !== size.value) {
      size.value = nextSize
      page.value = nextPage ?? 0
      changed = true
    } else if (nextPage !== null && nextPage !== page.value) {
      page.value = nextPage
      changed = true
    }
    if (changed) reload()
  },
)

function handlePageChange(value: number): void {
  page.value = value - 1
  emit('update:page', page.value)
  reload()
}

function handleSizeChange(value: number): void {
  size.value = value
  page.value = 0
  emit('update:size', value)
  emit('update:page', 0)
  reload()
}

/** 删除后刷新：当前页只剩被删记录时回退一页，避免停在空页；加载更多模式直接从头拉取。 */
function reloadAfterDelete(deleted = 1): Promise<void> {
  if (props.mode === 'loadMore') return reload()
  if (records.value.length <= deleted && page.value > 0) {
    page.value -= 1
    emit('update:page', page.value)
  }
  return reload()
}

function handleSelectionChange(rows: TableRow[]): void {
  emit('selection-change', rows)
}

/** 双击整行：由页面决定打开详情 / 编辑。 */
function handleRowDblclick(row: TableRow): void {
  emit('row-dblclick', row)
}

/** 只有标量值才提供复制按钮，避免把对象 / 操作列复制成 [object Object]。 */
function canCopy(value: unknown): boolean {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
}

async function copyCell(value: unknown): Promise<void> {
  const copied = await copyText(value)
  if (copied) ElMessage.success(t('table.copied'))
  else ElMessage.warning(t('table.copyFailed'))
}

/** 供批量操作完成后主动清空勾选。 */
function clearSelection(): void {
  tableRef.value?.clearSelection()
}

/** 已保存列宽时不再设置 min-width，避免两者同时生效。 */
function columnMinWidth(column: NormalizedColumn): number | undefined {
  if (columnWidth(column.key, column.width)) return undefined
  return column.minWidth
}

defineExpose({ reload, search, reloadAfterDelete, clearSelection })

onMounted(reload)

onBeforeUnmount(() => {
  requestController?.abort()
})
</script>

<template>
  <div class="record-table">
    <el-alert
      v-if="failed"
      type="error"
      :title="t('table.loadFailed')"
      show-icon
      :closable="false"
      class="mb-3"
    >
      <el-button link type="primary" @click="reload">{{ t('common.reload') }}</el-button>
    </el-alert>

    <div
      v-if="tableId || (quickFilter && filterTerm === null && records.length)"
      class="table-toolbar"
    >
      <el-input
        v-if="quickFilter && filterTerm === null && records.length"
        v-model="quickTerm"
        :placeholder="t('table.quickFilterPlaceholder')"
        :aria-label="t('table.quickFilter')"
        clearable
        class="quick-filter"
      >
        <template #prefix>
          <el-icon><Search /></el-icon>
        </template>
      </el-input>
      <span v-if="quickFilter && filterTerm === null && records.length" class="quick-filter-count">
        {{ t('table.quickFilterCount', { shown: visibleRecords.length, total: records.length }) }}
      </span>
      <TableDensitySelect v-if="tableId" v-model="density" class="table-toolbar__density" />
    </div>

    <!-- 首次加载展示骨架屏；后续翻页继续用表格自带的 loading 遮罩。 -->
    <RxSkeleton :loading="loading && !records.length" :rows="6">
      <el-table
        ref="tableRef"
        v-loading="loading"
        :data="visibleRecords"
        :size="density"
        :max-height="'var(--app-table-max-height)'"
        border
        stripe
        class="table-wrapper"
        @header-dragend="handleHeaderDragend"
        @selection-change="handleSelectionChange"
        @row-dblclick="handleRowDblclick"
      >
        <el-table-column v-if="selectable" type="selection" width="44" />
        <el-table-column
          v-for="column in columns"
          :key="column.key"
          :prop="column.key"
          :label="column.label"
          :width="columnWidth(column.key, column.width)"
          :min-width="columnMinWidth(column)"
          :align="column.align"
          :show-overflow-tooltip="column.showOverflowTooltip"
        >
          <template #default="{ row }">
            <span class="cell-copyable">
              <slot :name="`cell-${column.key}`" :row="row" :value="row[column.key]">
                {{ row[column.key] }}
              </slot>
              <button
                v-if="canCopy(row[column.key])"
                type="button"
                class="cell-copy"
                :aria-label="`${t('table.copyCell')} ${column.label}`"
                :title="t('table.copyCell')"
                @click.stop="copyCell(row[column.key])"
              >
                <el-icon :size="12"><CopyDocument /></el-icon>
              </button>
            </span>
          </template>
        </el-table-column>
        <template #empty>
          <slot name="empty">
            <EmptyState :description="t('table.empty')" />
          </slot>
        </template>
      </el-table>
    </RxSkeleton>

    <div class="table-footer">
      <template v-if="mode === 'pagination'">
        <PageSizeSelect
          :model-value="size"
          :page-sizes="PAGE_SIZES"
          @update:model-value="handleSizeChange"
        />
        <el-pagination
          background
          layout="total, prev, pager, next"
          :total="total"
          :page-size="size"
          :current-page="page + 1"
          @current-change="handlePageChange"
        />
      </template>
      <el-button v-else plain :loading="loadingMore" :disabled="!hasMore" @click="appendMore">
        {{ t('table.loadMore') }}
      </el-button>
    </div>
  </div>
</template>

<style scoped>
.record-table {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.table-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}

.quick-filter {
  max-width: 320px;
}

.quick-filter-count {
  color: var(--app-text-muted);
  font-size: var(--app-font-xs);
}

.table-toolbar__density {
  margin-left: auto;
}

.table-footer {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}

/* 单元格内容 + 悬停时出现的复制按钮。 */
.cell-copyable {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  max-width: 100%;
}

.cell-copy {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: var(--app-radius-sm);
  background: none;
  color: var(--app-text-muted);
  cursor: pointer;
  opacity: 0;
  transition:
    opacity var(--app-transition-fast),
    background var(--app-transition-fast),
    color var(--app-transition-fast);
}

.cell-copyable:hover .cell-copy,
.cell-copy:focus-visible {
  opacity: 1;
}

.cell-copy:hover {
  background: var(--app-hover-bg);
  color: var(--app-primary);
}

@media (hover: none) {
  .cell-copy {
    opacity: 0.6;
  }
}
</style>
