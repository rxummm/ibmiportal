<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import enUs from 'element-plus/es/locale/lang/en'
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CircleCheckFilled,
  EditPen,
  Upload,
} from '@element-plus/icons-vue'
import { useSessionStore } from '../stores/session'
import { MENU_LEVEL, useMenuStore } from '../stores/menu'
import { fetchCalendar, saveCalendarEvent, syncCalendar } from '../api/calendar'
import { formatDateTime } from '../utils/format'
import {
  DAY_TYPE,
  dayType,
  eachDate,
  endOfMonth,
  holidayInfo,
  isSameDay,
  isWeekend,
  lunarInfo,
  monthCells,
  parseDateKey,
  startOfMonth,
  toDateKey,
} from '../utils/calendar'

defineOptions({ name: 'calendar' })

const { t, locale } = useI18n()
const router = useRouter()
const session = useSessionStore()
const menu = useMenuStore()

const MENU_PATH = '/calendar'
const MAX_RANGE_DAYS = 366
const EVENT_NOTE_MAX = 200
const today = new Date()

const unavailable = computed(() => menu.loaded && !menu.hasPath(MENU_PATH))
const locked = computed(() => menu.loaded && menu.levelOf(MENU_PATH) === MENU_LEVEL.LOCKED)
// 事件备注的写权限；同步按钮由 v-permission="'calendar.sync'" 控制。
const canEditEvent = computed(() => session.permissions.includes('calendar.event'))

const unauthorized = ref(false)
const noCapability = ref(false)
const loadFailed = ref(false)
const loading = ref(false)
const month = ref(startOfMonth(new Date()))
const records = ref([])

const isZh = computed(() => String(locale.value).startsWith('zh'))

/** Element Plus 内置文案（日期选择器等）跟随页面语言。 */
const elementLocale = computed(() => (isZh.value ? zhCn : enUs))

/* ---------------- 月份与已同步记录 ---------------- */

const monthTitle = computed(() =>
  new Intl.DateTimeFormat(locale.value, { year: 'numeric', month: 'long' }).format(month.value),
)

const weekdays = computed(() => {
  const formatter = new Intl.DateTimeFormat(locale.value, { weekday: 'short' })
  // 任意一个周一作为基准即可，这里取 2026-01-05。
  const monday = new Date(2026, 0, 5)
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday)
    date.setDate(monday.getDate() + index)
    return formatter.format(date)
  })
})

const syncedMap = computed(() => {
  const map = new Map()
  for (const record of records.value) {
    const key = String(record?.calDate || '').slice(0, 10)
    if (key) map.set(key, record)
  }
  return map
})

/** 有事件备注的日期：'YYYY-MM-DD' -> 备注（空备注视为无事件）。 */
const eventMap = computed(() => {
  const map = new Map()
  for (const [key, record] of syncedMap.value) {
    const note = String(record?.eventNote || '').trim()
    if (note) map.set(key, note)
  }
  return map
})

const monthPrefix = computed(
  () => `${month.value.getFullYear()}-${String(month.value.getMonth() + 1).padStart(2, '0')}`,
)

const monthStats = computed(() => {
  const stats = { total: 0, workdays: 0, weekends: 0, holidays: 0 }
  for (const record of records.value) {
    const key = String(record?.calDate || '').slice(0, 10)
    if (!key.startsWith(monthPrefix.value)) continue
    stats.total += 1
    if (record.dayType === DAY_TYPE.WEEKEND) stats.weekends += 1
    else if (record.dayType === DAY_TYPE.HOLIDAY) stats.holidays += 1
    else stats.workdays += 1
  }
  return stats
})

const lastSyncedAt = computed(() => {
  let latest = ''
  let latestTime = 0
  for (const record of records.value) {
    const time = Date.parse(record?.syncedAt)
    if (Number.isFinite(time) && time > latestTime) {
      latestTime = time
      latest = record.syncedAt
    }
  }
  return latest
})

