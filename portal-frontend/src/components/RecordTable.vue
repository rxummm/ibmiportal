<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Search } from '@element-plus/icons-vue'

// 实体分页表格：列可由调用方显式声明，也可由第一条记录动态推导；
// 表头优先用 i18n（<namespace>.<field>），单元格可用 #cell-<field> 插槽自定义。
const props = defineProps({
  /** (page, size, filters) => Promise<{ records, total }> */
  load: { type: Function, required: true },
  labelNamespace: { type: String, required: true },
  pageSize: { type: Number, default: 10 },
  /** 显式列：['orderId'] 或 [{ key, label?, width?, minWidth? }]；缺省时按首条记录推导 */
  columns: { type: Array, default: null },
  /** 是否显示多选列（批量操作场景按需开启） */
  selectable: { type: Boolean, default: false },
  /** 分页模式：'pagination' 页码分页（默认）；'loadMore' keyset 游标 + 加载更多 */
  mode: {
    type: String,
    default: 'pagination',
    validator: (value) => ['pagination', 'loadMore'].includes(value),
  },
  /** 加载更多模式的加载器：(afterOrderId, size, filters) => Promise<{ records, hasMore, nextCursor }> */
  loadMore: { type: Function, default: null },
  /** 是否显示“在当前结果中筛选”输入框 */
  quickFilter: { type: Boolean, default: true },
  /** 受控页码（0 开始）；提供后翻页通过 update:page 回传，便于与 URL 同步 */
  page: { type: Number, default: null },
  /** 受控每页条数；提供后改页大小通过 update:size 回传 */
  size: { type: Number, default: null },
  /** 首次加载使用的筛选条件（例如从 URL 恢复） */
  initialFilters: { type: Object, default: null },
  /** 外部快速筛选词：传入时隐藏内部输入框（输入框放在父级工具栏） */
  filterTerm: { type: String, default: null },
})

const emit = defineEmits(['loaded', 'selection-change', 'update:page', 'update:size', 'filtered-count'])

const { t, te } = useI18n()
const tableRef = ref()
const loading = ref(false)
const failed = ref(false)
const records = ref([])
const total = ref(0)
const page = ref(props.page ?? 0)
const size = ref(props.size ?? props.pageSize)
// 当前生效的查询条件：翻页 / 改每页条数时继续沿用，只有 search() 才会替换。
const activeFilters = ref(props.initialFilters ? { ...props.initialFilters } : {})
// 加载更多模式的游标状态：nextCursor 为空表示还没有下一页。
const hasMore = ref(false)
const nextCursor = ref('')
const loadingMore = ref(false)
// 前端快速筛选：只过滤已加载的数据，不请求后端。
const quickTerm = ref('')

const effectiveTerm = computed(() =>
  props.filterTerm === null ? quickTerm.value : props.filterTerm,
)

const visibleRecords = computed(() => {
  const term = effectiveTerm.value.trim().toLowerCase()
  if (!term) return records.value
  const tokens = term.split(/\s+/)
  return records.value.filter((row) => {
    const values = Object.values(row ?? {}).map((value) => String(value ?? '').toLowerCase())
    return tokens.every((token) => values.some((value) => value.includes(token)))
  })
})

watch(visibleRecords, (rows) => {
  emit('filtered-count', { shown: rows.length, total: records.value.length })
}, { immediate: true })

