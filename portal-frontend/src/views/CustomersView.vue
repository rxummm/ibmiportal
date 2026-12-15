<script setup lang="ts">
import { computed, ref } from 'vue'

// 组件名与路由 name 一致，keep-alive 的 include 才能命中缓存。
defineOptions({ name: 'customers' })
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useSessionStore } from '../stores/session'
import { MENU_LEVEL, useMenuStore } from '../stores/menu'
import { fetchCustomers } from '../api/data'
import RecordTable from '../components/RecordTable.vue'
import TimeText from '../components/TimeText.vue'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const menu = useMenuStore()
const unauthorized = ref(false)

const MENU_PATH = '/customers'

const unavailable = computed(() => menu.loaded && !menu.hasPath(MENU_PATH))
const locked = computed(() => menu.loaded && menu.levelOf(MENU_PATH) === MENU_LEVEL.LOCKED)

function load(page: number, size: number) {
  return fetchCustomers(session.serverId, page, size).catch((error) => {
    if (error?.response?.status === 403) unauthorized.value = true
    throw error
  })
}
</script>

<template>
  <div class="page-container">
    <el-card shadow="never">
      <el-result
        v-if="unavailable"
        icon="warning"
        :title="t('customers.unavailable')"
        :sub-title="t('customers.unavailableHint')"
      >
        <template #extra>
          <el-button type="primary" @click="router.push('/')">
            {{ t('common.backToHome') }}
          </el-button>
        </template>
      </el-result>

      <el-result
        v-else-if="locked || unauthorized"
        icon="warning"
        :title="t('customers.unauthorized')"
        :sub-title="t('customers.unauthorizedHint')"
      >
        <template #extra>
          <el-button type="primary" @click="router.push('/')">
            {{ t('common.backToHome') }}
          </el-button>
        </template>
      </el-result>

      <RecordTable v-else :load="load" label-namespace="customers">
        <template #cell-createdAt="{ value }">
          <TimeText :value="value" />
        </template>
      </RecordTable>
    </el-card>
  </div>
</template>
