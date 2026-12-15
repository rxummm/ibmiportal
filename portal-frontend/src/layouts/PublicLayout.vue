<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { setLocale } from '../i18n'

// 公共页外壳：不依赖登录会话，未登录（甚至后端不可用）时也能正常展示。
const { t, locale } = useI18n()

function toggleLocale() {
  setLocale(locale.value === 'en-US' ? 'zh-CN' : 'en-US')
}
</script>

<template>
  <div class="public-layout">
    <header class="public-header">
      <router-link :to="{ name: 'login' }" class="public-brand" :aria-label="t('common.appName')">
        <span class="public-brand__mark" aria-hidden="true">i</span>
        <span class="public-brand__name">{{ t('common.appName') }}</span>
      </router-link>

      <el-button
        size="small"
        round
        class="public-locale"
        :aria-label="t('header.language')"
        @click="toggleLocale"
      >
        {{ locale === 'en-US' ? t('header.languageZh') : t('header.languageEn') }}
      </el-button>
    </header>

    <main class="public-main">
      <div class="public-content">
        <router-view />
      </div>
    </main>
  </div>
</template>

<style scoped>
.public-layout {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  /* 与登录页一致的渐变 / 网格背景，颜色全部来自主题变量。 */
  background-color: var(--app-bg);
  background-image:
    radial-gradient(circle at 15% 20%, var(--app-primary-soft), transparent 42%),
    radial-gradient(circle at 85% 75%, var(--app-primary-soft), transparent 38%),
    linear-gradient(var(--app-border-light) 1px, transparent 1px),
    linear-gradient(90deg, var(--app-border-light) 1px, transparent 1px);
  background-size: 100% 100%, 100% 100%, 44px 44px, 44px 44px;
}

.public-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--app-space-3);
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  padding: 20px 24px 0;
}

.public-brand {
  display: inline-flex;
  align-items: center;
  gap: var(--app-space-2);
  min-width: 0;
  color: var(--app-text);
}

.public-brand__mark {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: var(--app-radius-md);
  background: var(--app-primary);
  color: var(--app-text-on-primary);
  font-size: var(--app-font-lg);
  font-weight: 700;
}

.public-brand__name {
  overflow: hidden;
  font-size: var(--app-font-lg);
  font-weight: 600;
  letter-spacing: 0.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.public-locale {
  flex-shrink: 0;
}

.public-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  padding: 24px;
}

/* margin:auto 让内容在视口内垂直居中，内容超高时又不会裁掉顶部。 */
.public-content {
  width: 100%;
  margin: auto;
}

@media (max-width: 767px) {
  .public-header {
    padding: 16px 12px 0;
  }

  .public-main {
    padding: 12px;
  }
}
</style>
