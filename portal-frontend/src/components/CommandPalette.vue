<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { Document, Monitor, Search } from '@element-plus/icons-vue'
import { MENU_LEVEL, useMenuStore } from '../stores/menu'
import { useSessionStore } from '../stores/session'
import type { ServerOption } from '../api/portal'
import MenuIcon from './MenuIcon.vue'

/** 命令面板中的一条可搜索条目。 */
interface PaletteItem {
  id: string
  group: 'menu' | 'page' | 'server'
  label: string
  description: string
  icon: string
  locked?: boolean
  path?: string
  serverId?: string
  current?: boolean
}

/** 按分组展示的条目。 */
interface PaletteSection {
  key: string
  title: string
  items: PaletteItem[]
  start: number
}

// 命令面板：Ctrl/Cmd+K 打开，可搜索菜单、页面和服务器。
const props = withDefaults(
  defineProps<{
    /** [{ serverId, description? }] */
    servers?: ServerOption[]
  }>(),
  { servers: () => [] },
)

const emit = defineEmits<{
  navigate: [path: string]
  'select-server': [serverId: string]
}>()

const router = useRouter()
const { t, te } = useI18n()
const menu = useMenuStore()
const session = useSessionStore()

const visible = ref(false)
const keyword = ref('')
const activeIndex = ref(0)
const inputRef = ref<{ focus: () => void } | null>(null)
const listRef = ref<HTMLElement | null>(null)

function translateTitle(titleKey?: string, fallback?: string): string {
  if (titleKey && te(titleKey)) return t(titleKey)
  return fallback || titleKey || ''
}

/* ---------------- 可搜索条目 ---------------- */
const menuItems = computed<PaletteItem[]>(() => {
  const seen = new Set<string>()
  return menu.flat
    .filter((item) => {
      if (!item.path || seen.has(item.path)) return false
      seen.add(item.path)
      return true
    })
    .map((item) => ({
      id: `menu:${item.path}`,
      group: 'menu',
      label: translateTitle(
        item.titleKey,
        (item as { title?: string }).title || item.menuKey,
      ),
      description: item.path ?? '',
      icon: item.icon || 'Menu',
      locked: menu.levelOf(item.path as string) === MENU_LEVEL.LOCKED,
      path: item.path ?? undefined,
    }))
})

const pageItems = computed<PaletteItem[]>(() => {
  const menuPaths = new Set(menuItems.value.map((item) => item.path))
  const seen = new Set<string>()
  const pages: PaletteItem[] = []
  for (const record of router.getRoutes()) {
    const path = record.path
    const titleKey = record.meta?.titleKey
    if (!titleKey || record.meta?.hideTags) continue
    if (!path.startsWith('/') || path.includes(':') || seen.has(path)) continue
    if (menuPaths.has(path)) continue
    seen.add(path)
    pages.push({
      id: `page:${path}`,
      group: 'page',
      label: translateTitle(titleKey),
      description: path,
      icon: record.meta?.icon || 'Document',
      path,
    })
  }
  return pages
})

const serverItems = computed<PaletteItem[]>(() =>
  props.servers.map((server) => ({
    id: `server:${server.serverId}`,
    group: 'server',
    label: server.serverId || '',
    description: server.description || '',
    icon: 'Monitor',
    serverId: server.serverId || '',
    current: server.serverId === session.serverId,
  })),
)

const sections = computed<PaletteSection[]>(() => {
  const term = keyword.value.trim().toLowerCase()
  const matches = (item: PaletteItem): boolean => {
    if (!term) return true
    return [item.label, item.description, item.path, item.serverId]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(term))
  }

  const groups: PaletteSection[] = [
    { key: 'menu', title: t('commandPalette.groupMenu'), items: menuItems.value, start: 0 },
    { key: 'page', title: t('commandPalette.groupPage'), items: pageItems.value, start: 0 },
    { key: 'server', title: t('commandPalette.groupServer'), items: serverItems.value, start: 0 },
  ]

  let offset = 0
  return groups
    .map((group) => {
      const items = group.items.filter(matches)
      const start = offset
      offset += items.length
      return { ...group, items, start }
    })
    .filter((group) => group.items.length)
})

const flatItems = computed(() => sections.value.flatMap((section) => section.items))
const isEmpty = computed(() => flatItems.value.length === 0)

/* ---------------- 打开 / 关闭 ---------------- */
function open(): void {
  visible.value = true
  keyword.value = ''
  activeIndex.value = 0
  nextTick(() => inputRef.value?.focus())
}

function close(): void {
  visible.value = false
  keyword.value = ''
}

