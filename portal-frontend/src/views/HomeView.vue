<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Calendar, Tickets, User } from '@element-plus/icons-vue'
import { useSessionStore } from '../stores/session'
import { MENU_LEVEL, menuLevel, useMenuStore } from '../stores/menu'
import { fetchCustomers, fetchOrders } from '../api/data'
import type { Order } from '../api/data'
import { fetchCalendar } from '../api/calendar'
import { dictMap } from '../constants/dict'
import { endOfMonth, startOfMonth, toDateKey } from '../utils/calendar'
import { chartPalette, chartTextColor, cssVar } from '../utils/chart'
import { formatDateTime, splitScope } from '../utils/format'
import type { MenuNode } from '../types/api'
import MenuIcon from '../components/MenuIcon.vue'
import RxSkeleton from '../components/RxSkeleton.vue'
import CountUp from '../components/CountUp.vue'
import EChart from '../components/EChart.vue'

const { t, te, locale } = useI18n()
const router = useRouter()
const session = useSessionStore()
const menu = useMenuStore()

// level=0 不渲染；level=1 展示为置灰的“需授权”卡片。
const modules = computed(() =>
  menu.leafItems.filter((item) => menuLevel(item) >= MENU_LEVEL.LOCKED),
)
const scopeList = computed(() => splitScope(session.scope))

function menuTitle(item: MenuNode) {
  return item.titleKey && te(item.titleKey) ? t(item.titleKey) : item.menuKey
}

function isLocked(item: MenuNode) {
  return menuLevel(item) === MENU_LEVEL.LOCKED
}

function openModule(item: MenuNode) {
  if (isLocked(item)) {
    ElMessage.warning(t('menu.needAuthHint'))
    return
  }
  if (item.path) router.push(item.path)
}

/* ---------------- 工作台统计与订单状态图 ---------------- */

const STATUS_MAP = dictMap('ORDER_STATUS')

const dashboard = reactive<{
  orders: number | null
  customers: number | null
  syncedDays: number | null
}>({ orders: null, customers: null, syncedDays: null })
const dashboardLoading = ref(true)
const orderSample = ref<Order[]>([])

function statusLabel(status: string) {
  const entry = STATUS_MAP[status]
  return entry && te(entry.labelKey) ? t(entry.labelKey) : status
}

/** 把最近 100 条订单按状态聚合，供饼图展示。 */
const statusDistribution = computed(() => {
  const counts = new Map<string, number>()
  for (const record of orderSample.value) {
    const status = String(record?.status || '').toUpperCase()
    if (!status) continue
    counts.set(status, (counts.get(status) || 0) + 1)
  }
  return [...counts.entries()].map(([status, count]) => ({
    name: statusLabel(status),
    value: count,
  }))
})

const orderStatusOption = computed(() => {
  const palette = chartPalette()
  const textColor = chartTextColor()
  return {
    tooltip: { trigger: 'item' },
    legend: { bottom: 0, textStyle: { color: textColor } },
    series: [
      {
        type: 'pie',
        radius: ['42%', '68%'],
        center: ['50%', '44%'],
        avoidLabelOverlap: true,
        itemStyle: {
          borderRadius: 6,
          borderWidth: 2,
          borderColor: cssVar('--app-card-bg'),
        },
        label: { color: textColor },
        data: statusDistribution.value.map((item, index) => ({
          ...item,
          itemStyle: { color: palette[index % palette.length] },
        })),
      },
    ],
  }
})

