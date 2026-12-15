<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

// 403 / 404 / 500 共用同一套异常页外观，保证风格一致。
withDefaults(
  defineProps<{
    code: string
    icon?: string
    subtitle?: string
  }>(),
  { icon: 'warning', subtitle: '' },
)

const { t } = useI18n()
const router = useRouter()
</script>

<template>
  <el-result :icon="icon" :title="code" :sub-title="subtitle">
    <template #extra>
      <el-button type="primary" @click="router.replace('/')">
        {{ t('common.backToHome') }}
      </el-button>
    </template>
  </el-result>
</template>
