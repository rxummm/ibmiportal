<script setup>
// 通用分页条：对外统一使用 0 起页码，与后端 PageResult / useTablePage 保持一致。
// 展示时转换为 Element Plus 需要的 1 起页码。
defineProps({
  /** 总记录数 */
  total: { type: Number, default: 0 },
  /** 当前页（0 开始） */
  page: { type: Number, default: 0 },
  /** 每页条数 */
  size: { type: Number, default: 10 },
  /** 可选的每页条数 */
  pageSizes: { type: Array, default: () => [10, 20, 50, 100] },
})

const emit = defineEmits(['update:page', 'update:size'])

/** el-pagination 的 current-change 是 1 起页码，转回 0 起。 */
function handleCurrentChange(value) {
  emit('update:page', value - 1)
}

/** 每页条数变化后回到第一页，避免停留在越界页。 */
function handleSizeChange(value) {
  emit('update:size', value)
  emit('update:page', 0)
}
</script>

<template>
  <el-pagination
    background
    layout="total, sizes, prev, pager, next"
    :total="total"
    :page-size="size"
    :page-sizes="pageSizes"
    :current-page="page + 1"
    @current-change="handleCurrentChange"
    @size-change="handleSizeChange"
  />
</template>
