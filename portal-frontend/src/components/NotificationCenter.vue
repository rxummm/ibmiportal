<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Bell } from '@element-plus/icons-vue'
import {
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
} from '../api/notifications'
import RxSkeleton from './RxSkeleton.vue'
import { useNotificationStream } from '../composables/useNotificationStream'
import { formatDateTime } from '../utils/format'

const router = useRouter()
const { t, locale } = useI18n()

const PAGE_SIZE = 10

const panelVisible = ref(false)
const unreadCount = ref(0)

/** 归一化后的通知条目。 */
interface NotificationItem {
  id?: string | number
  title: string
  content: string
  link: string
  createdAt: string | number
  read: boolean
}

const items = ref<NotificationItem[]>([])
const page = ref(0)
const total = ref(0)
const loading = ref(false)
const loadingMore = ref(false)
const hasLoaded = ref(false)
const error = ref(false)
const markingAll = ref(false)

const hasMore = computed(() => items.value.length < total.value)
const hasUnread = computed(() => unreadCount.value > 0 || items.value.some((item) => !item.read))

/* ---------------- 桌面通知 ---------------- */
// 只在用户点击按钮时请求权限；不支持 / 已被拒绝时按钮不显示。
type DesktopPermission = 'default' | 'granted' | 'denied' | 'unsupported'
const notificationSupported = typeof window !== 'undefined' && 'Notification' in window
const desktopPermission = ref<DesktopPermission>(
  notificationSupported ? Notification.permission : 'unsupported',
)
const canEnableDesktop = computed(() => desktopPermission.value === 'default')
const desktopEnabled = computed(() => desktopPermission.value === 'granted')

async function enableDesktopNotifications(): Promise<void> {
  if (!notificationSupported) return
  try {
    desktopPermission.value = await Notification.requestPermission()
  } catch {
    // 旧浏览器的回调式实现或权限策略限制：保持原状态。
  }
}

/** 页面在后台且已授权时，用系统通知提醒新消息。 */
function showDesktopNotification(item: NotificationItem): void {
  if (!desktopEnabled.value || !document.hidden || typeof Notification === 'undefined') return
  try {
    const notification = new Notification(item.title || t('notification.title'), {
      body: item.content || '',
      tag: item.id !== undefined && item.id !== null ? String(item.id) : undefined,
    })
    notification.onclick = () => {
      window.focus()
      notification.close()
      if (isInternalLink(item.link)) router.push(item.link)
    }
  } catch {
    // 移动端等不支持构造 Notification 的环境：忽略。
  }
}

/** 后端动态行：列名与值都不固定，边界处按 unknown 收窄。 */
type DynamicRow = Record<string, unknown>

/* 后端列名可能是大写、下划线或驼峰，统一做大小写/下划线无关匹配。 */
function field(row: DynamicRow | null | undefined, ...names: string[]): unknown {
  if (!row || typeof row !== 'object') return undefined
  const keys = Object.keys(row)
  for (const name of names) {
    const value = row[name]
    if (value !== undefined && value !== null) return value
    const target = name.replace(/_/g, '').toUpperCase()
    const key = keys.find((item) => item.replace(/_/g, '').toUpperCase() === target)
    if (key !== undefined && row[key] !== undefined && row[key] !== null) return row[key]
  }
  return undefined
}

/* READ_FLAG 可能是 0/1、Y/N、true/false 或 READ/UNREAD。 */
function isReadFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (value === false || value === 0 || value === null || value === undefined) return false
  const text = String(value).trim().toUpperCase()
  return ['1', 'Y', 'YES', 'TRUE', 'READ', 'R'].includes(text)
}

function normalizeItem(raw: DynamicRow): NotificationItem {
  const id = field(raw, 'ID')
  const createdAt = field(raw, 'CREATED_AT', 'CREATEDAT')
  return {
    id: typeof id === 'string' || typeof id === 'number' ? id : undefined,
    title: String(field(raw, 'TITLE') ?? ''),
    content: String(field(raw, 'CONTENT') ?? ''),
    link: String(field(raw, 'LINK') ?? ''),
    createdAt: typeof createdAt === 'string' || typeof createdAt === 'number' ? createdAt : '',
    read: isReadFlag(field(raw, 'READ_FLAG', 'READ')),
  }
}

function formatTime(value: string | number): string {
  return formatDateTime(value, locale.value)
}

