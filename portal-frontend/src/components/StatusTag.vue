<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

// 状态标签：把「值 -> 文案 / 语义类型」的映射从页面里收敛到一处。
// map 支持两种写法：
//   { PENDING: { labelKey: 'access.statusValue.PENDING', type: 'warning' } }
//   { PENDING: 'warning' }（直接给 el-tag 类型，文案原样显示）
/** 状态映射项：对象形式带文案 key / 语义类型，字符串形式直接作为 el-tag 类型。 */
type StatusTagEntry = string | { labelKey?: string; type?: string }

const props = withDefaults(
  defineProps<{
    /** 后端返回的原始状态值 */
    value?: string | number
    /** 状态映射表，键不区分大小写 */
    map?: Record<string, StatusTagEntry>
  }>(),
  { value: '', map: () => ({}) },
)

const { t, te } = useI18n()

const entry = computed(() => {
  const raw = props.value
  if (raw === null || raw === undefined || raw === '') return null
  const map = props.map || {}
  return map[raw] ?? map[String(raw).toUpperCase()] ?? map[String(raw).toLowerCase()] ?? null
})

const label = computed(() => {
  const raw = props.value
  if (raw === null || raw === undefined || raw === '') return '-'
  const item = entry.value
  if (!item || typeof item === 'string') return String(raw)
  return item.labelKey && te(item.labelKey) ? t(item.labelKey) : String(raw)
})

const type = computed(() => {
  const item = entry.value
  if (!item) return 'info'
  return typeof item === 'string' ? item : item.type || 'info'
})
</script>

<template>
  <el-tag :type="type" size="small">{{ label }}</el-tag>
</template>
