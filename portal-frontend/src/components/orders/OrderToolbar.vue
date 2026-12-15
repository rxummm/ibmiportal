<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { Delete, Download, Search, Setting, Upload } from '@element-plus/icons-vue'
import { formatAmount } from '../../utils/intl'
import type { OrderPaginationMode } from '../../composables/useOrderFilters'

// 订单工具栏：统计 / 快速筛选 / 分页模式 / 导出导入 / 批量删除 / 列设置。
const props = defineProps<{
  total: number
  pageAmount: number
  quickFilterCount: { shown: number; total: number }
  exporting: boolean
  templateDownloading: boolean
  importing: boolean
  batchDeleting: boolean
  selectedCount: number
  columnKeys: string[]
  columnLabelKeys: Record<string, string>
}>()

const emit = defineEmits<{
  'mode-change': [value: unknown]
  export: []
  'download-template': []
  import: [options: { file: File }]
  'batch-delete': []
  'columns-change': [value: Array<string | number | boolean>]
}>()

const quickTerm = defineModel<string>('quickTerm', { default: '' })
const paginationMode = defineModel<OrderPaginationMode>('paginationMode', {
  default: 'pagination',
})
const visibleColumns = defineModel<string[]>('visibleColumns', { default: () => [] })

const { t, locale } = useI18n()

/** 只接受 xlsx：accept 只是浏览器提示，选择文件后仍需校验。 */
function beforeImport(file: File): boolean {
  const valid = /\.xlsx$/i.test(file?.name || '')
  if (!valid) ElMessage.warning(t('orders.importInvalidFile'))
  return valid
}

function handleImport(options: { file: File }): void {
  emit('import', options)
}
</script>

<template>
  <div class="orders-toolbar">
    <div class="stats-row">
      <div class="stat-item">{{ t('orders.totalRecords', { total: props.total }) }}</div>
      <div class="stat-item">
        {{ t('orders.pageAmount') }}
        <span class="stat-amount">{{ formatAmount(props.pageAmount, locale) }}</span>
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
      <el-radio-group
        v-model="paginationMode"
        class="mode-switch"
        @change="emit('mode-change', $event)"
      >
        <el-radio-button value="pagination">
          {{ t('orders.modePagination') }}
        </el-radio-button>
        <el-radio-button value="loadMore">
          {{ t('orders.modeLoadMore') }}
        </el-radio-button>
      </el-radio-group>

      <el-button plain :icon="Download" :loading="exporting" @click="emit('export')">
        {{ t('orders.exportExcel') }}
      </el-button>

      <el-button
        plain
        :icon="Download"
        :loading="templateDownloading"
        @click="emit('download-template')"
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
        :disabled="!selectedCount"
        :loading="batchDeleting"
        @click="$emit('batch-delete')"
      >
        {{ t('orders.batchDelete') }}
        <span v-if="selectedCount">({{ selectedCount }})</span>
      </el-button>

      <el-popover placement="bottom-end" :width="200" trigger="click">
        <template #reference>
          <el-button plain :icon="Setting">{{ t('orders.columnSettings') }}</el-button>
        </template>
        <el-checkbox-group
          v-model="visibleColumns"
          class="column-settings"
          @change="emit('columns-change', $event)"
        >
          <el-checkbox v-for="key in columnKeys" :key="key" :value="key" class="column-option">
            {{ t(columnLabelKeys[key]) }}
          </el-checkbox>
        </el-checkbox-group>
      </el-popover>
    </div>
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
</style>
