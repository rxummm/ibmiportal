<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSessionStore } from '../stores/session'
import { useMenuStore } from '../stores/menu'
import {
  fetchCustomers,
  fetchLibraries,
  fetchOrders,
  fetchSystemInfo,
  fetchTables,
} from '../api/data'
import type { SystemInfo } from '../api/data'
import { fetchCalendar } from '../api/calendar'
import type { CalendarEntry } from '../api/calendar'
import { DAY_TYPE, endOfMonth, startOfMonth, toDateKey } from '../utils/calendar'
import { formatDateTime } from '../utils/format'
import { chartAxisColor, chartPalette, chartTextColor } from '../utils/chart'
import EChart from '../components/EChart.vue'
import RxSkeleton from '../components/RxSkeleton.vue'
import CountUp from '../components/CountUp.vue'

defineOptions({ name: 'monitor' })

const { t, te, locale } = useI18n()
const session = useSessionStore()
const menu = useMenuStore()

/* ---------------- 系统信息 ---------------- */

const SYSTEM_LABELS: Record<string, string> = {
  serverId: 'monitor.system.serverId',
  databaseProduct: 'monitor.system.databaseProduct',
  databaseVersion: 'monitor.system.databaseVersion',
  driver: 'monitor.system.driver',
  driverVersion: 'monitor.system.driverVersion',
}

const systemInfo = ref<SystemInfo>({})
const systemError = ref(false)
const systemLoading = ref(false)

const systemEntries = computed(() => Object.entries(systemInfo.value || {}))

function systemLabel(key: string) {
  const labelKey = SYSTEM_LABELS[key]
  return labelKey && te(labelKey) ? t(labelKey) : key
}

/* ---------------- 库 / 表 ---------------- */

const libraries = ref<string[]>([])
const librariesError = ref(false)
const selectedLibrary = ref('')
const tables = ref<string[]>([])
const tablesError = ref(false)
const tablesLoading = ref(false)

/* ---------------- 业务总量 ---------------- */

const totals = reactive<{ orders: number | null; customers: number | null }>({
  orders: null,
  customers: null,
})
const totalsError = ref(false)

/* ---------------- 日历同步 ---------------- */

const calendarRecords = ref<CalendarEntry[]>([])
const calendarError = ref(false)

const calendarStats = computed(() => {
  const stats = { workdays: 0, weekends: 0, holidays: 0 }
  for (const record of calendarRecords.value) {
    if (record?.dayType === DAY_TYPE.WEEKEND) stats.weekends += 1
    else if (record?.dayType === DAY_TYPE.HOLIDAY) stats.holidays += 1
    else stats.workdays += 1
  }
  return stats
})

const syncedDays = computed(
  () => calendarRecords.value.filter((record) => record?.syncedAt).length,
)

const lastSyncedAt = computed(() => {
  let latest = ''
  let latestTime = 0
  for (const record of calendarRecords.value) {
    const time = Date.parse(record?.syncedAt ?? '')
    if (Number.isFinite(time) && time > latestTime) {
      latestTime = time
      latest = record.syncedAt ?? ''
    }
  }
  return latest
})

const calendarOption = computed(() => {
  const palette = chartPalette()
  const textColor = chartTextColor()
  const axisColor = chartAxisColor()
  return {
    tooltip: { trigger: 'axis' },
    grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
    xAxis: {
      type: 'category',
      data: [
        t('monitor.calendar.workdays'),
        t('monitor.calendar.weekends'),
        t('monitor.calendar.holidays'),
      ],
      axisLabel: { color: textColor },
      axisLine: { lineStyle: { color: axisColor } },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: textColor },
      splitLine: { lineStyle: { color: axisColor } },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 32,
        data: [
          { value: calendarStats.value.workdays, itemStyle: { color: palette[0] } },
          { value: calendarStats.value.weekends, itemStyle: { color: palette[1] } },
          { value: calendarStats.value.holidays, itemStyle: { color: palette[2] } },
        ],
      },
    ],
  }
})

