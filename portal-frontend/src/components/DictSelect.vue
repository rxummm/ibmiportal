<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { DICTS } from '../constants/dict'
import type { DictName } from '../constants/dict'

/** 下拉选项：字典项或页面自定义的 { value, labelKey?, label? }。 */
interface DictOption {
  value: string | number | boolean
  labelKey?: string
  label?: string
}

// 字典下拉：dict 传字典名（DICTS 的 key）或直接传选项数组，
// 选项文案统一走 i18n，避免页面里重复拼 label。
const props = withDefaults(
  defineProps<{
    modelValue?: string | number | boolean
    /** 字典名（如 'ORDER_STATUS'）或 [{ value, labelKey? }] */
    dict: string | DictOption[]
    placeholder?: string
    clearable?: boolean
    filterable?: boolean
  }>(),
  { modelValue: '', placeholder: '', clearable: true, filterable: false },
)

const emit = defineEmits<{
  'update:modelValue': [value: string | number | boolean]
}>()
const { t, te } = useI18n()

const options = computed<DictOption[]>(() => {
  if (Array.isArray(props.dict)) return props.dict
  return DICTS[props.dict as DictName] || []
})

function labelOf(option: DictOption): string {
  if (option.labelKey && te(option.labelKey)) return t(option.labelKey)
  return option.label ?? String(option.value)
}
</script>

<template>
  <el-select
    :model-value="modelValue"
    :placeholder="placeholder"
    :clearable="clearable"
    :filterable="filterable"
    :aria-label="placeholder || undefined"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-option
      v-for="option in options"
      :key="String(option.value)"
      :label="labelOf(option)"
      :value="option.value"
    />
  </el-select>
</template>
