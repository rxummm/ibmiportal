<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { fetchOrderHistory } from '../../api/data'
import type { Order } from '../../api/data'
import { useSessionStore } from '../../stores/session'
import { formatDateTime } from '../../utils/format'
import type { DateTimeInput } from '../../utils/format'
import { formatAmount } from '../../utils/intl'
import { dictMap } from '../../constants/dict'
import StatusTag from '../StatusTag.vue'
import TimeText from '../TimeText.vue'
import OrderAttachments from './OrderAttachments.vue'
import { displayValue, firstDefined, firstValue } from './dynamicRow'
import type { DynamicRow } from './dynamicRow'

// 订单详情抽屉：订单字段 + 编辑历史 + 附件；open(row) 时按需加载。
const { t, te, locale } = useI18n()
const session = useSessionStore()
const STATUS_MAP = dictMap('ORDER_STATUS')

const detailVisible = ref(false)
const detailRow = ref<Order | null>(null)
const historyLoading = ref(false)
const historyError = ref('')
const historyItems = ref<DynamicRow[]>([])
const attachmentsRef = ref<{ load: () => Promise<void> } | null>(null)

const detailOrderId = computed(() => detailRow.value?.orderId ?? '')

/** 一条字段变更记录。 */
interface HistoryChange {
  field: string
  oldValue: unknown
  newValue: unknown
}

/** 404 / 501 视为后端未提供该能力，其余按加载失败提示。 */
function detailErrorText(error: unknown, unavailableKey: string, failedKey: string): string {
  const status = (error as { response?: { status?: number } } | null)?.response?.status
  return status === 404 || status === 501 ? t(unavailableKey) : t(failedKey)
}

async function loadHistory(): Promise<void> {
  const orderId = detailOrderId.value
  if (orderId === '') return
  historyLoading.value = true
  historyError.value = ''
  try {
    const list = await fetchOrderHistory(session.serverId, orderId)
    if (detailOrderId.value !== orderId) return
    historyItems.value = list
  } catch (error) {
    if (detailOrderId.value !== orderId) return
    historyItems.value = []
    historyError.value = detailErrorText(error, 'orders.historyUnavailable', 'orders.historyFailed')
  } finally {
    if (detailOrderId.value === orderId) historyLoading.value = false
  }
}

function open(row: Order): void {
  detailRow.value = row
  detailVisible.value = true
  loadHistory()
  // 抽屉内容是懒渲染的，等附件组件挂载后再加载。
  nextTick(() => attachmentsRef.value?.load())
}

/* ---- 历史记录展示：兼容常见的字段命名 ---- */
function historyTime(item: DynamicRow): DateTimeInput {
  const value = firstValue(item, [
    'changedAt',
    'changeTime',
    'createdAt',
    'time',
    'operatedAt',
    'timestamp',
  ])
  return typeof value === 'string' || typeof value === 'number' || value instanceof Date
    ? value
    : ''
}

function historyTimeText(item: DynamicRow): string {
  return formatDateTime(historyTime(item), locale.value)
}

function historyActor(item: DynamicRow): string {
  return String(
    firstValue(item, [
      'operator',
      'operatorName',
      'changedBy',
      'updatedBy',
      'user',
      'userName',
      'createdBy',
    ]) ?? '',
  )
}

function historyAction(item: DynamicRow): string {
  return String(firstValue(item, ['action', 'operation', 'changeType', 'type']) ?? '')
}

function historyActionLabel(item: DynamicRow): string {
  const action = historyAction(item)
  if (!action) return ''
  const key = `orders.historyAction.${action.toUpperCase()}`
  return te(key) ? t(key) : action
}

function historyFieldLabel(field: unknown): string {
  if (!field) return ''
  const key = `orders.${field}`
  return te(key) ? t(key) : String(field)
}

function historyChanges(item: DynamicRow): HistoryChange[] {
  const raw = item?.changes || item?.details || item?.diff
  if (Array.isArray(raw)) {
    return raw.map((change) => {
      const entry = (change ?? {}) as DynamicRow
      return {
        field: String(firstValue(entry, ['field', 'name', 'key']) ?? ''),
        oldValue: firstDefined(entry, ['oldValue', 'before', 'from']) ?? '',
        newValue: firstDefined(entry, ['newValue', 'after', 'to']) ?? '',
      }
    })
  }
  const field = firstValue(item, ['field', 'fieldName', 'column'])
  if (!field) return []
  return [
    {
      field: String(field),
      oldValue: firstDefined(item, ['oldValue', 'before']) ?? '',
      newValue: firstDefined(item, ['newValue', 'after']) ?? '',
    },
  ]
}

