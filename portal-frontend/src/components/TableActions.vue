<script setup lang="ts">
import { computed } from 'vue'
import type { Component } from 'vue'
import { useI18n } from 'vue-i18n'

/** 行操作按钮定义。 */
interface TableAction {
  key: string
  labelKey?: string
  label?: string
  type?: string
  icon?: Component
  handler?: (event: Event) => void
  hidden?: boolean
}

// 表格行操作按钮组：统一 link 按钮样式与间距。
// actions 中的 icon 传 @element-plus/icons-vue 的组件；handler 接收点击事件。
const props = withDefaults(
  defineProps<{
    /** [{ key, labelKey, type = 'primary', icon?, handler, hidden? }] */
    actions?: TableAction[]
  }>(),
  { actions: () => [] },
)

const { t } = useI18n()

const visibleActions = computed(() => (props.actions || []).filter((action) => !action.hidden))

function labelOf(action: TableAction): string {
  if (action.labelKey) return t(action.labelKey)
  return action.label || ''
}

function handleClick(action: TableAction, event: Event): void {
  action.handler?.(event)
}
</script>

<template>
  <div v-if="visibleActions.length" class="table-actions">
    <el-button
      v-for="action in visibleActions"
      :key="action.key"
      link
      :type="action.type || 'primary'"
      :icon="action.icon"
      @click="handleClick(action, $event)"
    >
      {{ labelOf(action) }}
    </el-button>
  </div>
</template>

<style scoped>
.table-actions {
  display: inline-flex;
  align-items: center;
  gap: var(--app-space-1);
  flex-wrap: wrap;
}

.table-actions :deep(.el-button) {
  margin-left: 0;
}
</style>
