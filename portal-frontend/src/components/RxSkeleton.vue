<script setup lang="ts">
// 首屏骨架屏：loading 时展示 el-skeleton，加载完成后渲染默认插槽。
withDefaults(
  defineProps<{
    /** 骨架行数 */
    rows?: number
    /** 是否处于加载中 */
    loading?: boolean
  }>(),
  { rows: 4, loading: false },
)
</script>

<template>
  <el-skeleton v-if="loading" :rows="rows" animated />
  <slot v-else />
</template>