function toggle(): void {
  if (visible.value) close()
  else open()
}

watch(keyword, () => {
  activeIndex.value = 0
})

// 键盘移动时把当前项滚入可视区域。
watch(activeIndex, async () => {
  await nextTick()
  listRef.value?.querySelector('.is-active')?.scrollIntoView?.({ block: 'nearest' })
})

/* ---------------- 键盘 ---------------- */
function move(delta: number): void {
  const count = flatItems.value.length
  if (!count) return
  activeIndex.value = (activeIndex.value + delta + count) % count
}

function activate(item?: PaletteItem): void {
  if (!item) return
  if (item.group === 'server') {
    if (item.current) {
      close()
      return
    }
    emit('select-server', item.serverId as string)
    close()
    return
  }
  if (item.locked) {
    ElMessage.warning(t('menu.needAuthHint'))
    return
  }
  emit('navigate', item.path as string)
  close()
}

function handleKeydown(event: KeyboardEvent): void {
  const isPaletteShortcut =
    (event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 'k'
  if (isPaletteShortcut) {
    event.preventDefault()
    toggle()
    return
  }
  if (!visible.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
  } else if (event.key === 'ArrowDown') {
    event.preventDefault()
    move(1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    move(-1)
  } else if (event.key === 'Enter') {
    event.preventDefault()
    activate(flatItems.value[activeIndex.value])
  }
}

onMounted(() => document.addEventListener('keydown', handleKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', handleKeydown))

defineExpose({ open, close, toggle })
</script>

<template>
  <el-dialog
    v-model="visible"
    :show-close="false"
    :title="t('commandPalette.title')"
    width="min(640px, 92vw)"
    class="command-palette"
    append-to-body
    @closed="keyword = ''"
  >
    <div class="command-palette__search">
      <el-input
        ref="inputRef"
        v-model="keyword"
        :placeholder="t('commandPalette.placeholder')"
        :aria-label="t('commandPalette.placeholder')"
        clearable
      >
        <template #prefix>
          <el-icon><Search /></el-icon>
        </template>
      </el-input>
    </div>

    <div
      ref="listRef"
      class="command-palette__list"
      role="listbox"
      :aria-label="t('commandPalette.title')"
    >
      <div v-for="section in sections" :key="section.key" class="command-palette__section">
        <div class="command-palette__group">{{ section.title }}</div>
        <button
          v-for="(item, index) in section.items"
          :key="item.id"
          type="button"
          role="option"
          class="command-palette__item"
          :class="{ 'is-active': section.start + index === activeIndex }"
          :aria-selected="section.start + index === activeIndex"
          @mouseenter="activeIndex = section.start + index"
          @click="activate(item)"
        >
          <el-icon class="command-palette__icon">
            <MenuIcon v-if="item.group === 'menu'" :name="item.icon" />
            <Monitor v-else-if="item.group === 'server'" />
            <Document v-else />
          </el-icon>
          <span class="command-palette__label">{{ item.label }}</span>
          <span v-if="item.description" class="command-palette__desc">{{ item.description }}</span>
          <el-tag v-if="item.locked" size="small" type="warning">
            {{ t('menu.needAuth') }}
          </el-tag>
          <el-tag v-else-if="item.current" size="small" type="info">
            {{ t('commandPalette.currentServer') }}
          </el-tag>
        </button>
      </div>

      <el-empty v-if="isEmpty" :description="t('commandPalette.empty')" :image-size="64" />
    </div>

    <template #footer>
      <div class="command-palette__hint">{{ t('commandPalette.hint') }}</div>
    </template>
  </el-dialog>
</template>

<style scoped>
.command-palette__search {
  margin-bottom: 8px;
}

.command-palette__list {
  max-height: 360px;
  overflow-y: auto;
}

.command-palette__section + .command-palette__section {
  margin-top: 8px;
}

.command-palette__group {
  padding: 4px 8px;
  color: var(--app-text-muted);
  font-size: var(--app-font-xs);
}

.command-palette__item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 8px;
  border: 0;
  border-radius: var(--app-radius-md);
  background: none;
  color: var(--app-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.command-palette__item.is-active {
  background: var(--app-primary-soft);
}

.command-palette__icon {
  flex-shrink: 0;
  color: var(--app-text-secondary);
}

.command-palette__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.command-palette__desc {
  margin-left: auto;
  max-width: 45%;
  overflow: hidden;
  color: var(--app-text-muted);
  font-size: var(--app-font-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.command-palette__hint {
  color: var(--app-text-muted);
  font-size: var(--app-font-xs);
  text-align: left;
}
</style>
