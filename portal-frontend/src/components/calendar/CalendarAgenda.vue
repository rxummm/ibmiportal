<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Bell } from '@element-plus/icons-vue'
import RxSkeleton from '../RxSkeleton.vue'
import { formatDateTime } from '../../utils/format'
import { parseDateKey } from '../../utils/calendar'
import type { AgendaItem } from '../../composables/useCalendarData'

// 日程列表：当前月所有带备注的日期。
defineProps<{ items: AgendaItem[]; loading: boolean }>()

const { t, locale } = useI18n()

function agendaDateLabel(key: string): string {
  const date = parseDateKey(key)
  if (!date) return key
  return new Intl.DateTimeFormat(locale.value, {
    month: 'short',
    day: 'numeric',
    weekday: 'short',
  }).format(date)
}
</script>

<template>
  <div class="calendar-card agenda-card">
    <!-- 首次加载用骨架屏；已有日程时刷新不遮挡内容。 -->
    <RxSkeleton :loading="loading && !items.length" :rows="4">
      <el-empty v-if="!items.length" :description="t('calendar.agendaEmpty')" :image-size="64" />
      <el-timeline v-else class="agenda-timeline">
        <el-timeline-item
          v-for="item in items"
          :key="item.date"
          :timestamp="agendaDateLabel(item.date)"
          :type="item.category.tagType"
          placement="top"
        >
          <div class="agenda-item">
            <div class="agenda-item__head">
              <el-tag :type="item.category.tagType" size="small" effect="plain">
                {{ t(item.category.labelKey) }}
              </el-tag>
              <span v-if="item.remindAt" class="agenda-item__remind">
                <el-icon><Bell /></el-icon>
                {{ t('calendar.reminderAt', { time: formatDateTime(item.remindAt, locale) }) }}
              </span>
            </div>
            <div class="agenda-item__note">{{ item.note }}</div>
          </div>
        </el-timeline-item>
      </el-timeline>
    </RxSkeleton>
  </div>
</template>

<style scoped>
.calendar-card {
  overflow: hidden;
  background: var(--app-card-bg);
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-md);
}

/* ---- 日程列表 ---- */
.agenda-card {
  padding: 16px;
}

.agenda-timeline {
  margin: 0;
  padding-left: 4px;
}

.agenda-item__head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.agenda-item__remind {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--app-text-muted);
  font-size: var(--app-font-xs);
}

.agenda-item__note {
  margin-top: 4px;
  color: var(--app-text);
}
</style>
