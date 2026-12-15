<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import enUs from 'element-plus/es/locale/lang/en'
import {
  DAY_TYPE,
  dayType,
  eachDate,
  endOfMonth,
  holidayInfo,
  lunarInfo,
  parseDateKey,
  startOfMonth,
  toDateKey,
} from '../../utils/calendar'
import type { HolidayInfo } from '../../utils/calendar'
import type { CalendarSyncFormPayload, SyncResultSummary } from '../../composables/useCalendarData'

// 同步对话框：选择日期范围、预览工作日 / 周末 / 节假日，再提交给父级调用接口。
const MAX_RANGE_DAYS = 366

const props = defineProps<{
  modelValue: boolean
  month: Date
  syncing: boolean
  result: SyncResultSummary | null
  error: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  sync: [payload: CalendarSyncFormPayload]
}>()

const { t, locale } = useI18n()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const isZh = computed(() => String(locale.value).startsWith('zh'))
const elementLocale = computed(() => (isZh.value ? zhCn : enUs))

const form = reactive<{ range: string[]; includeWeekends: boolean }>({
  range: [],
  includeWeekends: true,
})

// 打开时默认同步当前月。
watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    form.range = [toDateKey(startOfMonth(props.month)), toDateKey(endOfMonth(props.month))]
    form.includeWeekends = true
  },
)

function holidayName(info: HolidayInfo | null | undefined): string {
  if (!info) return ''
  return isZh.value ? info.nameZh || info.nameEn : info.nameEn || info.nameZh
}

/** 同步预览结果。 */
interface SyncPreview {
  total: number
  workdays: number
  weekends: number
  holidays: number
  holidayList: Array<{ date: string; name: string }>
  lunar: Record<string, string>
  tooLong: boolean
}

/** 预览：范围内的工作日 / 周末 / 节假日数量，以及要提交的节假日和农历数据。 */
const preview = computed<SyncPreview | null>(() => {
  if (!form.range || form.range.length !== 2) return null
  const from = parseDateKey(form.range[0])
  const to = parseDateKey(form.range[1])
  if (!from || !to || to < from) return null

  // 先按天数判断上限，避免超长范围（例如跨几十年）逐日展开。
  const total = Math.round((to.getTime() - from.getTime()) / 86400000) + 1
  if (total > MAX_RANGE_DAYS) {
    return {
      total,
      workdays: 0,
      weekends: 0,
      holidays: 0,
      holidayList: [],
      lunar: {},
      tooLong: true,
    }
  }

  const days = eachDate(from, to)
  const result: SyncPreview = {
    total: days.length,
    workdays: 0,
    weekends: 0,
    holidays: 0,
    holidayList: [],
    lunar: {},
    tooLong: false,
  }

  for (const date of days) {
    const key = toDateKey(date)
    const type = dayType(date)
    if (type === DAY_TYPE.HOLIDAY) {
      result.holidays += 1
      result.holidayList.push({ date: key, name: holidayName(holidayInfo(date)) })
    } else if (type === DAY_TYPE.WEEKEND) {
      result.weekends += 1
    } else {
      result.workdays += 1
    }
    const lunar = lunarInfo(date)
    if (lunar) result.lunar[key] = lunar.text
  }
  return result
})

/** 预览里的节假日按名称聚合，避免长假重复展示很多标签。 */
const holidaySummary = computed(() => {
  const map = new Map<string, { name: string; count: number }>()
  for (const item of preview.value?.holidayList || []) {
    const entry = map.get(item.name)
    if (entry) entry.count += 1
    else map.set(item.name, { name: item.name, count: 1 })
  }
  return Array.from(map.values())
})

function handleSync(): void {
  if (!preview.value || preview.value.tooLong) {
    ElMessage.warning(t('calendar.rangeRequired'))
    return
  }
  emit('sync', {
    from: form.range[0],
    to: form.range[1],
    includeWeekends: form.includeWeekends,
    holidays: preview.value.holidayList,
    lunar: preview.value.lunar,
  })
}
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="t('calendar.syncTitle')"
    width="min(640px, 92vw)"
    :close-on-click-modal="false"
    :close-on-press-escape="!syncing"
    :show-close="!syncing"
  >
    <el-form label-position="top">
      <el-form-item :label="t('calendar.dateRange')">
        <el-config-provider :locale="elementLocale">
          <el-date-picker
            v-model="form.range"
            type="daterange"
            value-format="YYYY-MM-DD"
            :start-placeholder="t('calendar.startDate')"
            :end-placeholder="t('calendar.endDate')"
            :clearable="false"
            unlink-panels
            class="sync-range"
          />
        </el-config-provider>
      </el-form-item>
      <el-form-item>
        <el-checkbox v-model="form.includeWeekends">
          {{ t('calendar.includeWeekends') }}
        </el-checkbox>
      </el-form-item>
    </el-form>

    <div class="sync-preview">
      <div class="sync-preview__title">{{ t('calendar.preview') }}</div>
      <div v-if="preview && !preview.tooLong" class="stats-row sync-stats">
        <span class="stat-item">{{ t('calendar.totalDays') }}: {{ preview.total }}</span>
        <span class="stat-item">{{ t('calendar.workdays') }}: {{ preview.workdays }}</span>
        <span class="stat-item">{{ t('calendar.weekends') }}: {{ preview.weekends }}</span>
        <span class="stat-item">{{ t('calendar.holidays') }}: {{ preview.holidays }}</span>
      </div>
      <el-alert
        v-else-if="preview?.tooLong"
        type="warning"
        :closable="false"
        :title="t('calendar.rangeTooLong', { days: MAX_RANGE_DAYS })"
      />
      <div v-if="holidaySummary.length" class="sync-holiday-tags">
        <el-tag
          v-for="item in holidaySummary"
          :key="item.name"
          type="danger"
          size="small"
          effect="plain"
        >
          {{ item.name }} · {{ item.count }}
        </el-tag>
      </div>
      <div v-if="!form.includeWeekends" class="calendar-muted sync-note">
        {{ t('calendar.weekendsSkipped') }}
      </div>
    </div>

    <el-alert v-if="result" type="success" :closable="false" show-icon class="sync-result">
      <template #title>{{ t('calendar.syncResultTitle') }}</template>
      {{ t('calendar.syncSuccess', result) }}
    </el-alert>
    <el-alert
      v-if="error"
      type="error"
      :closable="false"
      show-icon
      :title="error"
      class="sync-result"
    />

    <template #footer>
      <el-button :disabled="syncing" @click="visible = false">
        {{ t('common.cancel') }}
      </el-button>
      <el-button
        type="primary"
        :loading="syncing"
        :disabled="!preview || preview.tooLong"
        @click="handleSync"
      >
        {{ syncing ? t('calendar.syncing') : t('calendar.confirmSync') }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.sync-range {
  width: 100%;
}

.sync-preview {
  margin-top: 4px;
  padding: 12px;
  background: var(--app-hover-bg);
  border-radius: var(--app-radius-md);
}

.sync-preview__title {
  margin-bottom: 8px;
  font-size: var(--app-font-sm);
  font-weight: 600;
  color: var(--app-text);
}

.sync-stats {
  margin-bottom: 0;
}

.sync-holiday-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 8px;
}

.sync-note {
  margin-top: 8px;
}

.sync-result {
  margin-top: 12px;
}

.calendar-muted {
  font-size: var(--app-font-xs);
  color: var(--app-text-muted);
}
</style>
