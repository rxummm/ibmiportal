<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElNotification } from 'element-plus'
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CircleCheckFilled,
  Download,
  Upload,
} from '@element-plus/icons-vue'
import { useSessionStore } from '../stores/session'
import { MENU_LEVEL, useMenuStore } from '../stores/menu'
import { saveCalendarEvent, syncCalendar } from '../api/calendar'
import { categoryOf } from '../constants/calendarEvents'
import { formatDateTime } from '../utils/format'
import { buildIcs } from '../utils/ics'
import { saveBlob } from '../utils/download'
import { useInterval } from '../composables/useInterval'
import { errorStatus, useCalendarData } from '../composables/useCalendarData'
import type {
  CalendarEventMeta,
  CalendarSyncFormPayload,
  SyncResultSummary,
} from '../composables/useCalendarData'
import ErrorResult from '../components/ErrorResult.vue'
import TableActions from '../components/TableActions.vue'
import CalendarGrid from '../components/calendar/CalendarGrid.vue'
import CalendarAgenda from '../components/calendar/CalendarAgenda.vue'
import CalendarEventDialog from '../components/calendar/CalendarEventDialog.vue'
import CalendarSyncDialog from '../components/calendar/CalendarSyncDialog.vue'

defineOptions({ name: 'calendar' })

const { t, locale } = useI18n()
const session = useSessionStore()
const menu = useMenuStore()

const MENU_PATH = '/calendar'
const EVENT_NOTE_MAX = 200

const {
  unauthorized,
  noCapability,
  loadFailed,
  loading,
  month,
  viewMode,
  eventMeta,
  eventMap,
  elementLocale,
  weekdays,
  rangeTitle,
  prevRangeLabel,
  nextRangeLabel,
  currentRangeLabel,
  monthPrefix,
  monthStats,
  lastSyncedAt,
  dayCells,
  weekDayCells,
  agendaItems,
  focusKey,
  dateJump,
  metaKey,
  metaOf,
  agendaDateLabel,
  handleViewChange,
  jumpToMonth,
  jumpToDate,
  shiftRange,
  goCurrentRange,
  loadMonth,
} = useCalendarData()

const unavailable = computed(() => menu.loaded && !menu.hasPath(MENU_PATH))
const locked = computed(() => menu.loaded && menu.levelOf(MENU_PATH) === MENU_LEVEL.LOCKED)
// 事件备注的写权限；同步按钮由 v-permission="'calendar.sync'" 控制。
const canEditEvent = computed(() => session.permissions.includes('calendar.event'))

/* ---------------- 提醒（页面内通知） ---------------- */
const notifiedReminders = new Set<string>()

function showReminder(dateKey: string, meta?: CalendarEventMeta): void {
  const note = eventMap.value.get(dateKey) || ''
  const category = categoryOf(meta?.category)
  const title = t('calendar.reminderTitle')
  const message = note ? `${agendaDateLabel(dateKey)} · ${note}` : agendaDateLabel(dateKey)
  ElNotification({
    title,
    message,
    type: category.notifyType,
    duration: 10000,
    position: 'bottom-right',
  })
  // 浏览器通知是可选增强：只有用户授权且勾选了才发送。
  if (
    meta?.browserNotify &&
    typeof Notification !== 'undefined' &&
    Notification.permission === 'granted'
  ) {
    try {
      new Notification(title, { body: message })
    } catch {
      // 某些环境不支持构造 Notification，忽略即可。
    }
  }
}

/** 每 30 秒检查一次到点的提醒；同一条提醒只提示一次。 */
function checkReminders(): void {
  const now = Date.now()
  for (const [key, meta] of Object.entries(eventMeta.value)) {
    if (!meta?.remindAt) continue
    const [serverId, dateKey] = key.split('|')
    if (serverId !== session.serverId || !dateKey) continue
    const due = Date.parse(meta.remindAt)
    if (!Number.isFinite(due) || due > now) continue
    // 超过 24 小时的旧提醒不再打扰。
    if (now - due > 24 * 3600 * 1000) continue
    const id = `${key}|${meta.remindAt}`
    if (notifiedReminders.has(id)) continue
    notifiedReminders.add(id)
    showReminder(dateKey, meta)
  }
}

async function ensureNotifyPermission(): Promise<void> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'default') return
  try {
    await Notification.requestPermission()
  } catch {
    // 用户拒绝或浏览器不支持时静默降级为页面内提示。
  }
}

// keep-alive 页面停用 / 卸载时自动清理，重新激活后恢复。
const reminder = useInterval(checkReminders, 30_000, { immediate: false })

onMounted(() => {
  loadMonth()
  checkReminders()
  reminder.start()
})

/* ---------------- ICS 导出（纯前端） ---------------- */
function handleExportIcs(): void {
  if (!agendaItems.value.length) {
    ElMessage.info(t('calendar.exportEmpty'))
    return
  }
  const events = agendaItems.value.map((item) => ({
    date: item.date,
    summary: item.note,
    category: t(item.category.labelKey),
    remindAt: item.remindAt,
  }))
  const ics = buildIcs(events, {
    calendarName: t('calendar.exportName', { month: monthPrefix.value }),
  })
  saveBlob(
    new Blob([ics], { type: 'text/calendar;charset=utf-8' }),
    `calendar-${monthPrefix.value}.ics`,
  )
  ElMessage.success(t('calendar.exportSuccess'))
}

/* ---------------- 日期事件 ---------------- */
const eventVisible = ref(false)
const eventSaving = ref(false)
const eventError = ref('')
const eventDate = ref('')
const eventExistingNote = ref('')
const eventMetaValue = ref<CalendarEventMeta>({})

