<script setup lang="ts">
import { computed, onErrorCaptured, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { reportError } from '../utils/errorReporter'

const { t } = useI18n()
const error = ref<unknown>(null)
const errorInfo = ref('')

// 捕获子树（router-view）里的渲染 / 生命周期错误，统一展示友好错误页。
onErrorCaptured((err, _instance, info) => {
  error.value = err
  errorInfo.value = info
  reportError(err, { source: `vue.errorCaptured:${info}` })
  // 返回 false：错误已由边界处理，不再向上冒泡。
  return false
})

const details = computed(() => {
  const value = error.value as { stack?: string; message?: string } | null
  if (!value) return ''
  return value.stack || value.message || String(value)
})

function reload(): void {
  window.location.reload()
}

/** 重试：清除错误状态后重新渲染当前路由组件。 */
function retry(): void {
  error.value = null
  errorInfo.value = ''
}
</script>

<template>
  <div v-if="error" class="error-boundary" role="alert">
    <el-result
      icon="error"
      :title="t('errorBoundary.title')"
      :sub-title="t('errorBoundary.message')"
    >
      <template #extra>
        <el-button type="primary" @click="reload">{{ t('errorBoundary.reload') }}</el-button>
        <el-button @click="retry">{{ t('errorBoundary.retry') }}</el-button>
      </template>
    </el-result>
    <details v-if="details" class="error-boundary__details">
      <summary>{{ t('errorBoundary.details') }}</summary>
      <pre>{{ details }}</pre>
    </details>
  </div>
  <slot v-else />
</template>

<style scoped>
.error-boundary {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
  padding: 24px;
}

.error-boundary__details {
  width: 100%;
  max-width: 720px;
  color: var(--app-text-muted);
  font-size: var(--app-font-xs);
}

.error-boundary__details summary {
  cursor: pointer;
}

.error-boundary__details pre {
  margin: 8px 0 0;
  padding: 12px;
  overflow: auto;
  background: var(--app-tag-bg);
  border-radius: var(--app-radius-md);
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
