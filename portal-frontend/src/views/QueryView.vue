<script setup>
import { onActivated, onMounted, ref, watch } from 'vue'

// 组件名与路由 name 一致，keep-alive 的 include 才能命中缓存。
defineOptions({ name: 'query' })
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { Search } from '@element-plus/icons-vue'
import { useSessionStore } from '../stores/session'
import { fetchLibraries, fetchTables } from '../api/data'
import TableDataPanel from '../components/TableDataPanel.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const DEFAULT_SIZE = 20
const PAGE_SIZES = [10, 20, 50, 100]

const libraries = ref([])
const tables = ref([])
const library = ref('')
const table = ref('')
const page = ref(0)
const size = ref(DEFAULT_SIZE)
const loadingLibraries = ref(false)
const loadingTables = ref(false)
const submitted = ref(false)
const queryKey = ref(0)
const quickTerm = ref('')
const quickFilterCount = ref({ shown: 0, total: 0 })

/* ---------------- URL query 同步 ---------------- */
function queryString(value) {
  return typeof value === 'string' ? value : ''
}

/** URL 里的 page 从 1 开始，组件内部从 0 开始。 */
function queryPage(value) {
  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed - 1 : 0
}

function querySize(value) {
  const parsed = Number.parseInt(value, 10)
  return PAGE_SIZES.includes(parsed) ? parsed : DEFAULT_SIZE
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
  const query = {}
  if (library.value) query.library = library.value
  if (table.value) query.table = table.value
  if (submitted.value) {
    if (page.value > 0) query.page = String(page.value + 1)
    if (size.value !== DEFAULT_SIZE) query.size = String(size.value)
  }
  return query
}

function querySignature(query) {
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

async function loadTables(value) {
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

async function handleLibraryChange(value) {
  table.value = ''
  submitted.value = false
  page.value = 0
  quickTerm.value = ''
  await loadTables(value)
}

function handleTableChange() {
  submitted.value = false
  page.value = 0
  quickTerm.value = ''
}

function runQuery() {
  if (!library.value || !table.value) return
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
  size.value = DEFAULT_SIZE
  quickTerm.value = ''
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
      <div class="search-bar">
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

        <el-button
          type="primary"
          :icon="Search"
          :disabled="!library || !table"
          @click="runQuery"
        >
          {{ t('query.submit') }}
        </el-button>
        <el-button plain @click="handleReset">{{ t('common.reset') }}</el-button>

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
      <el-empty v-else :description="t('query.selectTableHint')" :image-size="64" />
    </el-card>
  </div>
</template>