/* ---------------- 数据加载 ---------------- */

async function loadSystem() {
  const serverId = session.serverId
  if (!serverId) return
  systemLoading.value = true
  systemError.value = false
  try {
    systemInfo.value = await fetchSystemInfo(serverId)
  } catch {
    systemInfo.value = {}
    systemError.value = true
  } finally {
    systemLoading.value = false
  }
}

async function loadLibraries() {
  const serverId = session.serverId
  if (!serverId) return
  librariesError.value = false
  try {
    libraries.value = await fetchLibraries(serverId, { skipErrorMessage: true })
    if (!selectedLibrary.value && libraries.value.length) {
      selectedLibrary.value = libraries.value[0]
    }
  } catch {
    libraries.value = []
    librariesError.value = true
  }
}

async function loadTables() {
  const serverId = session.serverId
  if (!serverId || !selectedLibrary.value) {
    tables.value = []
    return
  }
  tablesLoading.value = true
  tablesError.value = false
  try {
    tables.value = await fetchTables(serverId, selectedLibrary.value, {
      skipErrorMessage: true,
    })
  } catch {
    tables.value = []
    tablesError.value = true
  } finally {
    tablesLoading.value = false
  }
}

watch(selectedLibrary, loadTables)

async function loadTotals() {
  const serverId = session.serverId
  if (!serverId) return
  totalsError.value = false
  const [orders, customers] = await Promise.allSettled([
    menu.hasPath('/orders') ? fetchOrders(serverId, 0, 1) : null,
    menu.hasPath('/customers') ? fetchCustomers(serverId, 0, 1) : null,
  ])
  totals.orders = orders.status === 'fulfilled' ? orders.value?.total ?? null : null
  totals.customers =
    customers.status === 'fulfilled' ? customers.value?.total ?? null : null
  totalsError.value = orders.status === 'rejected' || customers.status === 'rejected'
}

async function loadCalendar() {
  const serverId = session.serverId
  if (!serverId) return
  calendarError.value = false
  if (!menu.hasPath('/calendar')) {
    calendarRecords.value = []
    return
  }
  const today = new Date()
  try {
    calendarRecords.value = await fetchCalendar(
      serverId,
      toDateKey(startOfMonth(today)),
      toDateKey(endOfMonth(today)),
    )
  } catch {
    calendarRecords.value = []
    calendarError.value = true
  }
}

function refreshAll() {
  loadSystem()
  loadLibraries()
  loadTotals()
  loadCalendar()
}

onMounted(refreshAll)
</script>

