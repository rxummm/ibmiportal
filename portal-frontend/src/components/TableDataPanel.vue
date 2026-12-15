<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { CopyDocument, Search } from '@element-plus/icons-vue'
import { fetchTableData } from '../api/data'
import TableDensitySelect from './TableDensitySelect.vue'
import PageSizeSelect from './PageSizeSelect.vue'
import EmptyState from './EmptyState.vue'
import RxSkeleton from './RxSkeleton.vue'
import { useTablePreferences } from '../composables/useTablePreferences'
import { useTimeout } from '../composables/useTimeout'
import { copyText } from '../utils/clipboard'
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from '../constants/pagination'

// 通用查询结果面板：动态列 + 分页 + 已加载数据的前端快速筛选。
const props = withDefaults(
  defineProps<{
    serverId: string
    library: string
    table: string
    pageSize?: number
    /** 受控页码（0 开始）；提供后翻页通过 update:page 回传，便于与 URL 同步 */
    page?: number | null
    /** 受控每页条数；提供后改页大小通过 update:size 回传 */
    size?: number | null
    /**
     * 外部快速筛选词：传入时隐藏组件内部的筛选输入框（输入框放在父级工具栏里），
     * 为 null 时保持组件内部输入框。
     */
    filterTerm?: string | null
    /** 列宽持久化标识；缺省时按 server.library.table 自动生成 */
    tableId?: string
  }>(),
  { pageSize: DEFAULT_PAGE_SIZE, page: null, size: null, filterTerm: null, tableId: '' },
)

const emit = defineEmits<{
  'update:page': [page: number]
  'update:size': [size: number]
  'filtered-count': [payload: { shown: number; total: number }]
}>()
const { t } = useI18n()
const loading = ref(false)
const failed = ref(false)
const columns = ref<string[]>([])
const rows = ref<unknown[][]>([])
const total = ref(0)
const page = ref(props.page ?? 0)
const size = ref(props.size ?? props.pageSize)
const quickTerm = ref('')

// 列宽 / 行密度偏好：同一张表在不同页面共享列宽。
const effectiveTableId = computed(
  () => props.tableId || `${props.serverId}.${props.library}.${props.table}`,
)
const { density, columnWidth, handleHeaderDragend } = useTablePreferences(effectiveTableId.value)

// 后端 rows 是二维数组，转换成 el-table 需要的对象行。
const rowObjects = computed<Record<string, unknown>[]>(() =>
  rows.value.map((row) => {
    const item: Record<string, unknown> = {}
    columns.value.forEach((_, index) => {
      item[`c${index}`] = row[index]
    })
    return item
  }),
)

// 只过滤已加载的当前页数据，不发起请求。
// 搜索输入防抖 300ms，避免长表格逐字重算。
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

const visibleRows = computed(() => {
  const term = effectiveTerm.value.trim().toLowerCase()
  if (!term) return rowObjects.value
  const tokens = term.split(/\s+/)
  return rowObjects.value.filter((row) => {
    const values = Object.values(row).map((value) => String(value ?? '').toLowerCase())
    return tokens.every((token) => values.some((value) => value.includes(token)))
  })
})

watch(
  visibleRows,
  (rows) => {
    emit('filtered-count', { shown: rows.length, total: rowObjects.value.length })
  },
  { immediate: true },
)

const indexMethod = (index: number): number => page.value * size.value + index + 1

/* ---------------- 行详情 / 单元格复制 ---------------- */
const detailVisible = ref(false)
const detailRow = ref<Record<string, unknown> | null>(null)
const detailEntries = computed(() =>
  detailRow.value
    ? columns.value.map((label, index) => ({ label, value: detailRow.value?.[`c${index}`] }))
    : [],
)

function openDetail(row: Record<string, unknown>): void {
  detailRow.value = row
  detailVisible.value = true
}

/** 只有标量值才提供复制按钮。 */
function canCopy(value: unknown): boolean {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
}

async function copyCell(value: unknown): Promise<void> {
  const copied = await copyText(value)
  if (copied) ElMessage.success(t('table.copied'))
  else ElMessage.warning(t('table.copyFailed'))
}

// 每次加载取消上一次请求；序号兜底防止旧响应覆盖新结果。
let requestController: AbortController | null = null
let requestSeq = 0

