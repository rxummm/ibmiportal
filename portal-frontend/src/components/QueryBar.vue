<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RefreshLeft, Search } from '@element-plus/icons-vue'

// 查询栏容器：关键字输入 + 默认插槽（额外筛选控件）+ 查询 / 重置 + 右侧插槽。
// 只负责布局与事件，具体查询条件由页面通过 v-model / 插槽维护。
const props = withDefaults(
  defineProps<{
    /** 关键字输入框的值 */
    modelValue?: string
    /** 关键字输入框占位文案（同时作为无障碍标签） */
    placeholder?: string
    /** 查询按钮是否禁用（例如必填筛选项尚未选择） */
    searchDisabled?: boolean
  }>(),
  { modelValue: '', placeholder: '', searchDisabled: false },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  search: []
  reset: []
}>()
const { t } = useI18n()

function updateValue(value: string): void {
  emit('update:modelValue', value ?? '')
}

function handleSearch(): void {
  if (props.searchDisabled) return
  emit('search')
}
</script>

<template>
  <div class="search-bar query-bar">
    <el-input
      :model-value="modelValue"
      :placeholder="placeholder"
      :aria-label="placeholder || undefined"
      clearable
      @update:model-value="updateValue"
      @keyup.enter="handleSearch"
    >
      <template #prefix>
        <el-icon><Search /></el-icon>
      </template>
    </el-input>

    <slot />

    <el-button type="primary" :icon="Search" :disabled="searchDisabled" @click="handleSearch">
      {{ t('common.query') }}
    </el-button>
    <el-button plain :icon="RefreshLeft" @click="emit('reset')">
      {{ t('common.reset') }}
    </el-button>

    <div v-if="$slots.right" class="query-bar__right">
      <slot name="right" />
    </div>
  </div>
</template>

<style scoped>
.query-bar__right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-left: auto;
}
</style>
