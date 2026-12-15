<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  ArrowDown,
  Brush,
  Check,
  CircleCheckFilled,
  Clock,
  Close,
  Expand,
  Fold,
  FullScreen,
  HomeFilled,
  Key,
  Lock,
  Monitor,
  Moon,
  Search,
  Sunny,
  SwitchButton,
  User,
} from '@element-plus/icons-vue'
import { fetchServers } from '../api/portal'
import type { ServerOption } from '../api/portal'
import { useSessionStore } from '../stores/session'
import { MENU_LEVEL, useMenuStore } from '../stores/menu'
import { useTagsStore } from '../stores/tags'
import { useTheme } from '../composables/useTheme'
import { setLocale } from '../i18n'
import { STORAGE_KEYS } from '../constants/storageKeys'
import { readString, writeString } from '../utils/storage'
import { formatRemaining, remainingMs } from '../utils/session'
import CommandPalette from '../components/CommandPalette.vue'
import MenuIcon from '../components/MenuIcon.vue'
import MenuItem from '../components/MenuItem.vue'
import NotificationCenter from '../components/NotificationCenter.vue'
import TagsView from '../components/TagsView.vue'
import UserProfileDialog from '../components/UserProfileDialog.vue'

const session = useSessionStore()
const menu = useMenuStore()
const tagsStore = useTagsStore()
const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
const { isDark, themeColor, themeColors, toggleTheme, setThemeColor } = useTheme()

/* ---------------- 侧边栏折叠（持久化） ---------------- */
const collapsed = ref(readString(STORAGE_KEYS.collapsed) === '1')
watch(collapsed, (value) => writeString(STORAGE_KEYS.collapsed, value ? '1' : '0'))

function toggleCollapsed() {
  collapsed.value = !collapsed.value
}

/* ---------------- 面包屑 / 菜单 ---------------- */
const currentTitle = computed(() => (route.meta.titleKey ? t(route.meta.titleKey) : ''))
// 当前面包屑图标：优先路由 meta.icon，其次后端菜单项上的 icon。
const currentIcon = computed(
  () => route.meta.icon || menu.findByPath(route.path)?.icon || '',
)

function handleMenuSelect(index: string) {
  if (!index) return
  // level=1：可见但无权限，只提示，不跳转。
  if (menu.levelOf(index) === MENU_LEVEL.LOCKED) {
    ElMessage.warning(t('menu.needAuthHint'))
    return
  }
  if (index !== route.path) router.push(index)
}

function goHome() {
  router.push({ name: 'home' })
}

function goPassword() {
  router.push({ name: 'password' })
}

/* ---------------- 个人资料弹窗 ---------------- */
const profileVisible = ref(false)

/**
 * 后端菜单之外的工具页入口：监控 / 帮助 / 关于。
 * 若后端菜单已经返回同路径，则不再重复渲染。
 */
const utilityMenus = computed(() =>
  [
    { path: '/monitor', titleKey: 'menu.monitor', icon: 'Monitor' },
    { path: '/help', titleKey: 'menu.help', icon: 'QuestionFilled' },
    { path: '/about', titleKey: 'menu.about', icon: 'InfoFilled' },
  ].filter((item) => !menu.findByPath(item.path)),
)

function handleUserCommand(command: string) {
  if (command === 'profile') profileVisible.value = true
  else if (command === 'password') goPassword()
  else if (command === 'access') router.push('/access')
  else if (command === 'logout') handleLogout()
}

/* ---------------- 顶栏操作 ---------------- */
const isFullscreen = ref(false)

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.()
  } else {
    document.exitFullscreen?.()
  }
}

function syncFullscreen() {
  isFullscreen.value = Boolean(document.fullscreenElement)
}

function handleThemeColor(name: string) {
  setThemeColor(name)
  ElMessage.success(t('theme.changed'))
}

function toggleLocale() {
  setLocale(locale.value === 'en-US' ? 'zh-CN' : 'en-US')
}

/* ---------------- 命令面板 ---------------- */
const paletteRef = ref<{ open: () => void; close: () => void; toggle: () => void } | null>(null)
// 快捷键提示按平台显示：Mac 用 ⌘K，其余用 Ctrl K。
const shortcutLabel = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? '⌘ K' : 'Ctrl K'

