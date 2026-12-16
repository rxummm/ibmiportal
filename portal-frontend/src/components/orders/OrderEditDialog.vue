<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { updateOrder } from '../../api/data'
import type { Order } from '../../api/data'
import { useSessionStore } from '../../stores/session'
import { DICTS } from '../../constants/dict'
import { formDraftKey, useFormDraft } from '../../composables/useFormDraft'
import { focusFirstError } from '../../utils/form'
import { useFormFeedback } from '../../composables/useFormFeedback'

// 订单编辑对话框：按订单号隔离草稿，保存后通知父级刷新列表。
const emit = defineEmits<{ saved: [] }>()

const { t, te } = useI18n()
const session = useSessionStore()
const { shake } = useFormFeedback()

const editVisible = ref(false)
const editSaving = ref(false)
const editDraftReady = ref(false)

interface EditFormInstance {
  validate: () => Promise<boolean>
  clearValidate: () => void
}
const editFormRef = ref<EditFormInstance | null>(null)

interface EditForm {
  orderId: string | number
  status: string
  amount: number | null
  customerId: number | null
}

const editForm = reactive<EditForm>({
  orderId: '',
  status: 'OPEN',
  amount: null,
  customerId: null,
})

// 草稿按订单号隔离：关闭对话框后未提交的修改仍可恢复。
const editDraftKey = computed(() =>
  editForm.orderId ? formDraftKey('order-edit', String(editForm.orderId)) : '',
)
const { restore: restoreEditDraft, clear: clearEditDraft } = useFormDraft(editDraftKey, editForm, {
  pick: ['status', 'amount', 'customerId'],
  enabled: () => editVisible.value && editDraftReady.value,
})

const editRules = computed(() => ({
  status: [{ required: true, message: t('orders.statusRequired'), trigger: 'change' }],
  amount: [{ required: true, message: t('orders.amountRequired'), trigger: 'blur' }],
  customerId: [{ required: true, message: t('orders.customerRequired'), trigger: 'blur' }],
}))

const STATUS_OPTIONS = DICTS.ORDER_STATUS.map((item) => item.value)

function statusLabel(status: string): string {
  if (!status) return '-'
  const key = `orders.statusValue.${status}`
  return te(key) ? t(key) : status
}

function toNumberOrNull(value: unknown): number | null {
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function open(row: Order): void {
  editDraftReady.value = false
  editForm.orderId = row?.orderId ?? ''
  editForm.status = row?.status || 'OPEN'
  editForm.amount = toNumberOrNull(row?.amount)
  editForm.customerId = toNumberOrNull(row?.customerId)
  editVisible.value = true
  nextTick(() => {
    restoreEditDraft()
    editDraftReady.value = true
    editFormRef.value?.clearValidate()
  })
}

/** 对话框内回车保存；多行输入保持换行。 */
function handleFormEnter(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null
  if (target?.tagName === 'TEXTAREA') return
  void handleEditSave()
}

async function handleEditSave(): Promise<void> {
  if (editSaving.value || !editFormRef.value) return
  const valid = await editFormRef.value.validate().catch(() => false)
  if (!valid) {
    shake(editFormRef.value)
    focusFirstError(editFormRef.value)
    return
  }

  editSaving.value = true
  try {
    await updateOrder(session.serverId, editForm.orderId, {
      status: editForm.status,
      amount: editForm.amount,
      customerId: editForm.customerId,
    })
    ElMessage.success(t('orders.updateSuccess'))
    clearEditDraft()
    editVisible.value = false
    emit('saved')
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    editSaving.value = false
  }
}

defineExpose({ open })
</script>

<template>
  <el-dialog v-model="editVisible" :title="t('orders.editTitle')" width="480px">
    <el-form
      ref="editFormRef"
      :model="editForm"
      :rules="editRules"
      :validate-on-rule-change="false"
      label-position="top"
      @submit.prevent="handleEditSave"
      @keydown.enter="handleFormEnter"
    >
      <el-form-item :label="t('orders.orderId')">
        <el-input :model-value="String(editForm.orderId)" disabled />
      </el-form-item>
      <el-form-item :label="t('orders.status')" prop="status">
        <el-select v-model="editForm.status" class="full-width">
          <el-option
            v-for="status in STATUS_OPTIONS"
            :key="status"
            :label="statusLabel(status)"
            :value="status"
          />
        </el-select>
      </el-form-item>
      <el-form-item :label="t('orders.amount')" prop="amount">
        <el-input-number
          v-model="editForm.amount"
          :min="0"
          :precision="2"
          :step="1"
          controls-position="right"
          class="full-width"
        />
      </el-form-item>
      <el-form-item :label="t('orders.customerId')" prop="customerId">
        <el-input-number
          v-model="editForm.customerId"
          :min="0"
          :precision="0"
          :step="1"
          controls-position="right"
          class="full-width"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button :disabled="editSaving" @click="editVisible = false">
        {{ t('common.cancel') }}
      </el-button>
      <el-button type="primary" :loading="editSaving" @click="handleEditSave">
        {{ t('orders.save') }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.full-width {
  width: 100%;
}
</style>