async function loadUnreadCount(): Promise<void> {
  try {
    unreadCount.value = await fetchUnreadCount()
  } catch {
    // 顶栏计数失败保持原值，不打扰用户。
  }
}

async function loadList(reset = false): Promise<void> {
  if (!reset && (loadingMore.value || !hasMore.value)) return

  if (reset) {
    loading.value = true
    hasLoaded.value = false
    items.value = []
    page.value = 0
    total.value = 0
  } else {
    loadingMore.value = true
  }
  error.value = false

  try {
    const nextPage = reset ? 0 : page.value + 1
    const data = await fetchNotifications({ page: nextPage, size: PAGE_SIZE })
    const rows: DynamicRow[] = Array.isArray(data.content)
      ? data.content
      : Array.isArray(data.CONTENT)
        ? (data.CONTENT as DynamicRow[])
        : Array.isArray(data.items)
          ? (data.items as DynamicRow[])
          : []
    const normalized = rows.map(normalizeItem)
    items.value = reset ? normalized : [...items.value, ...normalized]
    page.value = nextPage
    const totalValue = Number(field(data, 'totalElements', 'TOTAL_ELEMENTS', 'total'))
    total.value = Number.isFinite(totalValue) ? totalValue : items.value.length
  } catch {
    error.value = true
  } finally {
    loading.value = false
    loadingMore.value = false
    hasLoaded.value = true
  }
}

function handlePanelShow(): void {
  loadList(true)
}

function loadMore(): void {
  loadList(false)
}

function isInternalLink(link: string): boolean {
  return link.startsWith('/') && !link.startsWith('//')
}

async function handleItemClick(item: NotificationItem): Promise<void> {
  if (!item.read && item.id !== undefined && item.id !== null) {
    try {
      await markNotificationRead(item.id)
      item.read = true
      await loadUnreadCount()
    } catch {
      // 全局拦截器已提示，保留未读状态。
    }
  }
  if (isInternalLink(item.link)) {
    panelVisible.value = false
    router.push(item.link)
  }
}

async function handleMarkAll(): Promise<void> {
  if (markingAll.value || !hasUnread.value) return
  markingAll.value = true
  try {
    await markAllNotificationsRead()
    items.value = items.value.map((item) => ({ ...item, read: true }))
    await loadUnreadCount()
  } catch {
    // 全局拦截器已提示。
  } finally {
    markingAll.value = false
  }
}

/* ---------------- SSE 实时通知 ---------------- */
function handleStreamUnread(count: number): void {
  unreadCount.value = count
}

/** 新通知插到列表顶部，按 id 去重，避免重置已加载的分页。 */
function prependNotification(item: NotificationItem): void {
  if (item.id !== undefined && item.id !== null) {
    if (items.value.some((entry) => entry.id === item.id)) return
  }
  items.value = [item, ...items.value]
  total.value += 1
}

function handleStreamNotification(raw: Record<string, unknown>): void {
  const item = normalizeItem(raw)
  if (!item.read) unreadCount.value += 1
  if (panelVisible.value) prependNotification(item)
  showDesktopNotification(item)
}

useNotificationStream({
  onUnread: handleStreamUnread,
  onNotification: handleStreamNotification,
  onPoll: loadUnreadCount,
})

onMounted(loadUnreadCount)
</script>