function openPalette() {
  paletteRef.value?.open()
}

function handlePaletteNavigate(path: string) {
  handleMenuSelect(path)
}

function handlePaletteServer(serverId: string) {
  handleServerChange(serverId)
}

/* ---------------- 用户 ---------------- */
const userInitial = computed(() => session.username?.charAt(0).toUpperCase() || '?')

async function handleLogout() {
  try {
    await ElMessageBox.confirm(t('header.logoutConfirm'), t('header.logoutTitle'), {
      confirmButtonText: t('header.logout'),
      cancelButtonText: t('common.cancel'),
      type: 'warning',
    })
  } catch {
    return
  }
  await session.logout()
  tagsStore.clear()
  router.replace({ name: 'login' })
}

const servers = ref<ServerOption[]>([])

async function handleServerChange(serverId: string) {
  if (!serverId || serverId === session.serverId) return
  try {
    await ElMessageBox.confirm(
      t('header.switchServerMessage', { server: serverId }),
      t('header.switchServerTitle'),
      {
        type: 'warning',
        confirmButtonText: t('header.switchServerConfirm'),
        cancelButtonText: t('common.cancel')
      }
    )
  } catch {
    return
  }
  await session.logout()
  tagsStore.clear()
  router.replace({ name: 'login', query: { server: serverId } })
}

/* ---------------- 会话倒计时 / 自动登出 ---------------- */
const now = ref(Date.now())
const remaining = computed(() => remainingMs(session.expiresAt, now.value))
const hasCountdown = computed(() => remaining.value !== null)
const countdownText = computed(() =>
  remaining.value === null ? '' : formatRemaining(remaining.value),
)
const expiringSoon = computed(() => remaining.value !== null && remaining.value <= 5 * 60 * 1000)
let countdownTimer: ReturnType<typeof setInterval> | null = null
let expiredHandled = false

/** 到期：清本地会话与标签，提示并回到登录页。 */
async function expireSession() {
  if (expiredHandled) return
  expiredHandled = true
  if (countdownTimer) {
    clearInterval(countdownTimer)
    countdownTimer = null
  }
  session.clear()
  tagsStore.clear()
  ElMessage.warning(t('header.sessionExpired'))
  if (route.name !== 'login') {
    await router.replace({ name: 'login', query: { redirect: route.fullPath } })
  }
}

function tickCountdown() {
  now.value = Date.now()
  if (remaining.value === 0) expireSession()
}

// 重新登录后 expiresAt 变化：重置已处理标记，继续倒计时。
watch(
  () => session.expiresAt,
  () => {
    expiredHandled = false
    now.value = Date.now()
  },
)

/* ---------------- 登录成功欢迎提示 ---------------- */
const welcomeVisible = ref(false)
const welcomeName = ref('')
let welcomeTimer: ReturnType<typeof setTimeout> | null = null

function closeWelcome() {
  welcomeVisible.value = false
  if (welcomeTimer) {
    clearTimeout(welcomeTimer)
    welcomeTimer = null
  }
  session.dismissWelcome()
}

// 登录成功后 session.welcome 是一个新对象；展示 3 秒后自动关闭。
watch(
  () => session.welcome,
  (welcome) => {
    if (!welcome) return
    welcomeName.value = welcome.username || session.username
    welcomeVisible.value = true
    if (welcomeTimer) clearTimeout(welcomeTimer)
    welcomeTimer = setTimeout(() => {
      welcomeVisible.value = false
      welcomeTimer = null
      session.dismissWelcome()
    }, 3000)
  },
  { immediate: true },
)

onMounted(() => {
  document.addEventListener('fullscreenchange', syncFullscreen)
  countdownTimer = setInterval(tickCountdown, 1000)
  tickCountdown()
  fetchServers()
    .then((list) => {
      servers.value = Array.isArray(list) ? list : []
    })
    .catch(() => {
      servers.value = []
    })
})
onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', syncFullscreen)
  if (welcomeTimer) clearTimeout(welcomeTimer)
  if (countdownTimer) clearInterval(countdownTimer)
})
</script>