function holidayName(info) {
  if (!info) return ''
  return isZh.value ? info.nameZh || info.nameEn : info.nameEn || info.nameZh
}

function lunarLabel(date) {
  const info = lunarInfo(date)
  if (!info) return ''
  return isZh.value
    ? t('calendar.lunarDate', { month: info.monthCn, day: info.dayCn })
    : t('calendar.lunarDate', { month: info.month, day: info.day })
}

/** 月网格单元格 + 展示所需的派生信息。 */
const dayCells = computed(() =>
  monthCells(month.value).map((cell) => {
    if (!cell.inMonth) return { ...cell, detail: null }
    const info = holidayInfo(cell.date)
    return {
      ...cell,
      detail: {
        type: dayType(cell.date),
        holiday: info.holiday,
        holidayName: holidayName(info),
        adjustedWorkday: isWeekend(cell.date) && info.workday && !info.holiday,
        lunar: lunarLabel(cell.date),
        event: eventMap.value.get(cell.key) || '',
        synced: syncedMap.value.has(cell.key),
        today: isSameDay(cell.date, today),
      },
    }
  }),
)

/* ---------------- 年月 / 日期跳转 ---------------- */

/** 日期选择器高亮的日期（仅用于定位，不参与数据加载）。 */
const focusKey = ref('')
const dateJump = ref('')

function clearFocus() {
  focusKey.value = ''
  dateJump.value = ''
}

function jumpToMonth(value) {
  const [year, monthNumber] = String(value || '').split('-').map(Number)
  if (!year || !monthNumber) return
  const target = new Date(year, monthNumber - 1, 1)
  if (toDateKey(target).slice(0, 7) === monthPrefix.value) return
  clearFocus()
  month.value = target
}

function jumpToDate(value) {
  const date = parseDateKey(value)
  if (!date) {
    focusKey.value = ''
    return
  }
  focusKey.value = toDateKey(date)
  const target = startOfMonth(date)
  if (toDateKey(target).slice(0, 7) !== monthPrefix.value) month.value = target
}

function shiftMonth(delta) {
  clearFocus()
  month.value = new Date(month.value.getFullYear(), month.value.getMonth() + delta, 1)
}

function goCurrentMonth() {
  clearFocus()
  month.value = startOfMonth(new Date())
}

let loadToken = 0

async function loadMonth() {
  if (!session.serverId) return
  const token = (loadToken += 1)
  loading.value = true
  loadFailed.value = false
  try {
    const list = await fetchCalendar(
      session.serverId,
      toDateKey(startOfMonth(month.value)),
      toDateKey(endOfMonth(month.value)),
    )
    // 快速切换月份时丢弃过期响应，避免旧月份数据覆盖新月份。
    if (token === loadToken) records.value = list
  } catch (error) {
    if (token !== loadToken) return
    records.value = []
    const status = error?.response?.status
    if (status === 403) unauthorized.value = true
    else if (status === 404 || status === 501) noCapability.value = true
    else loadFailed.value = true
  } finally {
    if (token === loadToken) loading.value = false
  }
}

watch(month, loadMonth)
onMounted(loadMonth)

/* ---------------- 日期事件 ---------------- */

const eventVisible = ref(false)
const eventSaving = ref(false)
const eventError = ref('')
const eventForm = reactive({ date: '', note: '' })

const eventExisting = computed(() => eventMap.value.get(eventForm.date) || '')

