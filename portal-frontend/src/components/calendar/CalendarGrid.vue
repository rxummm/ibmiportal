<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Bell, CircleCheckFilled, EditPen } from '@element-plus/icons-vue'
import { DAY_TYPE } from '../../utils/calendar'
import type { CalendarViewMode, DayCell, WeekDayCell } from '../../composables/useCalendarData'

// 月 / 周网格：只负责展示与双击单元格，事件由父级处理。
defineProps<{
  viewMode: CalendarViewMode
  weekdays: string[]
  dayCells: DayCell[]
  weekDayCells: WeekDayCell[]
  focusKey: string
  loading: boolean
}>()

const emit = defineEmits<{
  'open-event': [cell: { inMonth: boolean; key: string }]
}>()

const { t, locale } = useI18n()

function weekdayName(date: Date): string {
  return new Intl.DateTimeFormat(locale.value, { weekday: 'short' }).format(date)
}
</script>

<template>
  <!-- 月视图 -->
  <div v-if="viewMode === 'month'" v-loading="loading" class="calendar-card">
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
        @dblclick="emit('open-event', cell)"
      >
        <template v-if="cell.inMonth">
          <div class="cell-head">
            <span class="cell-day">{{ cell.date.getDate() }}</span>
            <el-tooltip v-if="cell.detail?.synced" :content="t('calendar.synced')" placement="top">
              <el-icon class="cell-synced"><CircleCheckFilled /></el-icon>
            </el-tooltip>
          </div>
          <div v-if="cell.detail?.lunar" class="cell-lunar">{{ cell.detail.lunar }}</div>
          <el-tooltip v-if="cell.detail?.event" :content="cell.detail.event" placement="top">
            <div
              class="cell-event"
              :class="`cell-event--${cell.detail.eventCategory.value}`"
              :style="{ '--event-color': cell.detail.eventCategory.colorVar }"
            >
              <el-icon class="cell-event__icon">
                <component :is="cell.detail.hasReminder ? Bell : EditPen" />
              </el-icon>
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

  <!-- 周视图 -->
  <div v-else-if="viewMode === 'week'" v-loading="loading" class="calendar-card">
    <div class="week-grid">
      <div
        v-for="cell in weekDayCells"
        :key="cell.key"
        class="week-day"
        :class="{
          'is-weekend': cell.detail.type === DAY_TYPE.WEEKEND,
          'is-holiday': cell.detail.holiday,
          'is-today': cell.detail.today,
          'is-focus': cell.key === focusKey,
        }"
        @dblclick="emit('open-event', cell)"
      >
        <div class="week-day__head">
          <span class="week-day__weekday">{{ weekdayName(cell.date) }}</span>
          <span class="week-day__date">{{ cell.date.getDate() }}</span>
          <el-tooltip v-if="cell.detail.synced" :content="t('calendar.synced')" placement="top">
            <el-icon class="cell-synced"><CircleCheckFilled /></el-icon>
          </el-tooltip>
        </div>
        <div v-if="cell.detail.lunar" class="cell-lunar">{{ cell.detail.lunar }}</div>
        <div
          v-if="cell.detail.event"
          class="cell-event"
          :class="`cell-event--${cell.detail.eventCategory.value}`"
          :style="{ '--event-color': cell.detail.eventCategory.colorVar }"
        >
          <el-icon class="cell-event__icon">
            <component :is="cell.detail.hasReminder ? Bell : EditPen" />
          </el-icon>
          <span class="cell-event__text">{{ cell.detail.event }}</span>
        </div>
        <div class="cell-tags">
          <el-tag
            v-if="cell.detail.holiday"
            type="danger"
            size="small"
            effect="light"
            class="cell-tag"
          >
            {{ cell.detail.holidayName || t('calendar.holidays') }}
          </el-tag>
          <el-tag
            v-else-if="cell.detail.adjustedWorkday"
            type="warning"
            size="small"
            effect="plain"
            class="cell-tag"
          >
            {{ t('calendar.adjustedWorkday') }}
          </el-tag>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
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
  transition: background var(--app-transition-fast);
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
  border-left: 3px solid var(--event-color, var(--app-primary));
  border-radius: var(--app-radius-sm);
  background: color-mix(in srgb, var(--event-color, var(--app-primary)) 12%, transparent);
  color: var(--event-color, var(--app-primary));
  font-size: var(--app-font-xs);
  line-height: 1.4;
}

.cell-event--MEETING {
  --event-color: var(--app-primary);
}

.cell-event--TASK {
  --event-color: var(--app-success);
}

.cell-event--REMINDER {
  --event-color: var(--app-warning);
}

.cell-event--OTHER {
  --event-color: var(--app-info);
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

/* ---- 周视图 ---- */
.week-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 1px;
  background: var(--app-border-light);
}

.week-day {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  min-height: 160px;
  padding: 8px;
  background: var(--app-card-bg);
}

.week-day.is-weekend {
  background: var(--app-hover-bg);
}

.week-day.is-holiday {
  background: color-mix(in srgb, var(--app-danger) 7%, var(--app-card-bg));
}

.week-day.is-today {
  box-shadow: inset 0 0 0 2px var(--app-primary);
}

.week-day.is-focus {
  box-shadow: inset 0 0 0 2px var(--app-warning);
}

.week-day__head {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.week-day__weekday {
  color: var(--app-text-muted);
  font-size: var(--app-font-xs);
}

.week-day__date {
  color: var(--app-text);
  font-size: var(--app-font-lg);
  font-weight: 600;
}

@media (max-width: 768px) {
  .week-grid {
    grid-template-columns: repeat(7, minmax(110px, 1fr));
    overflow-x: auto;
  }
}

@media (max-width: 768px) {
  .calendar-cell {
    min-height: 72px;
    padding: 4px;
  }

  .cell-lunar {
    font-size: var(--app-font-xs);
  }
}
</style>