<template>
  <el-container class="app-layout">
    <Transition name="welcome-slide">
      <div v-if="welcomeVisible" class="welcome-toast" role="status" aria-live="polite">
        <el-icon class="welcome-toast__icon" :size="22"><CircleCheckFilled /></el-icon>
        <div class="welcome-toast__body">
          <div class="welcome-toast__title">{{ t('login.welcomeTitle') }}</div>
          <div class="welcome-toast__message">
            {{ t('login.welcomeMessage', { username: welcomeName }) }}
          </div>
        </div>
        <button
          type="button"
          class="welcome-toast__close"
          :aria-label="t('login.welcomeClose')"
          @click="closeWelcome"
        >
          <el-icon :size="14"><Close /></el-icon>
        </button>
      </div>
    </Transition>

    <el-aside :width="collapsed ? '64px' : '220px'" class="app-aside">
      <div
        class="brand"
        role="button"
        tabindex="0"
        :aria-label="t('header.home')"
        @click="goHome"
        @keydown.enter="goHome"
        @keydown.space.prevent="goHome"
      >
        <el-icon v-if="collapsed" :size="20"><Monitor /></el-icon>
        <span v-else>{{ t('common.brand') }}</span>
      </div>

      <el-scrollbar class="menu-scroll">
        <el-menu
          class="app-menu"
          :default-active="route.path"
          :collapse="collapsed"
          :collapse-transition="false"
          unique-opened
          @select="handleMenuSelect"
        >
          <MenuItem v-for="item in menu.items" :key="item.menuKey" :item="item" />
          <el-menu-item v-for="item in utilityMenus" :key="item.path" :index="item.path">
            <el-icon><MenuIcon :name="item.icon" /></el-icon>
            <template #title>
              <span class="menu-title">{{ t(item.titleKey) }}</span>
            </template>
          </el-menu-item>
        </el-menu>
      </el-scrollbar>
    </el-aside>

    <el-container class="app-body">
      <el-header class="app-header">
        <div class="header-left">
          <el-tooltip
            :content="collapsed ? t('header.expand') : t('header.collapse')"
            placement="bottom"
          >
            <button
              type="button"
              class="header-action-btn"
              :aria-label="collapsed ? t('header.expand') : t('header.collapse')"
              @click="toggleCollapsed"
            >
              <el-icon :size="18"><component :is="collapsed ? Expand : Fold" /></el-icon>
            </button>
          </el-tooltip>

          <el-breadcrumb separator="/" class="breadcrumb">
            <el-breadcrumb-item :to="{ name: 'home' }">
              <el-icon class="breadcrumb-icon"><HomeFilled /></el-icon>
              <span>{{ t('header.home') }}</span>
            </el-breadcrumb-item>
            <el-breadcrumb-item v-if="currentTitle && route.path !== '/'">
              <el-icon v-if="currentIcon" class="breadcrumb-icon">
                <MenuIcon :name="currentIcon" />
              </el-icon>
              <span>{{ currentTitle }}</span>
            </el-breadcrumb-item>
          </el-breadcrumb>
        </div>

        <div class="header-right">
          <el-tooltip :content="t('commandPalette.open')" placement="bottom">
            <button
              type="button"
              class="header-action-btn command-trigger"
              :aria-label="t('commandPalette.open')"
              @click="openPalette"
            >
              <el-icon :size="16"><Search /></el-icon>
              <kbd class="command-trigger__key">{{ shortcutLabel }}</kbd>
            </button>
          </el-tooltip>

          <el-select
            :model-value="session.serverId"
            size="small"
            class="header-server-select"
            :aria-label="t('header.currentServer')"
            @change="handleServerChange"
          >
            <el-option
              v-for="server in servers"
              :key="server.serverId"
              :label="server.serverId"
              :value="server.serverId"
            />
          </el-select>

          <el-tooltip
            v-if="hasCountdown"
            :content="t('header.sessionRemaining', { time: countdownText })"
            placement="bottom"
          >
            <span
              class="session-countdown"
              :class="{ 'is-warning': expiringSoon }"
              role="timer"
              :aria-label="t('header.sessionRemaining', { time: countdownText })"
            >
              <el-icon :size="14"><Clock /></el-icon>
              <span>{{ countdownText }}</span>
            </span>
          </el-tooltip>

          <el-tooltip :content="t('header.themeColor')" placement="bottom">
            <el-dropdown trigger="click" @command="handleThemeColor">
              <button type="button" class="header-action-btn" :aria-label="t('header.themeColor')">
                <el-icon :size="16"><Brush /></el-icon>
              </button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item
                    v-for="option in themeColors"
                    :key="option.name"
                    :command="option.name"
                  >
                    <span
                      class="theme-color-dot"
                      :class="`theme-color-dot--${option.name}`"
                    />
                    <span :class="{ 'theme-active': themeColor === option.name }">
                      {{ t(option.labelKey) }}
                    </span>
                    <el-icon v-if="themeColor === option.name" class="theme-checked">
                      <Check />
                    </el-icon>
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </el-tooltip>

          <el-tooltip :content="isDark ? t('header.light') : t('header.dark')" placement="bottom">
            <button
              type="button"
              class="header-action-btn"
              :aria-label="isDark ? t('header.light') : t('header.dark')"
              @click="toggleTheme"
            >
              <el-icon :size="16"><component :is="isDark ? Sunny : Moon" /></el-icon>
            </button>
          </el-tooltip>

          <el-tooltip :content="t('header.language')" placement="bottom">
            <button
              type="button"
              class="header-action-btn header-locale"
              :aria-label="t('header.language')"
              @click="toggleLocale"
            >
              <span>{{ locale === 'en-US' ? 'EN' : t('header.languageZh') }}</span>
            </button>
          </el-tooltip>

          <el-tooltip
            :content="isFullscreen ? t('header.exitFullscreen') : t('header.fullscreen')"
            placement="bottom"
          >
            <button
              type="button"
              class="header-action-btn"
              :aria-label="isFullscreen ? t('header.exitFullscreen') : t('header.fullscreen')"
              @click="toggleFullscreen"
            >
              <el-icon :size="16"><FullScreen /></el-icon>
            </button>
          </el-tooltip>

          <NotificationCenter />

          <el-dropdown trigger="click" @command="handleUserCommand">
            <span class="user-dropdown">
              <el-avatar :size="26" class="user-avatar">{{ userInitial }}</el-avatar>
              <span class="header-user-name">{{ session.username || '-' }}</span>
              <el-icon :size="12"><ArrowDown /></el-icon>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item disabled>
                  <div class="user-meta">
                    <div class="user-meta-name">{{ session.username || '-' }}</div>
                    <div class="user-meta-sub">
                      {{ t('header.loginServer') }}: {{ session.serverId || '-' }}
                    </div>
                  </div>
                </el-dropdown-item>
                <el-dropdown-item divided command="profile">
                  <el-icon><User /></el-icon>{{ t('header.profile') }}
                </el-dropdown-item>
                <el-dropdown-item command="password">
                  <el-icon><Key /></el-icon>{{ t('header.password') }}
                </el-dropdown-item>
                <el-dropdown-item command="access">
                  <el-icon><Lock /></el-icon>{{ t('header.requestAccess') }}
                </el-dropdown-item>
                <el-dropdown-item divided command="logout">
                  <el-icon><SwitchButton /></el-icon>{{ t('header.logout') }}
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </el-header>

      <TagsView />

      <el-main class="app-main" role="main">
        <router-view v-slot="{ Component, route: currentRoute }">
          <keep-alive :include="tagsStore.cachedViews" :max="20">
            <component
              :is="Component"
              :key="`${currentRoute.path}-${tagsStore.refreshKeys[currentRoute.path] || 0}`"
            />
          </keep-alive>
        </router-view>
      </el-main>
    </el-container>
  </el-container>

  <UserProfileDialog v-model="profileVisible" />

  <CommandPalette
    ref="paletteRef"
    :servers="servers"
    @navigate="handlePaletteNavigate"
    @select-server="handlePaletteServer"
  />
