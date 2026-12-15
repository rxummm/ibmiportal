<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ErrorResult from '../components/ErrorResult.vue'

const { t } = useI18n()
</script>

<template>
  <div class="page-container">
    <ErrorResult code="500" icon="error" :subtitle="t('serverError.subtitle')" />
  </div>
</template>
