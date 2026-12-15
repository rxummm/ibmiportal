<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

// 组件名与路由 name 一致，keep-alive 的 include 才能命中缓存。
defineOptions({ name: 'dataView' })
import { useI18n } from 'vue-i18n'
import { Back } from '@element-plus/icons-vue'
import { useSessionStore } from '../stores/session'
import { fetchLibraries, fetchTables } from '../api/data'
import EmptyState from '../components/EmptyState.vue'
import RxSkeleton from '../components/RxSkeleton.vue'
import TableDataPanel from '../components/TableDataPanel.vue'

const { t } = useI18n()
const session = useSessionStore()

const libraries = ref<string[]>([])
const tables = ref<string[]>([])
const selectedLibrary = ref('')
const selectedTable = ref('')
const loadingLibraries = ref(false)
const loadingTables = ref(false)
const libraryError = ref(false)
const tableError = ref(false)

const libraryRows = computed(() => libraries.value.map((name) => ({ name })))
const tableRows = computed(() => tables.value.map((name) => ({ name })))

async function loadLibraries() {
  loadingLibraries.value = true
  libraryError.value = false
  try {
    libraries.value = await fetchLibraries(session.serverId)
  } catch {
    libraryError.value = true
    libraries.value = []
  } finally {
    loadingLibraries.value = false
  }
}

async function loadTables(library: string) {
  loadingTables.value = true
  tableError.value = false
  tables.value = []
  try {
    tables.value = await fetchTables(session.serverId, library)
  } catch {
    tableError.value = true
    tables.value = []
  } finally {
    loadingTables.value = false
  }
}

function selectLibrary(library: string) {
  selectedLibrary.value = library
  selectedTable.value = ''
  loadTables(library)
}

function selectTable(table: string) {
  selectedTable.value = table
}

function backToLibraries() {
  selectedLibrary.value = ''
  selectedTable.value = ''
  tables.value = []
}

function backToTables() {
  selectedTable.value = ''
}

onMounted(loadLibraries)
</script>

<template>
  <div class="page-container">
    <el-card shadow="never">
      <template #header>
        <div class="card-header">
          <el-breadcrumb separator="/">
            <el-breadcrumb-item>
              <button type="button" class="breadcrumb-link" @click="backToLibraries">
                {{ t('data.libraries') }}
              </button>
            </el-breadcrumb-item>
            <el-breadcrumb-item v-if="selectedLibrary">{{ selectedLibrary }}</el-breadcrumb-item>
            <el-breadcrumb-item v-if="selectedTable">{{ selectedTable }}</el-breadcrumb-item>
          </el-breadcrumb>
          <div class="toolbar">
            <span v-if="!selectedTable" class="text-muted">
              {{ selectedLibrary ? tables.length : libraries.length }}
            </span>
            <el-button
              v-if="selectedLibrary"
              plain
              :icon="Back"
              size="small"
              @click="selectedTable ? backToTables() : backToLibraries()"
            >
              {{ t('common.back') }}
            </el-button>
          </div>
        </div>
      </template>

      <!-- 库列表 -->
      <template v-if="!selectedLibrary">
        <el-alert
          v-if="libraryError"
          type="error"
          :title="t('data.libraryError')"
          show-icon
          :closable="false"
          class="mb-3"
        />
        <RxSkeleton :loading="loadingLibraries && !libraries.length" :rows="6">
          <el-table v-loading="loadingLibraries" :data="libraryRows" border stripe>
            <el-table-column prop="name" :label="t('data.libraries')" min-width="200" />
            <el-table-column width="140" align="right">
              <template #default="{ row }">
                <el-button
                  link
                  type="primary"
                  :aria-label="`${t('data.browseTables')} ${row.name}`"
                  @click="selectLibrary(row.name)"
                >
                  {{ t('data.browseTables') }}
                </el-button>
              </template>
            </el-table-column>
            <template #empty>
              <EmptyState :description="t('common.empty')" />
            </template>
          </el-table>
        </RxSkeleton>
      </template>

      <!-- 表列表 -->
      <template v-else-if="!selectedTable">
        <el-alert
          v-if="tableError"
          type="error"
          :title="t('data.tableError')"
          show-icon
          :closable="false"
          class="mb-3"
        />
        <RxSkeleton :loading="loadingTables && !tables.length" :rows="6">
          <el-table v-loading="loadingTables" :data="tableRows" border stripe>
            <el-table-column prop="name" :label="t('data.tables')" min-width="200" />
            <el-table-column width="140" align="right">
              <template #default="{ row }">
                <el-button
                  link
                  type="primary"
                  :aria-label="`${t('common.query')} ${row.name}`"
                  @click="selectTable(row.name)"
                >
                  {{ t('common.query') }}
                </el-button>
              </template>
            </el-table-column>
            <template #empty>
              <EmptyState :description="t('data.noTables')" />
            </template>
          </el-table>
        </RxSkeleton>
      </template>

      <!-- 表数据 -->
      <TableDataPanel
        v-else
        :key="`${selectedLibrary}.${selectedTable}`"
        :server-id="session.serverId"
        :library="selectedLibrary"
        :table="selectedTable"
      />
    </el-card>
  </div>
</template>

<style scoped>
.breadcrumb-link {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.breadcrumb-link:hover {
  color: var(--app-primary);
}

.breadcrumb-link:focus-visible {
  outline: 2px solid var(--app-primary);
  outline-offset: 2px;
}
</style>