const eventInfo = computed(() => {
  const date = parseDateKey(eventForm.date)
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

function dayTypeLabel(type) {
  if (type === DAY_TYPE.HOLIDAY) return t('calendar.holidays')
  if (type === DAY_TYPE.WEEKEND) return t('calendar.weekends')
  return t('calendar.workdays')
}

function dayTypeTagType(type) {
  if (type === DAY_TYPE.HOLIDAY) return 'danger'
  if (type === DAY_TYPE.WEEKEND) return 'info'
  return 'success'
}

function openEventDialog(cell) {
  if (!cell?.inMonth || !canEditEvent.value) return
  eventForm.date = cell.key
  eventForm.note = eventMap.value.get(cell.key) || ''
  eventError.value = ''
  eventVisible.value = true
}

async function handleSaveEvent(note) {
  if (!session.serverId) return
  const value = String(note ?? eventForm.note).trim()
  if (value.length > EVENT_NOTE_MAX) return
  eventSaving.value = true
  eventError.value = ''
  try {
    await saveCalendarEvent(session.serverId, { date: eventForm.date, note: value })
    ElMessage.success(value ? t('calendar.eventSaved') : t('calendar.eventCleared'))
    eventVisible.value = false
    await loadMonth()
  } catch (error) {
    const status = error?.response?.status
    if (status === 403) eventError.value = t('calendar.eventForbidden')
    else if (status === 404 || status === 501) eventError.value = t('calendar.unavailableHint')
    else eventError.value = t('calendar.eventFailed')
  } finally {
    eventSaving.value = false
  }
}

/* ---------------- 同步对话框 ---------------- */

const syncVisible = ref(false)
const syncing = ref(false)
const syncResult = ref(null)
const syncError = ref('')
const syncForm = reactive({ range: [], includeWeekends: true })

function openSyncDialog() {
  syncForm.range = [toDateKey(startOfMonth(month.value)), toDateKey(endOfMonth(month.value))]
  syncForm.includeWeekends = true
  syncResult.value = null
  syncError.value = ''
  syncVisible.value = true
}

/** 预览：范围内的工作日 / 周末 / 节假日数量，以及要提交的节假日和农历数据。 */
const preview = computed(() => {
  if (!syncForm.range || syncForm.range.length !== 2) return null
  const from = parseDateKey(syncForm.range[0])
  const to = parseDateKey(syncForm.range[1])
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
  const result = {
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
  const map = new Map()
  for (const item of preview.value?.holidayList || []) {
    const entry = map.get(item.name)
    if (entry) entry.count += 1
    else map.set(item.name, { name: item.name, count: 1 })
  }
  return Array.from(map.values())
})

async function handleSync() {
  if (!preview.value || preview.value.tooLong) {
    ElMessage.warning(t('calendar.rangeRequired'))
    return
  }
  syncing.value = true
  syncResult.value = null
  syncError.value = ''
  try {
    const result = await syncCalendar(session.serverId, {
      from: syncForm.range[0],
      to: syncForm.range[1],
      includeWeekends: syncForm.includeWeekends,
      holidays: preview.value.holidayList,
      lunar: preview.value.lunar,
    })
    syncResult.value = {
      total: Number(result?.total) || 0,
      workdays: Number(result?.workdays) || 0,
      weekends: Number(result?.weekends) || 0,
      holidays: Number(result?.holidays) || 0,
    }
    ElMessage.success(t('calendar.syncDone'))
    await loadMonth()
  } catch (error) {
    const status = error?.response?.status
    if (status === 403) syncError.value = t('calendar.syncForbidden')
    else if (status === 404 || status === 501) syncError.value = t('calendar.unavailableHint')
    else syncError.value = t('calendar.syncFailed')
  } finally {
    syncing.value = false
  }
}
</script>

<template>
  <div class="page-container">
    <el-card shadow="never">
      <el-result
        v-if="unavailable || noCapability"
        icon="warning"
        :title="t('calendar.unavailable')"
        :sub-title="t('calendar.unavailableHint')"
      >
        <template #extra>
          <el-button type="primary" @click="router.push('/')">
            {{ t('common.backToHome') }}
          </el-button>
        </template>
      </el-result>

      <el-result
        v-else-if="locked || unauthorized"
        icon="warning"
        :title="t('calendar.unauthorized')"
        :sub-title="t('calendar.unauthorizedHint')"
      >
        <template #extra>
          <el-button type="primary" @click="router.push('/')">
            {{ t('common.backToHome') }}
          </el-button>
        </template>
      </el-result>

      <template v-else>
        <div class="calendar-toolbar">
          <div class="calendar-nav">
            <el-button-group>
              <el-button :aria-label="t('calendar.prevMonth')" @click="shiftMonth(-1)">
                <el-icon><ArrowLeft /></el-icon>
              </el-button>
              <el-button :aria-label="t('calendar.nextMonth')" @click="shiftMonth(1)">
                <el-icon><ArrowRight /></el-icon>
              </el-button>
            </el-button-group>
            <el-button @click="goCurrentMonth">
              <el-icon><Calendar /></el-icon>
              <span>{{ t('calendar.thisMonth') }}</span>
            </el-button>
            <el-config-provider :locale="elementLocale">
              <div class="calendar-jump">
                <el-date-picker
                  :model-value="monthPrefix"
                  type="month"
                  value-format="YYYY-MM"
                  :clearable="false"
                  :placeholder="t('calendar.monthPlaceholder')"
                  :aria-label="t('calendar.jumpMonth')"
                  class="calendar-picker calendar-picker--month"
                  @update:model-value="jumpToMonth"
                />
                <el-date-picker
                  v-model="dateJump"
                  type="date"
                  value-format="YYYY-MM-DD"
                  :clearable="false"
                  :placeholder="t('calendar.datePlaceholder')"
                  :aria-label="t('calendar.jumpDate')"
                  class="calendar-picker calendar-picker--date"
                  @change="jumpToDate"
                />
              </div>
            </el-config-provider>
            <h3 class="calendar-title">{{ monthTitle }}</h3>
          </div>
          <el-button v-permission="'calendar.sync'" type="primary" @click="openSyncDialog">
            <el-icon><Upload /></el-icon>
            <span>{{ t('calendar.syncButton') }}</span>
          </el-button>
        </div>

        <el-alert v-if="loadFailed" type="error" :closable="false" show-icon class="mb16">
          <template #title>
            <span>{{ t('calendar.loadFailed') }}</span>
            <el-button link type="primary" size="small" @click="loadMonth">
              {{ t('calendar.retry') }}
            </el-button>
          </template>
        </el-alert>

        <div v-loading="loading" class="calendar-card">
          <div class="calendar-weekdays">
            <div v-for="weekday in weekdays" :key="weekday">{{ weekday }}</div>
          </div>
          <div class="calendar-grid">
            <div
              v-for="cell in dayCells"
              :key="cell.key"
              class="calendar-cell"
              :class="{
                'is-outside': !cell.inMonth,
                'is-weekend': cell.detail?.type === DAY_TYPE.WEEKEND,
                'is-holiday': cell.detail?.holiday,
                'is-adjusted': cell.detail?.adjustedWorkday,
                'is-today': cell.detail?.today,
                'is-focus': cell.key === focusKey,
              }"
              @dblclick="openEventDialog(cell)"
            >
              <template v-if="cell.inMonth">
                <div class="cell-head">
                  <span class="cell-day">{{ cell.date.getDate() }}</span>
                  <el-tooltip
                    v-if="cell.detail?.synced"
                    :content="t('calendar.synced')"
                    placement="top"
                  >
                    <el-icon class="cell-synced"><CircleCheckFilled /></el-icon>
                  </el-tooltip>
                </div>
                <div v-if="cell.detail?.lunar" class="cell-lunar">{{ cell.detail.lunar }}</div>
                <el-tooltip
                  v-if="cell.detail?.event"
                  :content="cell.detail.event"
                  placement="top"
                >
                  <div class="cell-event">
                    <el-icon class="cell-event__icon"><EditPen /></el-icon>
                    <span class="cell-event__text">{{ cell.detail.event }}</span>
                  </div>
                </el-tooltip>
                <div class="cell-tags">
                  <el-tag
                    v-if="cell.detail?.holiday"
                    type="danger"
                    size="small"
                    effect="light"
                    class="cell-tag"
                  >
                    {{ cell.detail.holidayName || t('calendar.holidays') }}
                  </el-tag>
                  <el-tag
                    v-else-if="cell.detail?.adjustedWorkday"
                    type="warning"
                    size="small"
                    effect="plain"
                    class="cell-tag"
                  >
                    {{ t('calendar.adjustedWorkday') }}
                  </el-tag>
                </div>
              </template>
              <span v-else class="cell-outside">{{ cell.date.getDate() }}</span>
            </div>
          </div>
        </div>
        <div class="calendar-hint calendar-muted">
          {{ canEditEvent ? t('calendar.eventHint') : t('calendar.eventForbidden') }}
        </div>

        <div class="calendar-footer">
          <template v-if="monthStats.total">
            <div class="calendar-stats">
              <el-tag type="success" effect="plain" size="small">
                <el-icon class="stat-icon"><CircleCheckFilled /></el-icon>
                {{ t('calendar.syncedDays', { count: monthStats.total }) }}
              </el-tag>
              <el-tag type="info" effect="plain" size="small">
                {{ t('calendar.workdays') }}: {{ monthStats.workdays }}
              </el-tag>
              <el-tag type="info" effect="plain" size="small">
                {{ t('calendar.weekends') }}: {{ monthStats.weekends }}
              </el-tag>
              <el-tag type="danger" effect="plain" size="small">
                {{ t('calendar.holidays') }}: {{ monthStats.holidays }}
              </el-tag>
            </div>
            <span v-if="lastSyncedAt" class="calendar-muted">
              {{ t('calendar.lastSyncedAt', { time: formatDateTime(lastSyncedAt, locale) }) }}
            </span>
          </template>
          <span v-else class="calendar-muted">{{ t('calendar.notSyncedMonth') }}</span>
        </div>
      </template>
    </el-card>

    <el-dialog
      v-model="syncVisible"
      :title="t('calendar.syncTitle')"
      width="min(560px, 92vw)"
      :close-on-click-modal="false"
      :close-on-press-escape="!syncing"
      :show-close="!syncing"
    >
      <el-form label-position="top">
        <el-form-item :label="t('calendar.dateRange')">
          <el-config-provider :locale="elementLocale">
            <el-date-picker
              v-model="syncForm.range"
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
          <el-checkbox v-model="syncForm.includeWeekends">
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
        <div v-if="!syncForm.includeWeekends" class="calendar-muted sync-note">
          {{ t('calendar.weekendsSkipped') }}
        </div>
      </div>

      <el-alert
        v-if="syncResult"
        type="success"
        :closable="false"
        show-icon
        class="sync-result"
      >
        <template #title>{{ t('calendar.syncResultTitle') }}</template>
        {{ t('calendar.syncSuccess', syncResult) }}
      </el-alert>
      <el-alert
        v-if="syncError"
        type="error"
        :closable="false"
        show-icon
        :title="syncError"
        class="sync-result"
      />

      <template #footer>
        <el-button :disabled="syncing" @click="syncVisible = false">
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

    <el-dialog
      v-model="eventVisible"
      :title="t('calendar.eventTitle')"
      width="min(520px, 92vw)"
      :close-on-click-modal="false"
      :close-on-press-escape="!eventSaving"
      :show-close="!eventSaving"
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

      <el-form label-position="top" class="event-form" @submit.prevent="handleSaveEvent()">
        <el-form-item :label="t('calendar.eventNote')">
          <el-input
            v-model="eventForm.note"
            type="textarea"
            :rows="4"
            :maxlength="EVENT_NOTE_MAX"
            show-word-limit
            :placeholder="t('calendar.eventPlaceholder')"
            :disabled="eventSaving"
          />
        </el-form-item>
      </el-form>

      <el-alert v-if="eventError" type="error" :closable="false" show-icon :title="eventError" />

      <template #footer>
        <el-button :disabled="eventSaving" @click="eventVisible = false">
          {{ t('common.cancel') }}
        </el-button>
        <el-button
          v-if="eventExisting"
          type="danger"
          plain
          :disabled="eventSaving"
          @click="handleSaveEvent('')"
        >
          {{ t('calendar.eventClear') }}
        </el-button>
        <el-button
          type="primary"
          :loading="eventSaving"
          :disabled="!eventForm.note.trim() && !eventExisting"
          @click="handleSaveEvent()"
        >
          {{ t('calendar.eventSave') }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.calendar-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.calendar-nav {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.calendar-title {
  margin: 0;
  font-size: var(--app-font-lg);
  font-weight: 600;
  color: var(--app-text);
}

.calendar-jump {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.calendar-picker--month {
  width: 130px;
}

.calendar-picker--date {
  width: 150px;
}

.calendar-card {
  overflow: hidden;
  background: var(--app-card-bg);
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-md);
}

.calendar-weekdays {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  background: var(--app-hover-bg);
  border-bottom: 1px solid var(--app-border);
}

.calendar-weekdays > div {
  padding: 8px 4px;
  text-align: center;
  font-size: var(--app-font-xs);
  color: var(--app-text-muted);
}

.calendar-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 1px;
  background: var(--app-border-light);
}

.calendar-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  min-height: 96px;
  padding: 6px 8px;
  background: var(--app-card-bg);
  transition: background 0.15s;
}

.calendar-cell.is-outside {
  background: var(--app-bg);
}

.cell-outside {
  font-size: var(--app-font-xs);
  color: var(--app-text-muted);
  opacity: 0.55;
}

/* 周末弱化：浅底 + 弱化日期颜色；节假日优先级更高。 */
.calendar-cell.is-weekend {
  background: var(--app-hover-bg);
}

.calendar-cell.is-weekend .cell-day {
  font-weight: 500;
  color: var(--app-text-muted);
}

.calendar-cell.is-holiday {
  background: color-mix(in srgb, var(--app-danger) 7%, var(--app-card-bg));
}

.calendar-cell.is-holiday .cell-day {
  color: var(--app-danger);
}

.calendar-cell.is-adjusted .cell-day {
  color: var(--app-warning);
}

.calendar-cell.is-today {
  box-shadow: inset 0 0 0 2px var(--app-primary);
}

.calendar-cell.is-today .cell-day {
  color: var(--app-primary);
}

.calendar-cell:not(.is-outside) {
  cursor: pointer;
}

.calendar-cell.is-focus {
  box-shadow: inset 0 0 0 2px var(--app-warning);
}

.cell-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}

.cell-day {
  font-size: var(--app-font-md);
  font-weight: 600;
  color: var(--app-text);
}

.cell-synced {
  flex-shrink: 0;
  font-size: var(--app-font-md);
  color: var(--app-success);
}

.cell-lunar {
  overflow: hidden;
  font-size: var(--app-font-xs);
  color: var(--app-text-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cell-event {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  padding: 2px 4px;
  border-radius: var(--app-radius-sm);
  background: var(--app-primary-soft);
  color: var(--app-primary);
  font-size: var(--app-font-xs);
  line-height: 1.4;
}

.cell-event__icon {
  flex-shrink: 0;
  font-size: var(--app-font-xs);
}

.cell-event__text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cell-tags {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.cell-tag {
  max-width: 100%;
}

.cell-tag :deep(.el-tag__content) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.calendar-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 12px;
}

.calendar-stats {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.stat-icon {
  margin-right: 2px;
  vertical-align: -2px;
}

.calendar-muted {
  font-size: var(--app-font-xs);
  color: var(--app-text-muted);
}

.calendar-hint {
  margin-top: 8px;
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

@media (max-width: 768px) {
  .calendar-title {
    width: 100%;
    order: -1;
  }

  .calendar-cell {
    min-height: 72px;
    padding: 4px;
  }

  .cell-lunar {
    font-size: var(--app-font-xs);
  }

  .calendar-jump {
    width: 100%;
  }

  .calendar-picker--month,
  .calendar-picker--date {
    flex: 1 1 130px;
    width: auto;
  }
}
</style>
