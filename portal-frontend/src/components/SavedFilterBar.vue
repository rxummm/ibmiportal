<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Delete, Star } from '@element-plus/icons-vue'
import type { SavedFilterView } from '../composables/useSavedFilters'

// 保存的筛选视图：下拉应用 / 删除，弹层输入名称后保存当前条件。
const props = withDefaults(
  defineProps<{
    views?: SavedFilterView[]
    modelValue?: string
    /** 当前条件不完整时禁用保存（例如查询页尚未选择库 / 表）。 */
    saveDisabled?: boolean
  }>(),
  { views: () => [], modelValue: '', saveDisabled: false },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  apply: [view: SavedFilterView]
  save: [name: string]
  remove: [view: SavedFilterView]
}>()
const { t } = useI18n()

const saveVisible = ref(false)
const name = ref('')

const selected = computed(
  () => props.views.find((view) => view.id === props.modelValue) || null,
)

function handleSelect(value: string | undefined): void {
  const id = value || ''
  emit('update:modelValue', id)
  if (!id) return
  const view = props.views.find((item) => item.id === id)
  if (view) emit('apply', view)
}

function handleSave(): void {
  const value = name.value.trim()
  if (!value) return
  emit('save', value)
  name.value = ''
  saveVisible.value = false
}
</script>

<template>
  <div class="saved-filter-bar">
    <el-select
      :model-value="modelValue"
      class="saved-filter-select"
      :placeholder="t('savedFilters.placeholder')"
      :aria-label="t('savedFilters.title')"
      clearable
      @update:model-value="handleSelect"
    >
      <el-option v-for="view in views" :key="view.id" :label="view.name" :value="view.id" />
    </el-select>

    <el-popover v-model:visible="saveVisible" trigger="click" :width="260" placement="bottom-start">
      <template #reference>
        <el-button plain :icon="Star" :disabled="saveDisabled">
          {{ t('savedFilters.save') }}
        </el-button>
      </template>
      <div class="saved-filter-form">
        <el-input
          v-model="name"
          maxlength="40"
          :placeholder="t('savedFilters.namePlaceholder')"
          :aria-label="t('savedFilters.name')"
          @keyup.enter="handleSave"
        />
        <el-button type="primary" :disabled="!name.trim()" @click="handleSave">
          {{ t('common.confirm') }}
        </el-button>
      </div>
    </el-popover>

    <el-tooltip v-if="selected" :content="t('savedFilters.delete')" placement="top">
      <el-button
        plain
        type="danger"
        :icon="Delete"
        :aria-label="t('savedFilters.delete')"
        @click="emit('remove', selected)"
      />
    </el-tooltip>
  </div>
</template>

<style scoped>
.saved-filter-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.saved-filter-select {
  width: 180px;
}

.saved-filter-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
</style>