<template>
  <div class="page-container">
    <el-row :gutter="12">
      <el-col :xs="24" :lg="12">
        <el-card shadow="never" class="mb-3">
          <template #header>
            <span>{{ t('monitor.system.title') }}</span>
          </template>
          <!-- 卡片首次加载用骨架屏；已有数据时不再遮挡内容。 -->
          <RxSkeleton :loading="systemLoading && !systemEntries.length" :rows="5">
            <el-alert
              v-if="systemError"
              type="warning"
              :closable="false"
              show-icon
              :title="t('monitor.system.unavailable')"
            >
              <template #default>{{ t('monitor.system.unavailableHint') }}</template>
            </el-alert>
            <el-descriptions v-else-if="systemEntries.length" :column="1" border>
              <el-descriptions-item
                v-for="[key, value] in systemEntries"
                :key="key"
                :label="systemLabel(key)"
              >
                {{ value }}
              </el-descriptions-item>
            </el-descriptions>
            <el-empty v-else :description="t('common.empty')" :image-size="48" />
          </RxSkeleton>
        </el-card>
      </el-col>

      <el-col :xs="24" :lg="12">
        <el-card shadow="never" class="mb-3">
          <template #header>
            <span>{{ t('monitor.resources.title') }}</span>
          </template>
          <el-alert
            v-if="librariesError"
            type="error"
            :closable="false"
            show-icon
            :title="t('monitor.resources.loadFailed')"
          />
          <template v-else>
            <div class="monitor-metric">
              <span class="monitor-metric__label">{{ t('monitor.resources.libraries') }}</span>
              <span class="monitor-metric__value"><CountUp :value="libraries.length" /></span>
            </div>
            <div class="monitor-select">
              <span class="monitor-metric__label">{{ t('monitor.resources.library') }}</span>
              <el-select
                v-model="selectedLibrary"
                filterable
                :placeholder="t('monitor.resources.library')"
              >
                <el-option v-for="name in libraries" :key="name" :label="name" :value="name" />
              </el-select>
            </div>
            <div class="monitor-metric">
              <span class="monitor-metric__label">{{ t('monitor.resources.tables') }}</span>
              <span v-loading="tablesLoading" class="monitor-metric__value">
                <CountUp :value="tables.length" />
              </span>
            </div>
            <el-alert
              v-if="tablesError"
              type="error"
              :closable="false"
              show-icon
              :title="t('monitor.resources.tablesFailed')"
            />
          </template>
        </el-card>
      </el-col>
    </el-row>

    <el-row :gutter="12">
      <el-col :xs="24" :lg="12">
        <el-card shadow="never" class="mb-3">
          <template #header>
            <span>{{ t('monitor.totals.title') }}</span>
          </template>
          <el-alert
            v-if="totalsError"
            type="warning"
            :closable="false"
            show-icon
            :title="t('monitor.totals.loadFailed')"
          />
          <el-descriptions :column="2" border>
            <el-descriptions-item :label="t('monitor.totals.orders')">
              <CountUp v-if="totals.orders !== null" :value="totals.orders" />
              <span v-else>-</span>
            </el-descriptions-item>
            <el-descriptions-item :label="t('monitor.totals.customers')">
              <CountUp v-if="totals.customers !== null" :value="totals.customers" />
              <span v-else>-</span>
            </el-descriptions-item>
          </el-descriptions>
        </el-card>
      </el-col>

      <el-col :xs="24" :lg="12">
        <el-card shadow="never" class="mb-3">
          <template #header>
            <span>{{ t('monitor.calendar.title') }}</span>
          </template>
          <el-alert
            v-if="calendarError"
            type="warning"
            :closable="false"
            show-icon
            :title="t('monitor.calendar.loadFailed')"
          />
          <template v-else>
            <div class="monitor-metrics">
              <div class="monitor-metric">
                <span class="monitor-metric__label">{{ t('monitor.calendar.syncedDays') }}</span>
                <span class="monitor-metric__value"><CountUp :value="syncedDays" /></span>
              </div>
              <div class="monitor-metric">
                <span class="monitor-metric__label">{{ t('monitor.calendar.lastSyncedAt') }}</span>
                <span class="monitor-metric__value monitor-metric__value--text">
                  {{ lastSyncedAt ? formatDateTime(lastSyncedAt, locale) : t('monitor.calendar.never') }}
                </span>
              </div>
            </div>
            <EChart
              :option="calendarOption"
              height="200px"
              :aria-label="t('monitor.calendar.title')"
            />
          </template>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<style scoped>
.monitor-metric {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 4px 0;
}

.monitor-metric__label {
  font-size: var(--app-font-sm);
  color: var(--app-text-secondary);
}

.monitor-metric__value {
  font-size: var(--app-font-xl);
  font-weight: 600;
  color: var(--app-text);
  font-variant-numeric: tabular-nums;
}

.monitor-metric__value--text {
  font-size: var(--app-font-sm);
  font-weight: 500;
}

.monitor-select {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 8px 0;
}

.monitor-select .el-select {
  flex: 1;
  min-width: 0;
}

.monitor-metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 24px;
  margin-bottom: 8px;
}
</style>
