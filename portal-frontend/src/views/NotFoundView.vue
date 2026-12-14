<script setup>
import { useI18n } from 'vue-i18n'
import ErrorResult from '../components/ErrorResult.vue'

const { t } = useI18n()
</script>

<template>
  <div class="not-found">
    <ErrorResult code="404" :subtitle="t('common.pageNotFoundSubtitle')" />
  </div>
</template>

<style scoped>
.not-found {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  background: var(--app-bg);
}
</style>
