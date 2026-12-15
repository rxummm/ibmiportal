<script setup lang="ts">
import { onActivated, onMounted, ref, watch } from 'vue'

// 组件名与路由 name 一致，keep-alive 的 include 才能命中缓存。
defineOptions({ name: 'query' })
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useSessionStore } from '../stores/session'
import { fetchLibraries, fetchTables } from '../api/data'
import { useSavedFilters } from '../composables/useSavedFilters'
import type { SavedFilterView } from '../composables/useSavedFilters'
import EmptyState from '../components/EmptyState.vue'
import QueryBar from '../components/QueryBar.vue'
import SavedFilterBar from '../components/SavedFilterBar.vue'
import TableDataPanel from '../components/TableDataPanel.vue'
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from '../constants/pagination'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const libraries = ref<string[]>([])
const tables = ref<string[]>([])
const library = ref('')
const table = ref('')
const page = ref(0)
const size = ref(DEFAULT_PAGE_SIZE)
const loadingLibraries = ref(false)
const loadingTables = ref(false)
const submitted = ref(false)
const queryKey = ref(0)
const quickTerm = ref('')
const quickFilterCount = ref({ shown: 0, total: 0 })

/* ---------------- 保存的筛选视图 ---------------- */
const { views: savedViews, save: saveView, remove: removeView } = useSavedFilters('query')
const appliedViewId = ref('')

function syncAppliedView() {
  const view = savedViews.value.find((item) => item.id === appliedViewId.value)
  if (!view) return
  if (view.payload?.library !== library.value || view.payload?.table !== table.value) {
    appliedViewId.value = ''
  }
}

function handleSaveView(name: string) {
  const view = saveView(name, { library: library.value, table: table.value })
  if (view) appliedViewId.value = view.id
  ElMessage.success(t('savedFilters.saved'))
}

/** 应用视图：先恢复库（并重新加载表），再恢复表并执行查询。 */
async function handleApplyView(view: SavedFilterView) {
  const payload = view.payload || {}
  library.value = typeof payload.library === 'string' ? payload.library : ''
  table.value = ''
  submitted.value = false
  page.value = 0
  quickTerm.value = ''
  if (library.value) await loadTables(library.value)
  if (typeof payload.table === 'string' && payload.table) table.value = payload.table
  appliedViewId.value = view.id
  if (library.value && table.value) runQuery()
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

/** URL 里的 page 从 1 开始，组件内部从 0 开始。 */
function queryPage(value: unknown) {
  const parsed = Number.parseInt(String(value ?? ''), 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed - 1 : 0
}

function querySize(value: unknown) {
  const parsed = Number.parseInt(String(value ?? ''), 10)
  return PAGE_SIZES.includes(parsed) ? parsed : DEFAULT_PAGE_SIZE
}

/** 进入页面时从 URL 恢复库 / 表 / 页码 / 每页条数。 */
function restoreFromUrl() {
  const query = route.query
  library.value = queryString(query.library)
  table.value = queryString(query.table)
  page.value = queryPage(query.page)
  size.value = querySize(query.size)
  submitted.value = Boolean(library.value && table.value)
}

function buildQuery() {
  const query: Record<string, string> = {}
  if (library.value) query.library = library.value
  if (table.value) query.table = table.value
  if (submitted.value) {
    if (page.value > 0) query.page = String(page.value + 1)
    if (size.value !== DEFAULT_PAGE_SIZE) query.size = String(size.value)
  }
  return query
}

function querySignature(query: Record<string, unknown>) {
  return Object.keys(query)
    .filter((key) => query[key] !== undefined && query[key] !== null && query[key] !== '')
    .sort()
    .map((key) => `${key}=${query[key]}`)
    .join('&')
}

/** 用 replace 回写 URL：筛选 / 翻页不新增历史记录，刷新后仍可恢复。 */
function syncUrl() {
  const next = buildQuery()
  if (querySignature(next) === querySignature(route.query)) return
  router.replace({ query: next })
}

watch([library, table, page, size, submitted], syncUrl)

/* ---------------- 数据加载 ---------------- */
async function loadLibraries() {
  loadingLibraries.value = true
  try {
    libraries.value = await fetchLibraries(session.serverId)
  } catch {
    libraries.value = []
  } finally {
    loadingLibraries.value = false
  }
}

async function loadTables(value: string) {
  tables.value = []
  if (!value) return
  loadingTables.value = true
  try {
    tables.value = await fetchTables(session.serverId, value)
  } catch {
    tables.value = []
  } finally {
    loadingTables.value = false
  }
}

async function handleLibraryChange(value: string) {
  table.value = ''
  submitted.value = false
  page.value = 0
  quickTerm.value = ''
  await loadTables(value)
}

// 下拉属于“选择即生效”的条件：选定表后立即查询并回到第 1 页。
function handleTableChange() {
  submitted.value = false
  page.value = 0
  quickTerm.value = ''
  if (library.value && table.value) runQuery()
}

function runQuery() {
  if (!library.value || !table.value) return
  syncAppliedView()
  submitted.value = true
  queryKey.value += 1
}

/** 重置：清空筛选条件、分页状态和 URL query。 */
function handleReset() {
  library.value = ''
  table.value = ''
  tables.value = []
  submitted.value = false
  page.value = 0
  size.value = DEFAULT_PAGE_SIZE
  quickTerm.value = ''
  appliedViewId.value = ''
  router.replace({ query: {} })
}

restoreFromUrl()

onMounted(async () => {
  await loadLibraries()
  if (library.value) await loadTables(library.value)
})

// keep-alive 重新进入时把当前状态同步回 URL（例如从标签栏切回）。
onActivated(syncUrl)
</script>

<template>
  <div class="page-container">
    <el-card shadow="never">
      <QueryBar
        v-model="quickTerm"
        :placeholder="t('table.quickFilterPlaceholder')"
        :search-disabled="!library || !table"
        @search="runQuery"
        @reset="handleReset"
      >
        <el-select
          v-model="library"
          :loading="loadingLibraries"
          :placeholder="t('query.libraryPlaceholder')"
          :aria-label="t('query.library')"
          filterable
          clearable
          @change="handleLibraryChange"
        >
          <el-option v-for="name in libraries" :key="name" :label="name" :value="name" />
        </el-select>

        <el-select
          v-model="table"
          :loading="loadingTables"
          :disabled="!library"
          :placeholder="library ? t('query.tablePlaceholder') : t('query.tableDisabledHint')"
          :aria-label="t('query.table')"
          filterable
          clearable
          @change="handleTableChange"
        >
          <el-option v-for="name in tables" :key="name" :label="name" :value="name" />
        </el-select>

        <template #right>
          <SavedFilterBar
            v-model="appliedViewId"
            :views="savedViews"
            :save-disabled="!library || !table"
            @save="handleSaveView"
            @apply="handleApplyView"
            @remove="handleRemoveView"
          />
          <span v-if="quickTerm" class="quick-filter-count">
            {{ t('table.quickFilterCount', quickFilterCount) }}
          </span>
        </template>
      </QueryBar>

      <TableDataPanel
        v-if="submitted && library && table"
        :key="`${library}.${table}.${queryKey}`"
        :server-id="session.serverId"
        :library="library"
        :table="table"
        :page="page"
        :size="size"
        :filter-term="quickTerm"
        @filtered-count="quickFilterCount = $event"
        @update:page="page = $event"
        @update:size="size = $event"
      />
      <EmptyState v-else :description="t('query.selectTableHint')" />
    </el-card>
  </div>
</template>
