<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useSessionStore } from '../stores/session'
import pkg from '../../package.json'

defineOptions({ name: 'about' })

const { t, locale } = useI18n()
const session = useSessionStore()

// 技术栈是产品名，不需要翻译。
const techStack = [
  'Vue 3',
  'Vite',
  'Element Plus',
  'Pinia',
  'vue-router',
  'vue-i18n',
  'ECharts',
  'wangEditor',
]

const mode = import.meta.env.MODE
</script>

<template>
  <div class="page-container">
    <el-card shadow="never" class="mb-3 about-card">
      <div class="about-head">
        <span class="about-mark">i</span>
        <div>
          <h1 class="about-title">{{ t('common.appName') }}</h1>
          <p class="about-desc">{{ t('about.description') }}</p>
        </div>
      </div>

      <el-descriptions :column="2" border class="about-meta">
        <el-descriptions-item :label="t('about.version')">{{ pkg.version }}</el-descriptions-item>
        <el-descriptions-item :label="t('about.mode')">{{ mode }}</el-descriptions-item>
        <el-descriptions-item :label="t('about.locale')">{{ locale }}</el-descriptions-item>
        <el-descriptions-item :label="t('about.server')">
          {{ session.serverId || '-' }}
        </el-descriptions-item>
        <el-descriptions-item :label="t('about.user')">
          {{ session.username || '-' }}
        </el-descriptions-item>
      </el-descriptions>

      <h3 class="about-section">{{ t('about.techStack') }}</h3>
      <div class="about-tags">
        <el-tag v-for="item in techStack" :key="item" effect="plain">{{ item }}</el-tag>
      </div>

      <p class="text-muted about-note">{{ t('about.note') }}</p>
    </el-card>
  </div>
</template>

<style scoped>
.about-card {
  max-width: 760px;
}

.about-head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}

.about-mark {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: var(--app-radius-lg);
  background: var(--app-primary);
  color: var(--app-text-on-primary);
  font-size: var(--app-font-xl);
  font-weight: 700;
}

.about-title {
  margin: 0;
  font-size: var(--app-font-xl);
  color: var(--app-text);
}

.about-desc {
  margin: 4px 0 0;
  font-size: var(--app-font-sm);
  color: var(--app-text-secondary);
}

.about-meta {
  margin-bottom: 12px;
}

.about-section {
  margin: 0 0 8px;
  font-size: var(--app-font-md);
  font-weight: 600;
  color: var(--app-text);
}

.about-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.about-note {
  margin: 12px 0 0;
  font-size: var(--app-font-sm);
}
</style>