</template>

<style scoped>
.brand:focus-visible {
  outline: 2px solid var(--app-primary);
  outline-offset: -2px;
}

.header-locale {
  width: auto;
  gap: 2px;
  padding: 0 8px;
  font-size: var(--app-font-sm);
}

.command-trigger {
  width: auto;
  gap: 6px;
  padding: 0 8px;
}

.command-trigger__key {
  padding: 0 4px;
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-sm);
  color: var(--app-text-muted);
  font-family: inherit;
  font-size: var(--app-font-xs);
  line-height: 16px;
}

@media (max-width: 767px) {
  .command-trigger__key {
    display: none;
  }
}

.menu-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.theme-color-dot {
  display: inline-block;
  width: 14px;
  height: 14px;
  border-radius: var(--app-radius-pill);
  margin-right: 8px;
  vertical-align: middle;
  border: 1px solid var(--app-border);
}

.theme-color-dot--default {
  background: var(--app-theme-default);
}

.theme-color-dot--green {
  background: var(--app-theme-green);
}

.theme-color-dot--purple {
  background: var(--app-theme-purple);
}

.theme-color-dot--orange {
  background: var(--app-theme-orange);
}

.theme-color-dot--cyan {
  background: var(--app-theme-cyan);
}

.theme-active {
  font-weight: 600;
}