async function loadDashboard() {
  const serverId = session.serverId
  if (!serverId) {
    dashboardLoading.value = false
    return
  }
  dashboardLoading.value = true
  const today = new Date()
  const from = toDateKey(startOfMonth(today))
  const to = toDateKey(endOfMonth(today))
  // 菜单不可用的模块不请求，避免首页弹出 403 错误提示。
  const [orders, customers, calendar] = await Promise.allSettled([
    menu.hasPath('/orders') ? fetchOrders(serverId, 0, 1) : null,
    menu.hasPath('/customers') ? fetchCustomers(serverId, 0, 1) : null,
    menu.hasPath('/calendar') ? fetchCalendar(serverId, from, to) : null,
  ])
  dashboard.orders = orders.status === 'fulfilled' ? orders.value?.total ?? null : null
  dashboard.customers =
    customers.status === 'fulfilled' ? customers.value?.total ?? null : null
  dashboard.syncedDays =
    calendar.status === 'fulfilled' && Array.isArray(calendar.value)
      ? calendar.value.filter((record) => record?.syncedAt).length
      : null

  if (!menu.hasPath('/orders')) {
    orderSample.value = []
    dashboardLoading.value = false
    return
  }
  try {
    const sample = await fetchOrders(serverId, 0, 100)
    orderSample.value = sample.records
  } catch {
    orderSample.value = []
  }
  dashboardLoading.value = false
}

onMounted(loadDashboard)
</script>

<template>
  <div class="page-container">
    <el-card shadow="never" class="mb-3">
      <el-descriptions :column="2" border>
        <el-descriptions-item :label="t('portal.currentServer')">
          <el-tag type="primary" effect="plain">{{ session.serverId || '-' }}</el-tag>
        </el-descriptions-item>
        <el-descriptions-item :label="t('portal.currentUser')">
          {{ session.username || '-' }}
        </el-descriptions-item>
        <el-descriptions-item :label="t('portal.scope')">
          <template v-if="scopeList.length">
            <el-tag
              v-for="item in scopeList"
              :key="item"
              size="small"
              type="info"
              effect="plain"
              class="scope-tag"
            >
              {{ item }}
            </el-tag>
          </template>
          <span v-else>-</span>
        </el-descriptions-item>
        <el-descriptions-item :label="t('portal.expiresAt')">
          {{ formatDateTime(session.expiresAt, locale) }}
        </el-descriptions-item>
      </el-descriptions>
    </el-card>

    <h3 class="section-title">{{ t('dashboard.title') }}</h3>

    <RxSkeleton :loading="dashboardLoading" :rows="2">
      <el-row :gutter="12" class="mb-3">
        <el-col :xs="24" :sm="8">
          <el-card shadow="never" class="stat-card">
            <div class="stat-card__inner">
              <el-icon :size="26" class="stat-card__icon"><Tickets /></el-icon>
              <div class="stat-card__text">
                <div class="stat-card__label">{{ t('dashboard.orders') }}</div>
                <div class="stat-card__value">
                  <CountUp v-if="dashboard.orders !== null" :value="dashboard.orders" />
                  <span v-else>-</span>
                </div>
              </div>
            </div>
          </el-card>
        </el-col>
        <el-col :xs="24" :sm="8">
          <el-card shadow="never" class="stat-card">
            <div class="stat-card__inner">
              <el-icon :size="26" class="stat-card__icon"><User /></el-icon>
              <div class="stat-card__text">
                <div class="stat-card__label">{{ t('dashboard.customers') }}</div>
                <div class="stat-card__value">
                  <CountUp v-if="dashboard.customers !== null" :value="dashboard.customers" />
                  <span v-else>-</span>
                </div>
              </div>
            </div>
          </el-card>
        </el-col>
        <el-col :xs="24" :sm="8">
          <el-card shadow="never" class="stat-card">
            <div class="stat-card__inner">
              <el-icon :size="26" class="stat-card__icon"><Calendar /></el-icon>
              <div class="stat-card__text">
                <div class="stat-card__label">{{ t('dashboard.syncedDays') }}</div>
                <div class="stat-card__value">
                  <CountUp v-if="dashboard.syncedDays !== null" :value="dashboard.syncedDays" />
                  <span v-else>-</span>
                </div>
              </div>
            </div>
          </el-card>
        </el-col>
      </el-row>

      <el-card shadow="never" class="mb-3">
        <template #header>
          <div class="card-header">
            <span>{{ t('dashboard.orderStatus') }}</span>
            <span class="text-muted">{{ t('dashboard.sampleHint', { size: orderSample.length }) }}</span>
          </div>
        </template>
        <EChart
          v-if="statusDistribution.length"
          :option="orderStatusOption"
          :aria-label="t('dashboard.orderStatus')"
        />
        <el-empty v-else :description="t('dashboard.orderStatusEmpty')" :image-size="64" />
      </el-card>
    </RxSkeleton>

    <h3 class="section-title">{{ t('portal.availableModules') }}</h3>

    <RxSkeleton :loading="menu.loading" :rows="5">
      <el-row v-if="modules.length" :gutter="12">
        <el-col
          v-for="item in modules"
          :key="item.menuKey"
          :xs="24"
          :sm="12"
          :md="8"
          :lg="6"
        >
          <el-card
            shadow="hover"
            class="module-card"
            :class="{ 'module-card--locked': isLocked(item) }"
            role="button"
            tabindex="0"
            :aria-label="menuTitle(item)"
            @click="openModule(item)"
            @keydown.enter="openModule(item)"
            @keydown.space.prevent="openModule(item)"
          >
            <div class="module-inner">
              <el-icon :size="22" class="module-icon"><MenuIcon :name="item.icon || ''" /></el-icon>
              <div class="module-text">
                <div class="module-title">
                  <span class="module-title-text">{{ menuTitle(item) }}</span>
                  <el-tag
                    v-if="isLocked(item)"
                    class="module-locked-tag"
                    size="small"
                    type="info"
                    effect="plain"
                  >
                    {{ t('menu.needAuth') }}
                  </el-tag>
                </div>
                <div class="module-path">{{ item.path }}</div>
              </div>
            </div>
          </el-card>
        </el-col>
      </el-row>
      <el-empty v-else :description="t('portal.noModules')" :image-size="64" />
    </RxSkeleton>
  </div>
