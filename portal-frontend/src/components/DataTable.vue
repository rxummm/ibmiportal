<script setup lang="ts">
import { computed, ref, useSlots } from 'vue'
import { useI18n } from 'vue-i18n'
import AppPagination from './AppPagination.vue'
import RxSkeleton from './RxSkeleton.vue'
import TableDensitySelect from './TableDensitySelect.vue'
import { useTablePreferences } from '../composables/useTablePreferences'

// 统一表格壳：卡片头（标题 + 操作）、工具栏、el-table、分页、空态。
// 列由 columns 声明，单元格可用 #cell-<key> 自定义；total 为 null 时不显示分页。

/** 列声明。 */
interface TableColumn {
  key: string
  label: string
  width?: number
  minWidth?: number
  align?: string
  showOverflowTooltip?: boolean
}

const props = withDefaults(
  defineProps<{
    /** 卡片标题，为空且没有 actions 插槽时不渲染卡片头 */
    title?: string
    /** 当前页数据 */
    data?: unknown[]
    /** 加载状态（v-loading） */
    loading?: boolean
    /** 总记录数；null 表示不分页 */
    total?: number | null
    /** 当前页（0 开始） */
    page?: number
    /** 每页条数 */
    size?: number
    /** 列：[{ key, label, width, minWidth, align, showOverflowTooltip }] */
    columns?: TableColumn[]
    /** 是否显示多选列 */
    selectable?: boolean
    /** 列宽 / 行密度持久化的表格标识；为空时不持久化列宽 */
    tableId?: string
    /** 是否显示行密度切换 */
    showDensity?: boolean
  }>(),
  {
    title: '',
    data: () => [],
    loading: false,
    total: null,
    page: 0,
    size: 10,
    columns: () => [],
    selectable: false,
    tableId: '',
    showDensity: true,
  },
)

const emit = defineEmits<{
  'update:page': [page: number]
  'update:size': [size: number]
  'selection-change': [rows: unknown[]]
}>()

const { t } = useI18n()
const slots = useSlots()
const tableRef = ref<{ clearSelection: () => void } | null>(null)
const { density, columnWidth, handleHeaderDragend } = useTablePreferences(props.tableId)

const hasHeader = computed(
  () => Boolean(props.title) || Boolean(slots.actions) || props.showDensity,
)

/** 已保存列宽时不再设置 min-width，避免两者同时生效。 */
function columnMinWidth(column: TableColumn): number | undefined {
  if (columnWidth(column.key, column.width)) return undefined
  return column.minWidth ?? 120
}
const paginated = computed(() => props.total !== null && props.total !== undefined)

function handleSelectionChange(rows: unknown[]): void {
  emit('selection-change', rows)
}

/** 供批量操作完成后主动清空勾选。 */
function clearSelection(): void {
  tableRef.value?.clearSelection()
}

defineExpose({ clearSelection })
</script>

<template>
  <el-card shadow="never" class="data-table">
    <template v-if="hasHeader" #header>
      <div class="card-header">
        <div class="data-table__heading">
          <span v-if="title" class="data-table__title">{{ title }}</span>
          <slot name="title-extra" />
        </div>
        <div class="header-actions">
          <TableDensitySelect v-if="showDensity" v-model="density" />
          <slot name="actions" />
        </div>
      </div>
    </template>

    <div v-if="$slots.toolbar" class="data-table__toolbar">
      <slot name="toolbar" />
    </div>

    <!-- 首次加载用骨架屏；翻页 / 刷新保留表格自带的 loading 遮罩。 -->
    <RxSkeleton :loading="loading && !data.length" :rows="6">
      <el-table
        ref="tableRef"
        v-loading="loading"
        :data="data"
        :size="density"
        border
        stripe
        class="table-wrapper"
        @header-dragend="handleHeaderDragend"
        @selection-change="handleSelectionChange"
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
          :show-overflow-tooltip="column.showOverflowTooltip ?? true"
        >
          <template #default="{ row, $index }">
            <slot
              :name="`cell-${column.key}`"
              :row="row"
              :value="row[column.key]"
              :index="$index"
            >
              {{ row[column.key] ?? '' }}
            </slot>
          </template>
        </el-table-column>

        <template #empty>
          <slot name="empty">
            <el-empty :description="t('table.empty')" :image-size="64" />
          </slot>
        </template>
      </el-table>
    </RxSkeleton>

    <div v-if="paginated" class="data-table__footer">
      <AppPagination
        :total="total ?? 0"
        :page="page"
        :size="size"
        @update:page="emit('update:page', $event)"
        @update:size="emit('update:size', $event)"
      />
    </div>
  </el-card>
</template>

<style scoped>
.data-table {
  display: flex;
  flex-direction: column;
}

.data-table__title {
  font-size: var(--app-font-md);
  font-weight: 600;
  color: var(--app-text);
}

/* 标题 + 标题旁的提示图标，保持左对齐。 */
.data-table__heading {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

/* 没有标题时操作区仍然靠右。 */
.data-table .header-actions {
  margin-left: auto;
}

.data-table__toolbar {
  margin-bottom: 12px;
}

.data-table__footer {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}
</style>