.theme-checked {
  margin-left: auto;
  font-size: var(--app-font-md);
  color: var(--app-primary);
}

.header-user {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.header-server-select {
  width: 130px;
}

.session-countdown {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: var(--app-radius-pill);
  background: var(--app-tag-bg);
  color: var(--app-text-secondary);
  font-size: var(--app-font-xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.session-countdown.is-warning {
  background: color-mix(in srgb, var(--app-danger) 12%, transparent);
  color: var(--app-danger);
}

@media (max-width: 767px) {
  .session-countdown {
    display: none;
  }
}

.user-dropdown {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: var(--app-radius-md);
  cursor: pointer;
  color: var(--app-text-secondary);
  transition: background 0.15s;
}

.user-dropdown:hover {
  background: var(--app-hover-bg);
}

.user-meta {
  line-height: 1.6;
}

.user-meta-name {
  font-weight: 600;
  color: var(--app-text);
}

.user-meta-sub {
  font-size: var(--app-font-xs);
  color: var(--app-text-muted);
}

.user-avatar {
  background: var(--app-primary);
  color: var(--app-text-on-primary);
  font-size: var(--app-font-xs);
  flex-shrink: 0;
}

.header-user-name {
  max-width: 120px;
  overflow: hidden;
  font-size: var(--app-font-sm);
  color: var(--app-text-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 1439px) {
  .header-user-name {
    display: none;
  }
}

/* ---- 登录成功欢迎卡片：右侧滑入，3 秒自动关闭 ---- */
.welcome-toast {
  position: fixed;
  top: 64px;
  right: 20px;
  z-index: calc(var(--app-z-header) + 1);
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 320px;
  max-width: calc(100vw - 40px);
  padding: 14px 16px;
  background: var(--app-card-bg);
  color: var(--app-text);
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-lg);
  box-shadow: var(--app-shadow-md);
}

.welcome-toast__icon {
  flex-shrink: 0;
  margin-top: 1px;
  color: var(--app-success);
}

.welcome-toast__body {
  flex: 1;
  min-width: 0;
  line-height: 1.5;
}

.welcome-toast__title {
  font-size: var(--app-font-md);
  font-weight: 600;
}

.welcome-toast__message {
  margin-top: 2px;
  color: var(--app-text-secondary);
  font-size: var(--app-font-sm);
  word-break: break-word;
}

.welcome-toast__close {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: var(--app-radius-sm);
  background: none;
  color: var(--app-text-muted);
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}

.welcome-toast__close:hover {
  background: var(--app-hover-bg);
  color: var(--app-text);
}

.welcome-slide-enter-active,
.welcome-slide-leave-active {
  transition: transform 0.3s ease, opacity 0.3s ease;
}

.welcome-slide-enter-from,
.welcome-slide-leave-to {
  transform: translateX(120%);
  opacity: 0;
}
</style>
