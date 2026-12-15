<script setup lang="ts">
import { defineAsyncComponent, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { STORAGE_KEYS } from '../constants/storageKeys'
import { readString, writeString } from '../utils/storage'

defineOptions({ name: 'help' })

// wangEditor 体积较大（vendor chunk 约 800 kB）：进入帮助页后再异步加载组件与样式。
const Editor = defineAsyncComponent(() =>
  import('@wangeditor/editor-for-vue').then((module) => module.Editor),
)
const Toolbar = defineAsyncComponent(() =>
  import('@wangeditor/editor-for-vue').then((module) => module.Toolbar),
)

onMounted(() => {
  import('@wangeditor/editor/dist/css/style.css')
})

const { t } = useI18n()

// 编辑器实例必须用 shallowRef，深层响应式会破坏 wangEditor 内部状态。
// wangEditor 的类型不完整（见 src/types/wangeditor.d.ts），这里只声明用到的 destroy。
interface EditorInstance {
  destroy: () => void
}
const editorRef = shallowRef<EditorInstance | null>(null)
const valueHtml = ref(readString(STORAGE_KEYS.helpContent, ''))
const toolbarConfig = {}
const editorConfig = { placeholder: t('help.editorPlaceholder') }

function handleCreated(editor: EditorInstance) {
  editorRef.value = editor
}

function save() {
  writeString(STORAGE_KEYS.helpContent, valueHtml.value || '')
  ElMessage.success(t('help.saved'))
}

function reset() {
  valueHtml.value = ''
  writeString(STORAGE_KEYS.helpContent, '')
  ElMessage.success(t('help.resetDone'))
}

onBeforeUnmount(() => {
  editorRef.value?.destroy()
  editorRef.value = null
})
</script>

<template>
  <div class="page-container">
    <el-card shadow="never" class="mb-3">
      <template #header>
        <div class="card-header">
          <span>{{ t('help.editorTitle') }}</span>
          <div class="header-actions">
            <el-button @click="reset">{{ t('help.reset') }}</el-button>
            <el-button type="primary" @click="save">{{ t('help.save') }}</el-button>
          </div>
        </div>
      </template>

      <p class="text-muted help-hint">{{ t('help.intro') }}</p>
      <p class="text-muted help-hint">{{ t('help.storageHint') }}</p>

      <div class="help-editor">
        <Toolbar
          :editor="editorRef"
          :default-config="toolbarConfig"
          mode="default"
          class="help-editor__toolbar"
        />
        <Editor
          v-model="valueHtml"
          :default-config="editorConfig"
          mode="default"
          class="help-editor__body"
          @on-created="handleCreated"
        />
      </div>
    </el-card>
  </div>
</template>

<style scoped>
.help-hint {
  margin: 0 0 8px;
  font-size: var(--app-font-sm);
}

.help-editor {
  overflow: hidden;
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-md);
}

.help-editor__toolbar {
  border-bottom: 1px solid var(--app-border);
}

.help-editor__body {
  height: 360px;
  overflow-y: hidden;
}
</style>
