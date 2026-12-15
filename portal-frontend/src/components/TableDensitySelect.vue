<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, Operation } from '@element-plus/icons-vue'

// 行密度切换：紧凑 / 默认 / 宽松。状态由 useTablePreferences 统一持久化。
const props = withDefaults(
  defineProps<{
    modelValue?: string
  }>(),
  { modelValue: 'default' },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()
const { t } = useI18n()

const options = computed(() => [
  { value: 'small', label: t('table.densityCompact') },
  { value: 'default', label: t('table.densityDefault') },
  { value: 'large', label: t('table.densityComfortable') },
])
</script>

<template>
  <el-dropdown trigger="click" @command="emit('update:modelValue', $event)">
    <el-button plain size="small" :icon="Operation" :aria-label="t('table.density')">
      {{ t('table.density') }}
    </el-button>
    <template #dropdown>
      <el-dropdown-menu>
        <el-dropdown-item v-for="option in options" :key="option.value" :command="option.value">
          <el-icon v-if="props.modelValue === option.value" class="density-check">
            <Check />
          </el-icon>
          <span>{{ option.label }}</span>
        </el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<style scoped>
.density-check {
  margin-right: 4px;
  color: var(--app-primary);
}
</style>