function openEventDialog(cell?: { inMonth: boolean; key: string } | null): void {
  if (!cell?.inMonth || !canEditEvent.value) return
  eventDate.value = cell.key
  eventExistingNote.value = eventMap.value.get(cell.key) || ''
  eventMetaValue.value = metaOf(cell.key)
  eventError.value = ''
  eventVisible.value = true
}

async function handleSaveEvent(payload: {
  note: string
  category: string
  remindAt: string
  browserNotify: boolean
}): Promise<void> {
  if (!session.serverId) return
  const value = String(payload.note ?? '').trim()
  if (value.length > EVENT_NOTE_MAX) return
  eventSaving.value = true
  eventError.value = ''
  try {
    await saveCalendarEvent(session.serverId, { date: eventDate.value, note: value })

    // 分类 / 提醒只保存在本机；清除事件时一并清除。
    const key = metaKey(eventDate.value)
    if (!value) {
      if (eventMeta.value[key]) {
        const next = { ...eventMeta.value }
        delete next[key]
        eventMeta.value = next
      }
    } else {
      const remindAt = payload.remindAt || ''
      if (remindAt && payload.browserNotify) await ensureNotifyPermission()
      eventMeta.value = {
        ...eventMeta.value,
        [key]: {
          category: payload.category,
          remindAt,
          browserNotify: Boolean(remindAt && payload.browserNotify),
        },
      }
    }

    ElMessage.success(value ? t('calendar.eventSaved') : t('calendar.eventCleared'))
    eventVisible.value = false
    await loadMonth()
  } catch (error) {
    const status = errorStatus(error)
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
const syncResult = ref<SyncResultSummary | null>(null)
const syncError = ref('')

function openSyncDialog(): void {
  syncResult.value = null
  syncError.value = ''
  syncVisible.value = true
}

/** 工具栏操作：同步按钮沿用按钮级权限控制。 */
const toolbarActions = computed(() => [
  {
    key: 'sync',
    labelKey: 'calendar.syncButton',
    type: 'primary',
    icon: Upload,
    handler: openSyncDialog,
    hidden: !session.permissions.includes('calendar.sync'),
  },
])

async function handleSync(payload: CalendarSyncFormPayload): Promise<void> {
  syncing.value = true
  syncResult.value = null
  syncError.value = ''
  try {
    const result = await syncCalendar(session.serverId, payload)
    syncResult.value = {
      total: Number(result?.total) || 0,
      workdays: Number(result?.workdays) || 0,
      weekends: Number(result?.weekends) || 0,
      holidays: Number(result?.holidays) || 0,
    }
    ElMessage.success(t('calendar.syncDone'))
    await loadMonth()
  } catch (error) {
    const status = errorStatus(error)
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
      <ErrorResult
        v-if="unavailable || noCapability"
        :code="t('calendar.unavailable')"
        :subtitle="t('calendar.unavailableHint')"
      />

      <ErrorResult
        v-else-if="locked || unauthorized"
        :code="t('calendar.unauthorized')"
        :subtitle="t('calendar.unauthorizedHint')"
      />

      <template v-else>
        <div class="calendar-toolbar">
          <div class="calendar-nav">
            <el-button-group>
              <el-button :aria-label="prevRangeLabel" @click="shiftRange(-1)">
                <el-icon><ArrowLeft /></el-icon>
              </el-button>
              <el-button :aria-label="nextRangeLabel" @click="shiftRange(1)">
                <el-icon><ArrowRight /></el-icon>
              </el-button>
            </el-button-group>
            <el-button @click="goCurrentRange">
              <el-icon><Calendar /></el-icon>
              <span>{{ currentRangeLabel }}</span>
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
            <h3 class="calendar-title">{{ rangeTitle }}</h3>
          </div>
          <div class="calendar-toolbar__actions">
            <el-radio-group v-model="viewMode" size="small" @change="handleViewChange">
              <el-radio-button value="month">{{ t('calendar.viewMonth') }}</el-radio-button>
              <el-radio-button value="week">{{ t('calendar.viewWeek') }}</el-radio-button>
              <el-radio-button value="list">{{ t('calendar.viewList') }}</el-radio-button>
            </el-radio-group>
            <el-button plain :icon="Download" @click="handleExportIcs">
              {{ t('calendar.exportIcs') }}
            </el-button>
            <TableActions :actions="toolbarActions" class="calendar-sync" />
          </div>
        </div>

        <el-alert v-if="loadFailed" type="error" :closable="false" show-icon class="mb-3">
          <template #title>
            <span>{{ t('calendar.loadFailed') }}</span>
            <el-button link type="primary" size="small" @click="loadMonth">
              {{ t('calendar.retry') }}
            </el-button>
          </template>
        </el-alert>

        <CalendarGrid
          :view-mode="viewMode"
          :weekdays="weekdays"
          :day-cells="dayCells"
          :week-day-cells="weekDayCells"
          :focus-key="focusKey"
          :loading="loading"
          @open-event="openEventDialog"
        />

        <CalendarAgenda v-if="viewMode === 'list'" :items="agendaItems" :loading="loading" />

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

    <CalendarSyncDialog
      v-model="syncVisible"
      :month="month"
      :syncing="syncing"
      :result="syncResult"
      :error="syncError"
      @sync="handleSync"
    />

    <CalendarEventDialog
      v-model="eventVisible"
      :date="eventDate"
      :existing-note="eventExistingNote"
      :meta="eventMetaValue"
      :saving="eventSaving"
      :error="eventError"
      @save="handleSaveEvent"
    />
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

.calendar-sync {
  flex-shrink: 0;
}

.calendar-toolbar__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.calendar-toolbar__actions :deep(.el-button) {
  margin-left: 0;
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

@media (max-width: 768px) {
  .calendar-title {
    width: 100%;
    order: -1;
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
