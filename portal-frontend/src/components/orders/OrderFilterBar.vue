<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RefreshLeft, Search } from '@element-plus/icons-vue'
import type { SavedFilterView } from '../../composables/useSavedFilters'
import DictSelect from '../DictSelect.vue'
import SavedFilterBar from '../SavedFilterBar.vue'

// 订单筛选栏：条件输入 + 已保存视图，具体查询由父级执行。
defineProps<{ savedViews: SavedFilterView[] }>()

const emit = defineEmits<{
  search: []
  reset: []
  'status-change': [value: string | number | boolean]
  'save-view': [name: string]
  'apply-view': [view: SavedFilterView]
  'remove-view': [view: SavedFilterView]
}>()

const status = defineModel<string>('status', { default: '' })
const customerId = defineModel<string>('customerId', { default: '' })
const orderId = defineModel<string>('orderId', { default: '' })
const minAmount = defineModel<string>('minAmount', { default: '' })
const maxAmount = defineModel<string>('maxAmount', { default: '' })
const appliedViewId = defineModel<string>('appliedViewId', { default: '' })

const { t } = useI18n()

function handleStatusChange(value: string | number | boolean): void {
  status.value = value === undefined || value === null ? '' : String(value)
  emit('status-change', value)
}
</script>

<template>
  <div class="search-bar">
    <DictSelect
      :model-value="status"
      dict="ORDER_STATUS"
      :placeholder="t('orders.allStatus')"
      :aria-label="t('orders.status')"
      @update:model-value="handleStatusChange"
    />
    <el-input
      v-model="customerId"
      :placeholder="t('orders.customerIdPlaceholder')"
      :aria-label="t('orders.customerId')"
      clearable
      @keyup.enter="emit('search')"
    />
    <el-input
      v-model="orderId"
      :placeholder="t('orders.orderIdPlaceholder')"
      :aria-label="t('orders.orderId')"
      clearable
      @keyup.enter="emit('search')"
    />
    <el-input
      v-model="minAmount"
      :placeholder="t('orders.minAmount')"
      :aria-label="t('orders.minAmount')"
      clearable
      @keyup.enter="emit('search')"
    />
    <el-input
      v-model="maxAmount"
      :placeholder="t('orders.maxAmount')"
      :aria-label="t('orders.maxAmount')"
      clearable
      @keyup.enter="emit('search')"
    />
    <el-button type="primary" :icon="Search" @click="emit('search')">
      {{ t('common.query') }}
    </el-button>
    <el-button plain :icon="RefreshLeft" @click="emit('reset')">
      {{ t('common.reset') }}
    </el-button>

    <SavedFilterBar
      v-model="appliedViewId"
      :views="savedViews"
      @save="emit('save-view', $event)"
      @apply="emit('apply-view', $event)"
      @remove="emit('remove-view', $event)"
    />
  </div>
</template>