function normalizeColumn(column) {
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

const columns = computed(() => {
  if (Array.isArray(props.columns) && props.columns.length) {
    return props.columns.map((column) =>
      normalizeColumn(typeof column === 'string' ? { key: column } : column),
    )
  }
  const first = records.value[0]
  if (!first) return []
  return Object.keys(first).map((key) => normalizeColumn({ key }))
})

/** 加载更多模式：afterOrderId 为空表示第一页；append 为 true 时追加到现有数据。 */
async function loadMorePage(afterOrderId, append) {
  if (typeof props.loadMore !== 'function') return
  if (append) loadingMore.value = true
  else loading.value = true
  failed.value = false
  try {
    const result = await props.loadMore(afterOrderId, size.value, activeFilters.value)
    const items = Array.isArray(result?.records) ? result.records : []
    records.value = append ? [...records.value, ...items] : items
    hasMore.value = Boolean(result?.hasMore)
    nextCursor.value = result?.nextCursor ?? ''
    total.value = records.value.length
    emit('loaded', { records: records.value, total: total.value })
  } catch {
    failed.value = true
    if (!append) {
      records.value = []
      total.value = 0
      emit('loaded', { records: [], total: 0 })
    }
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

async function reload() {
  if (props.mode === 'loadMore') return loadMorePage('', false)
  loading.value = true
  failed.value = false
  try {
    const result = await props.load(page.value, size.value, activeFilters.value)
    records.value = result.records
    total.value = result.total
    emit('loaded', { records: result.records, total: result.total })
  } catch {
    failed.value = true
    records.value = []
    total.value = 0
    emit('loaded', { records: [], total: 0 })
  } finally {
    loading.value = false
  }
}

/** 应用新的筛选条件并从指定页重新查询（切换筛选时重置游标）。 */
function search(filters = {}, targetPage = 0) {
  activeFilters.value = { ...filters }
  page.value = targetPage
  emit('update:page', page.value)
  hasMore.value = false
  nextCursor.value = ''
  return reload()
}

/** 加载更多模式：把 nextCursor 作为 afterOrderId 追加下一页。 */
function appendMore() {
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

function handlePageChange(value) {
  page.value = value - 1
  emit('update:page', page.value)
  reload()
}

function handleSizeChange(value) {
  size.value = value
  page.value = 0
  emit('update:size', value)
  emit('update:page', 0)
  reload()
}

/** 删除后刷新：当前页只剩被删记录时回退一页，避免停在空页；加载更多模式直接从头拉取。 */
function reloadAfterDelete(deleted = 1) {
  if (props.mode === 'loadMore') return reload()
  if (records.value.length <= deleted && page.value > 0) {
    page.value -= 1
    emit('update:page', page.value)
  }
  return reload()
}

function handleSelectionChange(rows) {
  emit('selection-change', rows)
}

/** 供批量操作完成后主动清空勾选。 */
function clearSelection() {
  tableRef.value?.clearSelection()
}

defineExpose({ reload, search, reloadAfterDelete, clearSelection })

onMounted(reload)
</script>

<template>
  <div class="record-table">
    <el-alert
      v-if="failed"
      type="error"
      :title="t('table.loadFailed')"
      show-icon
      :closable="false"
      class="mb16"
    >
      <el-button link type="primary" @click="reload">{{ t('common.reload') }}</el-button>
    </el-alert>

    <div v-if="quickFilter && filterTerm === null && records.length" class="table-toolbar">
      <el-input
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
      <span class="quick-filter-count">
        {{ t('table.quickFilterCount', { shown: visibleRecords.length, total: records.length }) }}
      </span>
    </div>

    <el-table
      ref="tableRef"
      v-loading="loading"
      :data="visibleRecords"
      border
      stripe
      class="table-wrapper"
      @selection-change="handleSelectionChange"
    >
      <el-table-column v-if="selectable" type="selection" width="44" />
      <el-table-column
        v-for="column in columns"
        :key="column.key"
        :prop="column.key"
        :label="column.label"
        :width="column.width"
        :min-width="column.width ? undefined : column.minWidth"
        :align="column.align"
        :show-overflow-tooltip="column.showOverflowTooltip"
      >
        <template #default="{ row }">
          <slot :name="`cell-${column.key}`" :row="row" :value="row[column.key]">
            {{ row[column.key] }}
          </slot>
        </template>
      </el-table-column>
      <template #empty>
        <el-empty :description="t('table.empty')" :image-size="64" />
      </template>
    </el-table>

    <div class="table-footer">
      <el-pagination
        v-if="mode === 'pagination'"
        background
        layout="total, sizes, prev, pager, next"
        :total="total"
        :page-size="size"
        :page-sizes="[10, 20, 50, 100]"
        :current-page="page + 1"
        @current-change="handlePageChange"
        @size-change="handleSizeChange"
      />
      <el-button
        v-else
        plain
        :loading="loadingMore"
        :disabled="!hasMore"
        @click="appendMore"
      >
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

.quick-filter-summary {
  margin-bottom: 8px;
  color: var(--app-text-muted);
  font-size: var(--app-font-xs);
}

.table-footer {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}
</style>
