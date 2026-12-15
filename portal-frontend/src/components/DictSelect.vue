<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { DICTS } from '../constants/dict'

// 字典下拉：dict 传字典名（DICTS 的 key）或直接传选项数组，
// 选项文案统一走 i18n，避免页面里重复拼 label。
const props = defineProps({
  modelValue: { type: [String, Number, Boolean], default: '' },
  /** 字典名（如 'ORDER_STATUS'）或 [{ value, labelKey? }] */
  dict: { type: [String, Array], required: true },
  placeholder: { type: String, default: '' },
  clearable: { type: Boolean, default: true },
  filterable: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue'])
const { t, te } = useI18n()

const options = computed(() => {
  if (Array.isArray(props.dict)) return props.dict
  return DICTS[props.dict] || []
})

function labelOf(option) {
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