function isCanceled(error: unknown, signal: AbortSignal): boolean {
  const err = error as { code?: string; name?: string } | null
  return (
    signal.aborted ||
    err?.code === 'ERR_CANCELED' ||
    err?.name === 'CanceledError' ||
    err?.name === 'AbortError'
  )
}

async function load(): Promise<void> {
  requestController?.abort()
  requestController = new AbortController()
  const { signal } = requestController
  const seq = ++requestSeq
  loading.value = true
  failed.value = false
  try {
    const result = await fetchTableData(
      props.serverId,
      props.library,
      props.table,
      page.value,
      size.value,
      { signal },
    )
    if (seq !== requestSeq) return
    columns.value = result.columns
    rows.value = result.rows
    total.value = result.total
  } catch (error) {
    if (isCanceled(error, signal) || seq !== requestSeq) return
    failed.value = true
    columns.value = []
    rows.value = []
    total.value = 0
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

function handlePageChange(value: number): void {
  page.value = value - 1
  emit('update:page', page.value)
  load()
}

function handleSizeChange(value: number): void {
  size.value = value
  page.value = 0
  emit('update:size', value)
  emit('update:page', 0)
  load()
}

// 外部（例如 URL）改变页码 / 每页条数时同步并重新加载。
watch(
  () => [props.page, props.size],
  ([nextPage, nextSize]) => {
    let changed = false
    if (nextSize !== null && nextSize !== size.value) {
      size.value = nextSize
      page.value = nextPage ?? 0
      changed = true
    } else if (nextPage !== null && nextPage !== page.value) {
      page.value = nextPage
      changed = true
    }
    if (changed) load()
  },
)

let initialized = false
watch(
  () => [props.serverId, props.library, props.table],
  () => {
    // 首次挂载保留 URL 恢复的页码；切换库 / 表时才回到第一页。
    if (initialized) page.value = 0
    initialized = true
    quickTerm.value = ''
    load()
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  requestController?.abort()
})
</script>

<template>
  <div class="table-data">
    <el-alert
      v-if="failed"
      type="error"
      :title="t('table.loadFailed')"
      show-icon
      :closable="false"
      class="mb-3"
    >
      <el-button link type="primary" @click="load">{{ t('common.reload') }}</el-button>
    </el-alert>

    <div class="table-toolbar">
      <el-input
        v-if="filterTerm === null && rowObjects.length"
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
      <span v-if="filterTerm === null && rowObjects.length" class="quick-filter-count">
        {{ t('table.quickFilterCount', { shown: visibleRows.length, total: rowObjects.length }) }}
      </span>
      <TableDensitySelect v-model="density" class="table-toolbar__density" />
    </div>

    <!-- 首次加载展示骨架屏；翻页仍用表格自带的 loading 遮罩。 -->
    <RxSkeleton :loading="loading && !rowObjects.length" :rows="6">
      <el-table
        v-loading="loading"
        :data="visibleRows"
        :size="density"
        max-height="var(--app-table-max-height)"
        border
        stripe
        class="table-wrapper"
        @header-dragend="handleHeaderDragend"
        @row-dblclick="openDetail"
      >
        <el-table-column
          type="index"
          :label="t('table.index')"
          :index="indexMethod"
          width="72"
          align="right"
        />
        <el-table-column
          v-for="(column, index) in columns"
          :key="`${column}-${index}`"
          :prop="`c${index}`"
          :label="column"
          :width="columnWidth('c' + index)"
          :min-width="columnWidth('c' + index) ? undefined : 140"
          show-overflow-tooltip
        >
          <template #default="{ row }">
            <span class="cell-copyable">
              {{ row[`c${index}`] }}
              <button
                v-if="canCopy(row[`c${index}`])"
                type="button"
                class="cell-copy"
                :aria-label="`${t('table.copyCell')} ${column}`"
                :title="t('table.copyCell')"
                @click.stop="copyCell(row[`c${index}`])"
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
    </div>

    <!-- 双击行打开只读详情，长文本也能完整查看。 -->
    <el-dialog v-model="detailVisible" :title="t('table.rowDetail')" width="640px">
      <el-descriptions :column="1" border>
        <el-descriptions-item
          v-for="entry in detailEntries"
          :key="entry.label"
          :label="entry.label"
        >
          {{
            entry.value === null || entry.value === undefined || entry.value === ''
              ? '-'
              : entry.value
          }}
        </el-descriptions-item>
      </el-descriptions>
      <template #footer>
        <el-button @click="detailVisible = false">{{ t('common.close') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.table-data {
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
