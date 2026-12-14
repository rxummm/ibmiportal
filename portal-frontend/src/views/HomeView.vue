<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useSessionStore } from '../stores/session'
import { MENU_LEVEL, menuLevel, useMenuStore } from '../stores/menu'
import { formatDateTime, splitScope } from '../utils/format'
import MenuIcon from '../components/MenuIcon.vue'

const { t, te, locale } = useI18n()
const router = useRouter()
const session = useSessionStore()
const menu = useMenuStore()

// level=0 不渲染；level=1 展示为置灰的“需授权”卡片。
const modules = computed(() =>
  menu.leafItems.filter((item) => menuLevel(item) >= MENU_LEVEL.LOCKED),
)
const scopeList = computed(() => splitScope(session.scope))

function menuTitle(item) {
  return item.titleKey && te(item.titleKey) ? t(item.titleKey) : item.menuKey
}

function isLocked(item) {
  return menuLevel(item) === MENU_LEVEL.LOCKED
}

function openModule(item) {
  if (isLocked(item)) {
    ElMessage.warning(t('menu.needAuthHint'))
    return
  }
  if (item.path) router.push(item.path)
}
</script>

<template>
  <div class="page-container">
    <el-card shadow="never" class="mb16">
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

    <h3 class="section-title">{{ t('portal.availableModules') }}</h3>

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
            <el-icon :size="22" class="module-icon"><MenuIcon :name="item.icon" /></el-icon>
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

.module-card {
  margin-bottom: 12px;
  cursor: pointer;
  transition: border-color 0.15s, transform 0.15s;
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
