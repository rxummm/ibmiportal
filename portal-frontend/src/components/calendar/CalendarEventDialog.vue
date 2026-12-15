<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import enUs from 'element-plus/es/locale/lang/en'
import { DEFAULT_EVENT_CATEGORY, EVENT_CATEGORIES } from '../../constants/calendarEvents'
import { DAY_TYPE, dayType, holidayInfo, lunarInfo, parseDateKey } from '../../utils/calendar'
import type { DayType, HolidayInfo } from '../../utils/calendar'
import type { CalendarEventMeta } from '../../composables/useCalendarData'

// 日期事件对话框：备注写后端，分类 / 提醒由父级保存到本机。
const EVENT_NOTE_MAX = 200

const props = defineProps<{
  modelValue: boolean
  date: string
  existingNote: string
  meta: CalendarEventMeta
  saving: boolean
  error: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  save: [payload: { note: string; category: string; remindAt: string; browserNotify: boolean }]
}>()

const { t, locale } = useI18n()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const form = reactive({
  note: '',
  category: DEFAULT_EVENT_CATEGORY,
  remindAt: '',
  browserNotify: false,
})

// 每次打开（或切换到另一天）时按当前记录和本机元数据初始化表单。
watch(
  () => [props.modelValue, props.date] as const,
  ([open]) => {
    if (!open) return
    form.note = props.existingNote
    form.category = props.meta.category || DEFAULT_EVENT_CATEGORY
    form.remindAt = props.meta.remindAt || ''
    form.browserNotify = Boolean(props.meta.browserNotify)
  },
)

const isZh = computed(() => String(locale.value).startsWith('zh'))
const elementLocale = computed(() => (isZh.value ? zhCn : enUs))

function holidayName(info: HolidayInfo | null | undefined): string {
  if (!info) return ''
  return isZh.value ? info.nameZh || info.nameEn : info.nameEn || info.nameZh
}

function lunarLabel(date: Date): string {
  const info = lunarInfo(date)
  if (!info) return ''
  return isZh.value
    ? t('calendar.lunarDate', { month: info.monthCn, day: info.dayCn })
    : t('calendar.lunarDate', { month: info.month, day: info.day })
}

const eventInfo = computed(() => {
  const date = parseDateKey(props.date)
  if (!date) return null
  const info = holidayInfo(date)
  return {
    title: new Intl.DateTimeFormat(locale.value, { dateStyle: 'full' }).format(date),
    type: dayType(date),
    holiday: info.holiday,
    holidayName: holidayName(info),
    lunar: lunarLabel(date),
  }
})

function dayTypeLabel(type: DayType): string {
  if (type === DAY_TYPE.HOLIDAY) return t('calendar.holidays')
  if (type === DAY_TYPE.WEEKEND) return t('calendar.weekends')
  return t('calendar.workdays')
}

function dayTypeTagType(type: DayType): string {
  if (type === DAY_TYPE.HOLIDAY) return 'danger'
  if (type === DAY_TYPE.WEEKEND) return 'info'
  return 'success'
}

/** note 显式传入时用于“清除事件”。 */
function handleSave(note?: string): void {
  emit('save', {
    note: String(note ?? form.note),
    category: form.category,
    remindAt: form.remindAt,
    browserNotify: form.browserNotify,
  })
}
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="t('calendar.eventTitle')"
    width="min(480px, 92vw)"
    :close-on-click-modal="false"
    :close-on-press-escape="!saving"
    :show-close="!saving"
  >
    <div v-if="eventInfo" class="event-date">
      <div class="event-date__title">{{ eventInfo.title }}</div>
      <div class="event-date__meta">
        <el-tag :type="dayTypeTagType(eventInfo.type)" size="small" effect="plain">
          {{ dayTypeLabel(eventInfo.type) }}
        </el-tag>
        <el-tag v-if="eventInfo.holiday" type="danger" size="small" effect="light">
          {{ eventInfo.holidayName || t('calendar.holidays') }}
        </el-tag>
        <span v-if="eventInfo.lunar">{{ eventInfo.lunar }}</span>
      </div>
    </div>

    <el-form label-position="top" class="event-form" @submit.prevent="handleSave()">
      <el-form-item :label="t('calendar.eventNote')">
        <el-input
          v-model="form.note"
          type="textarea"
          :rows="4"
          :maxlength="EVENT_NOTE_MAX"
          show-word-limit
          :placeholder="t('calendar.eventPlaceholder')"
          :disabled="saving"
        />
      </el-form-item>
      <el-form-item :label="t('calendar.eventCategory')">
        <el-select v-model="form.category" :disabled="saving" class="full-width">
          <el-option
            v-for="category in EVENT_CATEGORIES"
            :key="category.value"
            :value="category.value"
            :label="t(category.labelKey)"
          >
            <span class="category-option" :style="{ '--event-color': category.colorVar }">
              <span class="category-dot" />
              {{ t(category.labelKey) }}
            </span>
          </el-option>
        </el-select>
      </el-form-item>
      <el-form-item :label="t('calendar.eventReminder')">
        <el-config-provider :locale="elementLocale">
          <el-date-picker
            v-model="form.remindAt"
            type="datetime"
            value-format="YYYY-MM-DDTHH:mm:ss"
            :clearable="true"
            :placeholder="t('calendar.reminderPlaceholder')"
            :disabled="saving"
            class="full-width"
          />
        </el-config-provider>
        <el-checkbox
          v-if="form.remindAt"
          v-model="form.browserNotify"
          :disabled="saving"
          class="reminder-browser"
        >
          {{ t('calendar.browserNotify') }}
        </el-checkbox>
      </el-form-item>
    </el-form>

    <el-alert v-if="error" type="error" :closable="false" show-icon :title="error" />

    <template #footer>
      <el-button :disabled="saving" @click="visible = false">
        {{ t('common.cancel') }}
      </el-button>
      <el-button v-if="existingNote" type="danger" plain :disabled="saving" @click="handleSave('')">
        {{ t('calendar.eventClear') }}
      </el-button>
      <el-button
        type="primary"
        :loading="saving"
        :disabled="!form.note.trim() && !existingNote"
        @click="handleSave()"
      >
        {{ t('calendar.eventSave') }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.full-width {
  width: 100%;
}

.event-date {
  padding: 12px;
  background: var(--app-hover-bg);
  border-radius: var(--app-radius-md);
  line-height: 1.6;
}

.event-date__title {
  font-weight: 600;
  color: var(--app-text);
}

.event-date__meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 6px;
  font-size: var(--app-font-xs);
  color: var(--app-text-secondary);
}

.event-form {
  margin-top: 12px;
}

/* ---- 事件分类 ---- */
.category-option {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.category-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: var(--app-radius-pill);
  background: var(--event-color, var(--app-primary));
}

.reminder-browser {
  margin-top: 8px;
}
</style>
