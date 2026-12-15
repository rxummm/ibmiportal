<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import MenuIcon from './MenuIcon.vue'
import { MENU_LEVEL, menuLevel } from '../stores/menu'
import type { MenuNode } from '../types/api'

// 递归渲染后端菜单树：有 children 用子菜单，否则用可点击菜单项。
// level=1 的节点可见但置灰并带“需授权”标签，点击由 PortalLayout 拦截。
const props = defineProps<{
  item: MenuNode
}>()

const { t, te } = useI18n()

const level = computed(() => menuLevel(props.item))
// level 0 后端本不应返回，前端仍做兜底：不渲染。
const visible = computed(() => level.value >= MENU_LEVEL.LOCKED)
const locked = computed(() => level.value === MENU_LEVEL.LOCKED)
const children = computed(() =>
  (props.item.children || []).filter((child) => menuLevel(child) >= MENU_LEVEL.LOCKED),
)

const title = computed(() => {
  const key = props.item.titleKey
  return key && te(key) ? t(key) : props.item.menuKey
})
</script>

<template>
  <template v-if="visible">
    <el-sub-menu v-if="children.length" :index="item.menuKey">
      <template #title>
        <el-icon v-if="item.icon"><MenuIcon :name="item.icon" /></el-icon>
        <span class="menu-title" :class="{ 'menu-title--locked': locked }">{{ title }}</span>
        <el-tag v-if="locked" class="menu-locked-tag" size="small" type="info" effect="plain">
          {{ t('menu.needAuth') }}
        </el-tag>
      </template>
      <MenuItem v-for="child in children" :key="child.menuKey" :item="child" />
    </el-sub-menu>

    <el-menu-item
      v-else
      :index="item.path || item.menuKey"
      :class="{ 'menu-item--locked': locked }"
    >
      <el-icon v-if="item.icon"><MenuIcon :name="item.icon" /></el-icon>
      <template #title>
        <span class="menu-title" :class="{ 'menu-title--locked': locked }">{{ title }}</span>
        <el-tag v-if="locked" class="menu-locked-tag" size="small" type="info" effect="plain">
          {{ t('menu.needAuth') }}
        </el-tag>
      </template>
    </el-menu-item>
  </template>
</template>

<style scoped>
.menu-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.menu-title--locked,
.menu-item--locked {
  color: var(--app-text-muted);
}

.menu-locked-tag {
  margin-left: 8px;
  flex-shrink: 0;
}
</style>
