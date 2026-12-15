<script setup lang="ts">
// 通用分页条：对外统一使用 0 起页码，与后端 PageResult / useTablePage 保持一致。
// 展示时转换为 Element Plus 需要的 1 起页码。
import PageSizeSelect from './PageSizeSelect.vue'
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from '../constants/pagination'

withDefaults(
  defineProps<{
    /** 总记录数 */
    total?: number
    /** 当前页（0 开始） */
    page?: number
    /** 每页条数 */
    size?: number
    /** 可选的每页条数 */
    pageSizes?: number[]
  }>(),
  { total: 0, page: 0, size: DEFAULT_PAGE_SIZE, pageSizes: () => [...PAGE_SIZES] },
)

const emit = defineEmits<{
  'update:page': [page: number]
  'update:size': [size: number]
}>()

/** el-pagination 的 current-change 是 1 起页码，转回 0 起。 */
function handleCurrentChange(value: number): void {
  emit('update:page', value - 1)
}

/** 每页条数变化后回到第一页，避免停留在越界页。 */
function handleSizeChange(value: number): void {
  emit('update:size', value)
  emit('update:page', 0)
}
</script>

<template>
  <div class="app-pagination">
    <PageSizeSelect
      :model-value="size"
      :page-sizes="pageSizes"
      @update:model-value="handleSizeChange"
    />
    <el-pagination
      background
      layout="total, prev, pager, next"
      :total="total"
      :page-size="size"
      :current-page="page + 1"
      @current-change="handleCurrentChange"
    />
  </div>
</template>

<style scoped>
.app-pagination {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
