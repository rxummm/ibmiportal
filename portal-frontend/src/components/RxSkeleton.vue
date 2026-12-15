<script setup>
// 首屏骨架屏：loading 时展示 el-skeleton，加载完成后渲染默认插槽。
defineProps({
  /** 骨架行数 */
  rows: { type: Number, default: 4 },
  /** 是否处于加载中 */
  loading: { type: Boolean, default: false },
})
</script>

<template>
  <el-skeleton v-if="loading" :rows="rows" animated />
  <slot v-else />
</template>
