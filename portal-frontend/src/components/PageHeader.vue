<template>
  <!-- 页面标题已由面包屑表达，这里只保留操作按钮；没有操作时整个头部不渲染。 -->
  <div v-if="$slots.default" class="page-header">
    <div class="page-header__actions">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: flex-end;
  gap: 16px;
  margin-bottom: 20px;
}

.page-header__actions {
  display: flex;
  flex-shrink: 0;
  gap: 8px;
}
</style>
