<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Component } from 'vue'
import { useI18n } from 'vue-i18n'
import * as ElementPlusIcons from '@element-plus/icons-vue'
import { CircleClose, Search } from '@element-plus/icons-vue'

// 图标选择器：v-model 绑定图标名，弹层内支持搜索与网格选择。
// 图标名即 @element-plus/icons-vue 的导出名（如 "Folder"），与后端菜单 icon 字段一致。
const props = withDefaults(
  defineProps<{
    modelValue?: string
  }>(),
  { modelValue: '' },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()
const { t } = useI18n()

// 图标集合的键是运行时字符串，这里收窄为可索引的记录。
const icons = ElementPlusIcons as unknown as Record<string, Component>
const iconNames = Object.keys(ElementPlusIcons).sort()
const visible = ref(false)
const keyword = ref('')

const filtered = computed(() => {
  const term = keyword.value.trim().toLowerCase()
  if (!term) return iconNames
  return iconNames.filter((name) => name.toLowerCase().includes(term))
})

const currentIcon = computed(() => icons[props.modelValue] || null)

// 关闭弹层时清空搜索词，下次打开从完整列表开始。
watch(visible, (value) => {
  if (!value) keyword.value = ''
})

function iconOf(name: string): Component | undefined {
  return icons[name]
}

function select(name: string): void {
  emit('update:modelValue', name)
  visible.value = false
}

function clear(): void {
  emit('update:modelValue', '')
}
</script>

<template>
  <el-popover v-model:visible="visible" trigger="click" placement="bottom-start" :width="320">
    <template #reference>
      <el-input
        :model-value="modelValue"
        readonly
        :placeholder="t('iconPicker.placeholder')"
        :aria-label="t('iconPicker.placeholder')"
        class="icon-picker__input"
      >
        <template #prefix>
          <el-icon v-if="currentIcon"><component :is="currentIcon" /></el-icon>
          <el-icon v-else><Search /></el-icon>
        </template>
        <template v-if="modelValue" #suffix>
          <el-icon
            class="icon-picker__clear"
            role="button"
            tabindex="0"
            :aria-label="t('iconPicker.clear')"
            @click.stop="clear"
            @keydown.enter.stop="clear"
          >
            <CircleClose />
          </el-icon>
        </template>
      </el-input>
    </template>

    <el-input
      v-model="keyword"
      size="small"
      clearable
      :placeholder="t('iconPicker.searchPlaceholder')"
      :aria-label="t('iconPicker.searchPlaceholder')"
      class="icon-picker__search"
    >
      <template #prefix>
        <el-icon><Search /></el-icon>
      </template>
    </el-input>

    <div class="icon-picker__grid">
      <button
        v-for="name in filtered"
        :key="name"
        type="button"
        class="icon-picker__item"
        :class="{ 'is-active': name === modelValue }"
        :title="name"
        :aria-label="name"
        :aria-pressed="name === modelValue"
        @click="select(name)"
      >
        <el-icon :size="18"><component :is="iconOf(name)" /></el-icon>
      </button>
      <el-empty
        v-if="!filtered.length"
        class="icon-picker__empty"
        :description="t('iconPicker.empty')"
        :image-size="48"
      />
    </div>
  </el-popover>
</template>

<style scoped>
.icon-picker__input {
  width: 100%;
}

.icon-picker__clear {
  cursor: pointer;
}

.icon-picker__clear:hover {
  color: var(--app-primary);
}

.icon-picker__search {
  margin-bottom: var(--app-space-2);
}

.icon-picker__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(32px, 1fr));
  gap: var(--app-space-1);
  max-height: 240px;
  overflow-y: auto;
}

.icon-picker__item {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--app-radius-sm);
  background: none;
  color: var(--app-text-regular);
  cursor: pointer;
  transition:
    background var(--app-transition-fast),
    color var(--app-transition-fast),
    border-color var(--app-transition-fast);
}

.icon-picker__item:hover {
  background: var(--app-hover-bg);
  color: var(--app-primary);
}

.icon-picker__item.is-active {
  border-color: var(--app-primary);
  background: var(--app-primary-soft);
  color: var(--app-primary);
}

.icon-picker__item:focus-visible {
  outline: 2px solid var(--app-primary);
  outline-offset: 1px;
}

.icon-picker__empty {
  grid-column: 1 / -1;
}
</style>
