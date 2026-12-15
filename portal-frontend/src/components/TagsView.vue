<template>
  <div v-if="tagsStore.visitedViews.length" class="tags-view">
    <el-scrollbar class="tags-scrollbar" @wheel="handleWheel">
      <div ref="tagsWrapperRef" class="tags-wrapper">
        <div
          v-for="tag in tagsStore.visitedViews"
          :key="tag.path"
          class="tag-item"
          :class="{ active: isActive(tag.path), 'flash-pop': flashingPath === tag.path }"
          @click="handleTagClick(tag)"
          @contextmenu.prevent="openContextMenu($event, tag)"
          @auxclick="onMiddleClick(tag, $event)"
        >
          <el-icon v-if="iconOf(tag)" :size="12"><MenuIcon :name="iconOf(tag)" /></el-icon>
          <span class="tag-title">{{ resolveTitle(tag) }}</span>
          <button
            v-if="!tagsStore.isAffix(tag)"
            type="button"
            class="tag-close"
            :aria-label="t('tags.close')"
            @click.stop="handleClose(tag)"
          >
            <el-icon><Close /></el-icon>
          </button>
        </div>
      </div>
    </el-scrollbar>

    <Teleport to="body">
      <ul
        v-show="contextMenuVisible"
        class="tags-context-menu"
        :style="{ left: `${contextMenuLeft}px`, top: `${contextMenuTop}px` }"
        @click="closeContextMenu"
      >
        <li @click="handleRefresh"><el-icon><Refresh /></el-icon>{{ t('tags.refresh') }}</li>
        <li :class="{ disabled: tagsStore.isAffix(selectedTag) }" @click="handleCloseCurrent">
          <el-icon><Close /></el-icon>{{ t('tags.closeCurrent') }}
        </li>
        <li @click="handleCloseOthers">
          <el-icon><CircleClose /></el-icon>{{ t('tags.closeOthers') }}
        </li>
        <li @click="handleCloseAll"><el-icon><Remove /></el-icon>{{ t('tags.closeAll') }}</li>
      </ul>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { CircleClose, Close, Refresh, Remove } from '@element-plus/icons-vue'
import NProgress from 'nprogress'
import { useTagsStore } from '../stores/tags'
import type { TagView } from '../stores/tags'
import { useMenuStore } from '../stores/menu'
import { useTimeout } from '../composables/useTimeout'
import MenuIcon from './MenuIcon.vue'

const route = useRoute()
const router = useRouter()
const tagsStore = useTagsStore()
const menuStore = useMenuStore()
const { t, te } = useI18n()

/* ---------------- 刷新闪烁反馈 ---------------- */
const tagsWrapperRef = ref<HTMLElement | null>(null)
const flashingPath = ref('')
const flashTimeout = useTimeout(
  () => {
    flashingPath.value = ''
  },
  1400,
  { immediate: false },
)
function flashTag(path: string): void {
  flashingPath.value = path
  flashTimeout.start()
}

/**
 * 原地刷新当前标签：路由不变不会触发导航，手动跑一次进度条，
 * 等视图按新的 refreshKey 重建后结束，给用户一个明确的反馈。
 */
function refreshTag(view: Pick<TagView, 'path'>): void {
  NProgress.start()
  flashTag(view.path)
  tagsStore.refreshView(view)
  nextTick(() => NProgress.done())
}

/* ---------------- 右键菜单 ---------------- */
const contextMenuVisible = ref(false)
const contextMenuLeft = ref(0)
const contextMenuTop = ref(0)
const selectedTag = ref<TagView>({ path: '' })

const isActive = (path: string): boolean => route.path === path

function iconOf(tag: TagView): string {
  return tag.icon || menuStore.findByPath(tag.path)?.icon || ''
}

function resolveTitle(tag: TagView): string {
  return tag.titleKey && te(tag.titleKey) ? t(tag.titleKey) : tag.path
}

/** 路由变化时新增标签；点击已激活标签只刷新，不重复导航。 */
function addTag(): void {
  if (!route.name || route.meta?.hideTags || !route.meta?.titleKey) return
  tagsStore.addView({
    path: route.path,
    titleKey: route.meta.titleKey,
    icon: route.meta.icon || menuStore.findByPath(route.path)?.icon || undefined,
    affix: Boolean(route.meta.affix),
    cacheName: route.meta.cached ? String(route.name) : undefined,
  })
}

function handleTagClick(tag: TagView): void {
  if (isActive(tag.path)) {
    refreshTag(tag)
  } else {
    router.push(tag.path)
  }
}

function onMiddleClick(tag: TagView, event: MouseEvent): void {
  if (event.button !== 1) return
  event.preventDefault()
  handleClose(tag)
}

function handleClose(tag: TagView): void {
  if (tagsStore.isAffix(tag)) return
  const next = tagsStore.closeView(tag)
  if (next && isActive(tag.path)) router.push(next)
}

function openContextMenu(event: MouseEvent, tag: TagView): void {
  contextMenuVisible.value = true
  contextMenuLeft.value = event.clientX
  contextMenuTop.value = event.clientY
  selectedTag.value = tag
}

function closeContextMenu(): void {
  contextMenuVisible.value = false
}

function handleClickOutside(event: MouseEvent): void {
  const target = event.target
  if (!(target instanceof Element) || !target.closest('.tags-context-menu')) {
    closeContextMenu()
  }
}