function historyTitle(item: DynamicRow): string {
  const action = historyActionLabel(item)
  if (action) return action
  const fields = historyChanges(item)
    .map((change) => historyFieldLabel(change.field))
    .filter(Boolean)
  return fields.length ? fields.join(', ') : t('orders.historyChanged')
}

function historyItemType(item: DynamicRow): string {
  const action = historyAction(item).toUpperCase()
  if (action.includes('DELETE')) return 'danger'
  if (action.includes('CREATE') || action.includes('ADD')) return 'success'
  return 'primary'
}

defineExpose({ open })
</script>

<template>
  <el-drawer v-model="detailVisible" :title="t('orders.detailTitle')" size="min(560px, 92vw)">
    <el-descriptions v-if="detailRow" :column="1" border>
      <el-descriptions-item :label="t('orders.orderId')">
        {{ detailRow.orderId ?? '-' }}
      </el-descriptions-item>
      <el-descriptions-item :label="t('orders.customerId')">
        {{ detailRow.customerId ?? '-' }}
      </el-descriptions-item>
      <el-descriptions-item :label="t('orders.status')">
        <StatusTag :value="detailRow.status" :map="STATUS_MAP" />
      </el-descriptions-item>
      <el-descriptions-item :label="t('orders.amount')">
        {{ formatAmount(detailRow.amount, locale) }}
      </el-descriptions-item>
      <el-descriptions-item :label="t('orders.createdAt')">
        <TimeText :value="detailRow.createdAt" />
      </el-descriptions-item>
    </el-descriptions>

    <h4 class="detail-heading">{{ t('orders.history') }}</h4>
    <div v-loading="historyLoading" class="detail-section">
      <el-alert
        v-if="historyError"
        type="warning"
        :closable="false"
        show-icon
        :title="historyError"
      >
        <el-button link type="primary" @click="loadHistory">
          {{ t('common.reload') }}
        </el-button>
      </el-alert>
      <el-timeline v-else-if="historyItems.length" class="history-timeline">
        <el-timeline-item
          v-for="(item, index) in historyItems"
          :key="index"
          :timestamp="historyTimeText(item)"
          :type="historyItemType(item)"
          placement="top"
        >
          <div class="history-item">
            <div class="history-item__title">{{ historyTitle(item) }}</div>
            <ul v-if="historyChanges(item).length" class="history-item__changes">
              <li v-for="(change, changeIndex) in historyChanges(item)" :key="changeIndex">
                <span class="history-item__field">{{ historyFieldLabel(change.field) }}</span>
                <span class="history-item__old">{{ displayValue(change.oldValue) }}</span>
                <span class="history-item__arrow">→</span>
                <span class="history-item__new">{{ displayValue(change.newValue) }}</span>
              </li>
            </ul>
            <div v-if="historyActor(item)" class="history-item__meta">
              {{ t('orders.historyOperator', { name: historyActor(item) }) }}
            </div>
          </div>
        </el-timeline-item>
      </el-timeline>
      <el-empty
        v-else-if="!historyLoading"
        :description="t('orders.historyEmpty')"
        :image-size="48"
      />
    </div>

    <h4 class="detail-heading">{{ t('orders.attachments') }}</h4>
    <OrderAttachments ref="attachmentsRef" :order-id="detailOrderId" />
  </el-drawer>
</template>

<style scoped>
.detail-heading {
  margin: 16px 0 8px;
  font-size: var(--app-font-md);
  font-weight: 600;
  color: var(--app-text);
}

.detail-section {
  min-height: 48px;
}

.history-timeline {
  padding-left: 4px;
}

.history-item__title {
  color: var(--app-text);
  font-size: var(--app-font-sm);
  font-weight: 600;
}

.history-item__changes {
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
  color: var(--app-text-secondary);
  font-size: var(--app-font-xs);
}

.history-item__changes li {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  line-height: 1.7;
}

.history-item__field {
  color: var(--app-text-muted);
}

.history-item__old {
  text-decoration: line-through;
  opacity: 0.7;
}

.history-item__arrow {
  color: var(--app-text-muted);
}

.history-item__new {
  color: var(--app-success);
}

.history-item__meta {
  margin-top: 4px;
  color: var(--app-text-muted);
  font-size: var(--app-font-xs);
}
</style>