<template>
  <el-popover
    v-model:visible="panelVisible"
    trigger="click"
    placement="bottom-end"
    :width="360"
    popper-class="notification-popper"
    @show="handlePanelShow"
  >
    <template #reference>
      <button
        type="button"
        class="header-action-btn notification-trigger"
        :aria-label="t('notification.bell')"
      >
        <el-badge
          :value="unreadCount"
          :max="99"
          :hidden="unreadCount <= 0"
          class="notification-badge"
        >
          <el-icon :size="16"><Bell /></el-icon>
        </el-badge>
      </button>
    </template>

    <div class="notification-panel">
      <div class="notification-header">
        <span class="notification-heading">{{ t('notification.title') }}</span>
        <el-button
          text
          size="small"
          :disabled="!hasUnread"
          :loading="markingAll"
          @click="handleMarkAll"
        >
          {{ t('notification.markAllRead') }}
        </el-button>
      </div>

      <div v-if="canEnableDesktop" class="notification-desktop">
        <el-button text size="small" @click="enableDesktopNotifications">
          <el-icon><Bell /></el-icon>
          {{ t('notification.enableDesktop') }}
        </el-button>
      </div>
      <div v-else-if="desktopEnabled" class="notification-desktop notification-desktop--on">
        <el-icon><Bell /></el-icon>
        <span>{{ t('notification.desktopEnabled') }}</span>
      </div>

      <el-scrollbar max-height="360px">
        <div class="notification-list" aria-live="polite">
          <!-- 首次加载用骨架屏；加载更多 / 刷新保留已有列表。 -->
          <RxSkeleton :loading="loading && !items.length" :rows="4">
            <template v-if="items.length">
              <button
                v-for="(item, index) in items"
                :key="`${item.id ?? 'row'}-${index}`"
                type="button"
                class="notification-item"
                :class="{ 'is-unread': !item.read }"
                @click="handleItemClick(item)"
              >
                <span
                  class="notification-dot"
                  role="img"
                  :aria-label="item.read ? t('notification.read') : t('notification.unread')"
                />
                <span class="notification-body">
                  <span class="notification-item-title">{{ item.title }}</span>
                  <span v-if="item.content" class="notification-item-content">
                    {{ item.content }}
                  </span>
                  <span v-if="item.createdAt" class="notification-item-time">
                    {{ formatTime(item.createdAt) }}
                  </span>
                </span>
              </button>
            </template>

            <div v-else-if="!loading && hasLoaded" class="notification-empty">
              <el-empty
                :image-size="64"
                :description="error ? t('notification.loadFailed') : t('notification.empty')"
              >
                <el-button v-if="error" size="small" @click="loadList(true)">
                  {{ t('common.reload') }}
                </el-button>
              </el-empty>
            </div>
          </RxSkeleton>
        </div>
      </el-scrollbar>

      <div v-if="items.length" class="notification-footer">
        <el-button v-if="hasMore" text size="small" :loading="loadingMore" @click="loadMore">
          {{ t('notification.loadMore') }}
        </el-button>
        <span v-else class="notification-total">
          {{ t('notification.total', { total }) }}
        </span>
      </div>
    </div>
  </el-popover>
</template>

<style scoped>
.notification-trigger {
  position: relative;
}

.notification-badge {
  display: inline-flex;
  line-height: 1;
}

.notification-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.notification-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--app-border);
}

.notification-heading {
  font-size: var(--app-font-md);
  font-weight: 600;
  color: var(--app-text);
}

.notification-list {
  min-height: 120px;
}

.notification-desktop {
  display: flex;
  justify-content: flex-end;
  padding: 4px 14px;
  border-bottom: 1px solid var(--app-border-light);
}

.notification-desktop--on {
  align-items: center;
  gap: 4px;
  color: var(--app-success);
  font-size: var(--app-font-xs);
}

.notification-item {
  display: flex;
  gap: 10px;
  width: 100%;
  padding: 10px 14px;
  border: 0;
  border-bottom: 1px solid var(--app-border-light);
  background: var(--app-card-bg);
  color: var(--app-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background var(--app-transition-fast);
}

.notification-item:hover {
  background: var(--app-hover-bg);
}

.notification-item.is-unread {
  background: var(--app-primary-soft);
}

.notification-item.is-unread:hover {
  background: color-mix(in srgb, var(--rx-primary) 18%, transparent);
}

.notification-dot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  margin-top: 6px;
  border-radius: var(--app-radius-pill);
  background: transparent;
}

.notification-item.is-unread .notification-dot {
  background: var(--app-primary);
}

.notification-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.notification-item-title {
  font-size: var(--app-font-sm);
  font-weight: 600;
  color: var(--app-text);
  overflow-wrap: anywhere;
}

.notification-item:not(.is-unread) .notification-item-title {
  font-weight: 400;
  color: var(--app-text-secondary);
}

.notification-item-content {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  font-size: var(--app-font-xs);
  line-height: 1.5;
  color: var(--app-text-secondary);
  overflow-wrap: anywhere;
}

.notification-item-time {
  font-size: var(--app-font-xs);
  color: var(--app-text-muted);
}

.notification-empty {
  padding: 8px 0;
}

.notification-footer {
  padding: 6px 14px;
  border-top: 1px solid var(--app-border);
  text-align: center;
}

.notification-total {
  font-size: var(--app-font-xs);
  color: var(--app-text-muted);
}
</style>

<style>
/* 弹出层内容自带边距，这里去掉 popover 默认内边距以支持通栏头部/底栏。 */
.el-popover.notification-popper {
  max-width: calc(100vw - 24px);
  padding: 0;
}
</style>