function refreshSelectedTag(path: string): void {
  refreshTag({ path })
}

function refreshSelected(): void {
  refreshTag(selectedTag.value)
  ElMessage.success(t('tags.refreshDone'))
  closeContextMenu()
}

function handleRefresh(): void {
  refreshSelected()
}

function handleCloseCurrent(): void {
  if (tagsStore.isAffix(selectedTag.value)) {
    ElMessage.warning(t('tags.affixWarning'))
    closeContextMenu()
    return
  }
  const next = tagsStore.closeView(selectedTag.value)
  if (next && isActive(selectedTag.value.path)) router.push(next)
  closeContextMenu()
}

function handleCloseOthers(): void {
  const target = selectedTag.value.path
  tagsStore.closeOthers(selectedTag.value)
  // 当前页被“关闭其他”移除时，切到保留下来的标签，避免停在无标签的页面。
  if (!tagsStore.visitedViews.some((tag) => tag.path === route.path)) router.push(target)
  closeContextMenu()
}

function handleCloseAll(): void {
  const target = tagsStore.closeAll()
  if (target === route.path) refreshSelectedTag(target)
  else router.push(target)
  closeContextMenu()
}

/* ---------------- 横向滚动 ---------------- */
function getScrollWrap(): HTMLElement | null {
  const scrollbar = tagsWrapperRef.value?.closest('.el-scrollbar')
  return (scrollbar?.querySelector('.el-scrollbar__wrap') as HTMLElement | null) || null
}

function handleWheel(event: WheelEvent): void {
  const wrap = getScrollWrap()
  if (!wrap) return
  const delta = event.deltaY + (event.deltaX || 0)
  if (!delta) return
  const max = wrap.scrollWidth - wrap.clientWidth
  if (max <= 0) return
  const next = wrap.scrollLeft + delta
  if (next <= 0 || next >= max) return
  wrap.scrollLeft = next
  event.preventDefault()
}

function scrollToActiveTag(): void {
  const wrap = getScrollWrap()
  const activeEl = tagsWrapperRef.value?.querySelector('.tag-item.active') as HTMLElement | null
  if (!wrap || !activeEl) return
  const wrapRect = wrap.getBoundingClientRect()
  const elRect = activeEl.getBoundingClientRect()
  if (elRect.left < wrapRect.left || elRect.right > wrapRect.right) {
    const target =
      wrap.scrollLeft +
      (elRect.left - wrapRect.left) -
      (wrapRect.width - activeEl.offsetWidth) / 2
    wrap.scrollTo({ left: Math.max(0, target), behavior: 'smooth' })
  }
}

watch(
  () => route.path,
  () => {
    addTag()
    nextTick(() => scrollToActiveTag())
  },
  { immediate: true },
)
watch(
  () => tagsStore.visitedViews.length,
  () => nextTick(() => scrollToActiveTag()),
)

onMounted(() => {
  addTag()
  tagsStore.init((path) => {
    const found = router.getRoutes().find((item) => item.path === path)
    return found ? { cacheName: found.meta?.cached ? String(found.name) : undefined } : null
  })
  document.addEventListener('click', handleClickOutside)
  nextTick(() => scrollToActiveTag())
})

onBeforeUnmount(() => {
  document.removeEventListener('click', handleClickOutside)
})
</script>

<style scoped>
.tags-view {
  flex-shrink: 0;
  background: var(--app-card-bg);
  border-bottom: 1px solid var(--app-border);
}

.tags-scrollbar {
  height: 32px;
  white-space: nowrap;
}

.tags-wrapper {
  display: inline-flex;
  align-items: center;
  height: 32px;
  padding: 0 8px;
  gap: 4px;
}

.tag-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px;
  font-size: var(--app-font-xs);
  color: var(--app-text-secondary);
  background: var(--app-card-bg);
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-sm);
  cursor: pointer;
  white-space: nowrap;
}

.tag-item:hover {
  color: var(--app-primary);
  border-color: var(--app-primary);
}

.tag-item.active {
  color: var(--app-text-on-primary);
  background: var(--app-primary);
  border-color: var(--app-primary);
}

.tag-item.flash-pop {
  animation: tag-flash 1.4s ease;
}

@keyframes tag-flash {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.35;
  }
}

.tag-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  font-size: var(--app-font-xs);
  border-radius: var(--app-radius-pill);
  color: inherit;
  transition: background var(--app-transition-fast), color var(--app-transition-fast);
}

/* 关闭按钮 hover 用危险色实底 + 高对比前景，明暗模式都清晰可读。 */
.tag-close:hover {
  background: var(--app-danger);
  color: var(--app-text-on-primary);
}

.tag-close:focus-visible {
  outline: 2px solid var(--app-primary);
  outline-offset: 1px;
}
</style>

<style>
.tags-context-menu {
  position: fixed;
  z-index: var(--app-z-context-menu);
  min-width: 150px;
  margin: 0;
  padding: 4px;
  list-style: none;
  background: var(--app-card-bg);
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-md);
  box-shadow: var(--app-shadow-md);
}

.tags-context-menu li {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  font-size: var(--app-font-sm);
  color: var(--app-text-secondary);
  cursor: pointer;
  border-radius: var(--app-radius-sm);
}

.tags-context-menu li:hover {
  background: var(--app-hover-bg);
  color: var(--app-primary);
}

.tags-context-menu li.disabled {
  color: var(--app-text-muted);
  cursor: not-allowed;
}
</style>
