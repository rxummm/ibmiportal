<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

/** 服务器选项。 */
interface ServerSelectOption {
  serverId: string
  description?: string
}

const props = withDefaults(
  defineProps<{
    modelValue?: string
    /** [{ serverId, description? }] */
    options?: ServerSelectOption[]
    loading?: boolean
    disabled?: boolean
    placeholder?: string
    emptyText?: string
  }>(),
  {
    modelValue: '',
    options: () => [],
    loading: false,
    disabled: false,
    placeholder: '',
    emptyText: '',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()
const { t } = useI18n()

// 登录页需要把初始焦点放在第一个字段上。
const selectRef = ref<{ focus: () => void } | null>(null)
defineExpose({ focus: () => selectRef.value?.focus() })

const resolvedPlaceholder = computed(() => props.placeholder || t('server.selectPlaceholder'))
const resolvedEmptyText = computed(() => props.emptyText || t('server.empty'))
</script>

<template>
  <el-select
    ref="selectRef"
    :model-value="modelValue"
    :loading="loading"
    :disabled="disabled"
    :placeholder="resolvedPlaceholder"
    :no-data-text="resolvedEmptyText"
    filterable
    style="width: 100%"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-option
      v-for="option in options"
      :key="option.serverId"
      :label="option.serverId"
      :value="option.serverId"
    >
      <span>{{ option.serverId }}</span>
      <span v-if="option.description" class="server-option__desc">
        {{ option.description }}
      </span>
    </el-option>
  </el-select>
</template>

<style scoped>
.server-option__desc {
  float: right;
  max-width: 60%;
  overflow: hidden;
  color: var(--app-text-muted);
  font-size: var(--app-font-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
