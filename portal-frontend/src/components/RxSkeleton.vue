<script setup lang="ts">
// 首屏骨架屏：loading 时展示 el-skeleton，加载完成后淡入默认插槽。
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
  <Transition name="fade" mode="out-in">
    <!-- 用 div 包一层：Transition 只接受单个根节点，而插槽内容可能有多个。 -->
    <div v-if="loading" key="skeleton" class="rx-skeleton__placeholder">
      <el-skeleton :rows="rows" animated />
    </div>
    <div v-else key="content" class="rx-skeleton__content">
      <slot />
    </div>
  </Transition>
</template>

<style scoped>
.fade-enter-active,
.fade-leave-active {
  transition: opacity var(--app-transition-base);
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