</template>

<style scoped>
.section-title {
  margin: 0 0 12px;
  font-size: var(--app-font-md);
  font-weight: 600;
  color: var(--app-text);
}

.scope-tag {
  margin-right: 4px;
}

.stat-card__inner {
  display: flex;
  align-items: center;
  gap: 12px;
}

.stat-card__icon {
  flex-shrink: 0;
  color: var(--app-primary);
}

.stat-card__text {
  min-width: 0;
}

.stat-card__label {
  font-size: var(--app-font-sm);
  color: var(--app-text-secondary);
}

.stat-card__value {
  margin-top: 2px;
  font-size: var(--app-font-xl);
  font-weight: 600;
  line-height: 1.1;
  color: var(--app-text);
  font-variant-numeric: tabular-nums;
}

.module-card {
  margin-bottom: 12px;
  cursor: pointer;
  transition: border-color var(--app-transition-fast), transform var(--app-transition-fast);
}

.module-card:hover {
  border-color: var(--app-primary);
  transform: translateY(-1px);
}

.module-card:focus-visible {
  outline: 2px solid var(--app-primary);
  outline-offset: 2px;
}

.module-card--locked {
  cursor: not-allowed;
}

.module-card--locked:hover {
  border-color: var(--app-border);
  transform: none;
}

.module-card--locked .module-icon,
.module-card--locked .module-title {
  color: var(--app-text-muted);
}

.module-inner {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.module-icon {
  flex-shrink: 0;
  color: var(--app-primary);
}

.module-text {
  min-width: 0;
}

.module-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--app-font-md);
  font-weight: 600;
  color: var(--app-text);
}

.module-title-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.module-locked-tag {
  flex-shrink: 0;
}

.module-path {
  margin-top: 2px;
  font-size: var(--app-font-xs);
  color: var(--app-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
