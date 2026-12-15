<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { PAGE_SIZES } from '../constants/pagination'

// 每页条数选择：Element Plus 分页条内置的 sizes 选择器没有可访问名称，
// 这里拆成独立组件补上 aria-label，分页条本身只保留翻页部分。
withDefaults(
  defineProps<{
    modelValue?: number
    pageSizes?: number[]
    disabled?: boolean
  }>(),
  { modelValue: 20, pageSizes: () => [...PAGE_SIZES], disabled: false },
)

const emit = defineEmits<{
  'update:modelValue': [value: number]
}>()

const { t } = useI18n()
</script>

<template>
  <el-select
    :model-value="modelValue"
    :disabled="disabled"
    class="page-size-select"
    :aria-label="t('table.pageSize')"
    @update:model-value="emit('update:modelValue', Number($event))"
  >
    <el-option
      v-for="size in pageSizes"
      :key="size"
      :value="size"
      :label="t('table.pageSizeOption', { size })"
    />
  </el-select>
</template>

<style scoped>
.page-size-select {
  width: 110px;
}
</style>
