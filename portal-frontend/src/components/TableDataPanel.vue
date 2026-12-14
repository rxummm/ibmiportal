<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Search } from '@element-plus/icons-vue'
import { fetchTableData } from '../api/data'

// 通用查询结果面板：动态列 + 分页 + 已加载数据的前端快速筛选。
const props = defineProps({
  serverId: { type: String, required: true },
  library: { type: String, required: true },
  table: { type: String, required: true },
  pageSize: { type: Number, default: 20 },
  /** 受控页码（0 开始）；提供后翻页通过 update:page 回传，便于与 URL 同步 */
  page: { type: Number, default: null },
  /** 受控每页条数；提供后改页大小通过 update:size 回传 */
  size: { type: Number, default: null },
  /**
   * 外部快速筛选词：传入时隐藏组件内部的筛选输入框（输入框放在父级工具栏里），
   * 为 null 时保持组件内部输入框。
   */
  filterTerm: { type: String, default: null },
})

const emit = defineEmits(['update:page', 'update:size', 'filtered-count'])
const { t } = useI18n()
const loading = ref(false)
const failed = ref(false)
const columns = ref([])
const rows = ref([])
const total = ref(0)
const page = ref(props.page ?? 0)
const size = ref(props.size ?? props.pageSize)
const quickTerm = ref('')

// 后端 rows 是二维数组，转换成 el-table 需要的对象行。
const rowObjects = computed(() =>
  rows.value.map((row) => {
    const item = {}
    columns.value.forEach((_, index) => {
      item[`c${index}`] = row[index]
    })
    return item
  }),
)

// 只过滤已加载的当前页数据，不发起请求。
const effectiveTerm = computed(() =>
  props.filterTerm === null ? quickTerm.value : props.filterTerm,
)

const visibleRows = computed(() => {
  const term = effectiveTerm.value.trim().toLowerCase()
  if (!term) return rowObjects.value
  const tokens = term.split(/\s+/)
  return rowObjects.value.filter((row) => {
    const values = Object.values(row).map((value) => String(value ?? '').toLowerCase())
    return tokens.every((token) => values.some((value) => value.includes(token)))
  })
})

watch(visibleRows, (rows) => {
  emit('filtered-count', { shown: rows.length, total: rowObjects.value.length })
}, { immediate: true })

const indexMethod = (index) => page.value * size.value + index + 1

async function load() {
  loading.value = true
  failed.value = false
  try {
    const result = await fetchTableData(
      props.serverId,
      props.library,
      props.table,
      page.value,
      size.value,
    )
    columns.value = result.columns
    rows.value = result.rows
    total.value = result.total
  } catch {
    failed.value = true
    columns.value = []
    rows.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

function handlePageChange(value) {
  page.value = value - 1
  emit('update:page', page.value)
  load()
}

function handleSizeChange(value) {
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
</script>

<template>
  <div class="table-data">
    <el-alert
      v-if="failed"
      type="error"
      :title="t('table.loadFailed')"
      show-icon
      :closable="false"
      class="mb16"
    >
      <el-button link type="primary" @click="load">{{ t('common.reload') }}</el-button>
    </el-alert>

    <div v-if="filterTerm === null && rowObjects.length" class="table-toolbar">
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
        {{ t('table.quickFilterCount', { shown: visibleRows.length, total: rowObjects.length }) }}
      </span>
    </div>

    <el-table v-loading="loading" :data="visibleRows" border stripe class="table-wrapper">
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
        min-width="140"
        show-overflow-tooltip
      />
      <template #empty>
        <el-empty :description="t('table.empty')" :image-size="64" />
      </template>
    </el-table>

    <div class="table-footer">
      <el-pagination
        background
        layout="total, sizes, prev, pager, next"
        :total="total"
        :page-size="size"
        :page-sizes="[10, 20, 50, 100]"
        :current-page="page + 1"
        @current-change="handlePageChange"
        @size-change="handleSizeChange"
      />
    </div>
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
