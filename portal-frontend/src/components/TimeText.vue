<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

// 时间展示：按当前界面语言用 Intl.DateTimeFormat 格式化，空值统一显示 '-'。
const props = withDefaults(
  defineProps<{
    /** 时间字符串 / 毫秒时间戳 / Date；无法解析时原样显示 */
    value?: string | number | Date | null
  }>(),
  { value: null },
)

const { locale } = useI18n()

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

/** 纯日期字符串按本地时间解析，避免 UTC 时区导致日期偏移一天。 */
function toDate(raw: string | number | Date): Date {
  if (raw instanceof Date) return raw
  if (typeof raw === 'string' && DATE_ONLY.test(raw)) {
    const [year, month, day] = raw.split('-').map(Number)
    return new Date(year, month - 1, day)
  }
  return new Date(raw)
}

const text = computed(() => {
  const raw = props.value
  if (raw === null || raw === undefined || raw === '') return '-'
  const date = toDate(raw)
  if (Number.isNaN(date.getTime())) return String(raw)
  const dateOnly = typeof raw === 'string' && DATE_ONLY.test(raw)
  return new Intl.DateTimeFormat(
    locale.value,
    dateOnly ? { dateStyle: 'medium' } : { dateStyle: 'medium', timeStyle: 'short' },
  ).format(date)
})
</script>

<template>
  <span class="time-text">{{ text }}</span>
</template>
