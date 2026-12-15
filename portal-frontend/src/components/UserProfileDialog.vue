<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSessionStore } from '../stores/session'
import { MENU_LEVEL, menuLevel, useMenuStore } from '../stores/menu'
import { formatDateTime } from '../utils/format'
import type { MenuNode } from '../types/api'

const props = withDefaults(
  defineProps<{
    modelValue?: boolean
  }>(),
  { modelValue: false },
)
const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value),
})

const { t, te, locale } = useI18n()
const session = useSessionStore()
const menu = useMenuStore()

const treeProps = { children: 'children', label: 'menuKey' }

function menuTitle(item: MenuNode): string {
  return item?.titleKey && te(item.titleKey) ? t(item.titleKey) : item?.menuKey || ''
}

const LEVEL_LABEL_KEYS: Record<number, string> = {
  [MENU_LEVEL.HIDDEN]: 'access.levelValue.hidden',
  [MENU_LEVEL.LOCKED]: 'access.levelValue.locked',
  [MENU_LEVEL.USABLE]: 'access.levelValue.usable',
}

const LEVEL_TAG_TYPES: Record<number, string> = {
  [MENU_LEVEL.HIDDEN]: 'info',
  [MENU_LEVEL.LOCKED]: 'warning',
  [MENU_LEVEL.USABLE]: 'success',
}

function levelLabel(item: MenuNode): string {
  const key = LEVEL_LABEL_KEYS[menuLevel(item)]
  return key && te(key) ? t(key) : String(menuLevel(item))
}

function levelTagType(item: MenuNode): string {
  return LEVEL_TAG_TYPES[menuLevel(item)] || 'info'
}
</script>

<template>
  <el-dialog v-model="visible" :title="t('profile.title')" width="620px" append-to-body>
    <el-descriptions :column="2" border class="mb16">
      <el-descriptions-item :label="t('profile.username')">
        {{ session.username || '-' }}
      </el-descriptions-item>
      <el-descriptions-item :label="t('profile.server')">
        {{ session.serverId || '-' }}
      </el-descriptions-item>
      <el-descriptions-item :label="t('profile.expiresAt')">
        {{ formatDateTime(session.expiresAt, locale) }}
      </el-descriptions-item>
      <el-descriptions-item :label="t('profile.scope')">
        {{ session.scope || '-' }}
      </el-descriptions-item>
    </el-descriptions>

    <h4 class="profile-section">{{ t('profile.permissions') }}</h4>
    <div v-if="session.permissions.length" class="profile-permissions">
      <el-tag
        v-for="item in session.permissions"
        :key="item"
        size="small"
        effect="plain"
      >
        {{ item }}
      </el-tag>
    </div>
    <p v-else class="text-muted">{{ t('profile.noPermissions') }}</p>

    <h4 class="profile-section">{{ t('profile.myMenus') }}</h4>
    <el-tree
      v-if="menu.items.length"
      :data="menu.items"
      node-key="menuKey"
      :props="treeProps"
      default-expand-all
      class="profile-menu-tree"
    >
      <template #default="{ data }">
        <span class="profile-menu-node">
          <span class="profile-menu-title">{{ menuTitle(data) }}</span>
          <el-tag size="small" :type="levelTagType(data)" effect="plain">
            {{ levelLabel(data) }}
          </el-tag>
        </span>
      </template>
    </el-tree>
    <p v-else class="text-muted">{{ t('profile.noMenus') }}</p>

    <template #footer>
      <el-button @click="visible = false">{{ t('profile.close') }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.profile-section {
  margin: 16px 0 8px;
  font-size: var(--app-font-md);
  font-weight: 600;
  color: var(--app-text);
}

.profile-permissions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.profile-menu-tree {
  max-height: 260px;
  overflow: auto;
}

.profile-menu-node {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.profile-menu-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
