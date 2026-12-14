<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'

// 组件名与路由 name 一致，keep-alive 的 include 才能命中缓存。
defineOptions({ name: 'access' })
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Refresh } from '@element-plus/icons-vue'
import {
  cancelAccessRequest,
  fetchAccessCatalog,
  fetchAccessGranted,
  fetchAccessRequests,
  submitAccessRequest,
} from '../api/access'

const { t, te } = useI18n()

/* ---------------- 可申请菜单 ---------------- */
const catalog = ref([])
const catalogLoading = ref(false)
const catalogError = ref(false)

/* ---------------- 已获得菜单 ---------------- */
const granted = ref([])
const grantedLoading = ref(false)
const grantedError = ref(false)

/* ---------------- 我的申请 ---------------- */
const requests = ref([])
const requestsLoading = ref(false)
const requestsError = ref(false)

/* ---------------- 申请 / 取消对话框 ---------------- */
const dialogVisible = ref(false)
const submitting = ref(false)
const formRef = ref()
const form = reactive({ menuKey: '', reason: '', requestType: 'GRANT' })

const isRevoke = computed(() => form.requestType === 'REVOKE')
const dialogTitle = computed(() =>
  isRevoke.value ? t('access.revokeDialogTitle') : t('access.dialogTitle'),
)
const reasonPlaceholder = computed(() =>
  isRevoke.value ? t('access.revokeReasonPlaceholder') : t('access.reasonPlaceholder'),
)

const rules = computed(() => ({
  reason: [
    { required: true, whitespace: true, message: t('access.reasonRequired'), trigger: 'blur' },
    { max: 500, message: t('access.reasonMaxLength'), trigger: 'blur' },
  ],
}))

const selectedMenu = computed(() => {
  const key = String(form.menuKey || '').toUpperCase()
  const items = [...catalog.value, ...granted.value]
  return items.find((item) => String(item.menuKey || '').toUpperCase() === key) || null
})
const selectedMenuTitle = computed(() => {
  const item = selectedMenu.value
  if (!item) return form.menuKey
  return translateTitle(item.titleKey) || item.menuKey
})

/** titleKey 有对应文案时翻译，缺失时按接口原样展示 key。 */
function translateTitle(titleKey) {
  if (!titleKey) return ''
  return te(titleKey) ? t(titleKey) : String(titleKey)
}

const menuTitleMap = computed(() => {
  const map = new Map()
  for (const item of [...catalog.value, ...granted.value]) {
    map.set(String(item.menuKey || '').toUpperCase(), translateTitle(item.titleKey))
  }
  return map
})

function menuTitleOf(menuKey) {
  return menuTitleMap.value.get(String(menuKey || '').toUpperCase()) || ''
}

function menuLabel(menuKey) {
  return menuTitleOf(menuKey) || menuKey || '-'
}

/** 同一菜单已有待审批申请时不再允许重复提交（后端同样会拒绝）。 */
function pendingRequest(menuKey) {
  const key = String(menuKey || '').toUpperCase()
  return (
    requests.value.find(
      (item) =>
        String(item.STATUS || '').toUpperCase() === 'PENDING' &&
        String(item.MENU_KEY || '').toUpperCase() === key,
    ) || null
  )
}

function hasPending(menuKey) {
  return Boolean(pendingRequest(menuKey))
}

function isPending(status) {
  return String(status || '').toUpperCase() === 'PENDING'
}

/* ---------------- 标签文案 / 语义类型 ---------------- */
function levelLabel(level) {
  const value = Number(level)
  if (value === 0) return t('access.levelValue.hidden')
  if (value === 1) return t('access.levelValue.locked')
  return t('access.levelValue.usable')
}

function levelTagType(level) {
  const value = Number(level)
  if (value === 0) return 'info'
  if (value === 1) return 'warning'
  return 'success'
}

function requestTypeCode(row) {
  return String(row?.REQUEST_TYPE || 'GRANT').toUpperCase()
}

function requestTypeLabel(row) {
  return requestTypeCode(row) === 'REVOKE'
    ? t('access.requestTypeValue.REVOKE')
    : t('access.requestTypeValue.GRANT')
}

function requestTypeTagType(row) {
  return requestTypeCode(row) === 'REVOKE' ? 'warning' : 'success'
}

function statusLabel(status) {
  switch (String(status || '').toUpperCase()) {
    case 'PENDING':
      return t('access.statusValue.PENDING')
    case 'APPROVED':
      return t('access.statusValue.APPROVED')
    case 'REJECTED':
      return t('access.statusValue.REJECTED')
    case 'CANCELLED':
      return t('access.statusValue.CANCELLED')
    default:
      return status || '-'
  }
}

function statusTagType(status) {
  switch (String(status || '').toUpperCase()) {
    case 'PENDING':
      return 'warning'
    case 'APPROVED':
      return 'success'
    case 'REJECTED':
      return 'danger'
    case 'CANCELLED':
      return 'info'
    default:
      return 'info'
  }
}

function formatDate(value) {
  if (!value) return '-'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
}

/* ---------------- 数据加载 ---------------- */
async function loadCatalog() {
  catalogLoading.value = true
  catalogError.value = false
  try {
    const data = await fetchAccessCatalog()
    catalog.value = Array.isArray(data) ? data : []
  } catch {
    catalogError.value = true
    catalog.value = []
  } finally {
    catalogLoading.value = false
  }
}

async function loadGranted() {
  grantedLoading.value = true
  grantedError.value = false
  try {
    const data = await fetchAccessGranted()
    granted.value = Array.isArray(data) ? data : []
  } catch {
    grantedError.value = true
    granted.value = []
  } finally {
    grantedLoading.value = false
  }
}

async function loadRequests() {
  requestsLoading.value = true
  requestsError.value = false
  try {
    const data = await fetchAccessRequests()
    requests.value = Array.isArray(data) ? data : []
  } catch {
    requestsError.value = true
    requests.value = []
  } finally {
    requestsLoading.value = false
  }
}

/** 申请 / 撤回成功后统一刷新三个列表。 */
async function refreshAll() {
  await Promise.all([loadCatalog(), loadGranted(), loadRequests()])
}

/* ---------------- 申请 / 取消 ---------------- */
function openDialog(row, requestType) {
  form.menuKey = row.menuKey
  form.reason = ''
  form.requestType = requestType
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
}

async function handleSubmit() {
  if (!formRef.value) return
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return

  submitting.value = true
  try {
    await submitAccessRequest({
      menuKey: form.menuKey,
      reason: form.reason.trim(),
      requestType: form.requestType,
    })
    ElMessage.success(
      isRevoke.value ? t('access.revokeSubmitSuccess') : t('access.submitSuccess'),
    )
    dialogVisible.value = false
    await refreshAll()
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    submitting.value = false
  }
}

/* ---------------- 撤回 ---------------- */
const cancelingId = ref('')

async function handleCancel(row) {
  try {
    await ElMessageBox.confirm(t('access.withdrawConfirm'), t('access.withdrawTitle'), {
      type: 'warning',
      confirmButtonText: t('access.withdraw'),
      cancelButtonText: t('common.cancel'),
    })
  } catch {
    return
  }

  cancelingId.value = String(row.ID || '')
  try {
    await cancelAccessRequest(row.ID)
    ElMessage.success(t('access.withdrawSuccess'))
    await refreshAll()
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    cancelingId.value = ''
  }
}

onMounted(() => {
  loadCatalog()
  loadGranted()
  loadRequests()
})
</script>

<template>
  <div class="page-container">
    <!-- 可申请菜单 -->
    <el-card shadow="never" class="mb16">
      <template #header>
        <div class="card-header">
          <span>{{ t('access.catalogTitle') }}</span>
          <el-button
            plain
            :icon="Refresh"
            size="small"
            :loading="catalogLoading"
            @click="loadCatalog"
          >
            {{ t('common.refresh') }}
          </el-button>
        </div>
      </template>

      <el-alert
        v-if="catalogError"
        type="error"
        :title="t('access.catalogLoadFailed')"
        show-icon
        :closable="false"
        class="mb16"
      >
        <el-button link type="primary" @click="loadCatalog">
          {{ t('common.reload') }}
        </el-button>
      </el-alert>

      <el-table v-loading="catalogLoading" :data="catalog" border stripe>
        <el-table-column prop="menuKey" :label="t('access.menuKey')" min-width="140" />
        <el-table-column :label="t('access.menuName')" min-width="180">
          <template #default="{ row }">{{ translateTitle(row.titleKey) || row.menuKey }}</template>
        </el-table-column>
        <el-table-column :label="t('access.path')" min-width="160">
          <template #default="{ row }">{{ row.path || '-' }}</template>
        </el-table-column>
        <el-table-column :label="t('access.level')" width="130">
          <template #default="{ row }">
            <el-tag :type="levelTagType(row.level)" size="small">
              {{ levelLabel(row.level) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="t('access.action')" width="120" align="right">
          <template #default="{ row }">
            <div class="row-actions">
              <el-tag v-if="hasPending(row.menuKey)" type="warning" size="small">
                {{ t('access.pending') }}
              </el-tag>
              <el-button
                v-else-if="Number(row.level) <= 1"
                link
                type="primary"
                @click="openDialog(row, 'GRANT')"
              >
                {{ t('access.apply') }}
              </el-button>
              <span v-else class="text-muted">-</span>
            </div>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty :description="t('access.catalogEmpty')" :image-size="64" />
        </template>
      </el-table>
    </el-card>

    <!-- 已获得菜单 -->
    <el-card shadow="never" class="mb16">
      <template #header>
        <div class="card-header">
          <span>{{ t('access.grantedTitle') }}</span>
          <el-button
            plain
            :icon="Refresh"
            size="small"
            :loading="grantedLoading"
            @click="loadGranted"
          >
            {{ t('common.refresh') }}
          </el-button>
        </div>
      </template>

      <el-alert
        v-if="grantedError"
        type="error"
        :title="t('access.grantedLoadFailed')"
        show-icon
        :closable="false"
        class="mb16"
      >
        <el-button link type="primary" @click="loadGranted">
          {{ t('common.reload') }}
        </el-button>
      </el-alert>

      <el-table v-loading="grantedLoading" :data="granted" border stripe>
        <el-table-column prop="menuKey" :label="t('access.menuKey')" min-width="140" />
        <el-table-column :label="t('access.menuName')" min-width="180">
          <template #default="{ row }">{{ translateTitle(row.titleKey) || row.menuKey }}</template>
        </el-table-column>
        <el-table-column :label="t('access.path')" min-width="160">
          <template #default="{ row }">{{ row.path || '-' }}</template>
        </el-table-column>
        <el-table-column :label="t('access.action')" width="120" align="right">
          <template #default="{ row }">
            <div class="row-actions">
              <el-tag v-if="hasPending(row.menuKey)" type="warning" size="small">
                {{ t('access.pending') }}
              </el-tag>
              <el-button v-else link type="primary" @click="openDialog(row, 'REVOKE')">
                {{ t('access.revokeApply') }}
              </el-button>
            </div>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty :description="t('access.grantedEmpty')" :image-size="64" />
        </template>
      </el-table>
    </el-card>

    <!-- 我的申请 -->
    <el-card shadow="never">
      <template #header>
        <div class="card-header">
          <span>{{ t('access.myRequestsTitle') }}</span>
          <el-button
            plain
            :icon="Refresh"
            size="small"
            :loading="requestsLoading"
            @click="loadRequests"
          >
            {{ t('common.refresh') }}
          </el-button>
        </div>
      </template>

      <el-alert
        v-if="requestsError"
        type="error"
        :title="t('access.requestsLoadFailed')"
        show-icon
        :closable="false"
        class="mb16"
      >
        <el-button link type="primary" @click="loadRequests">
          {{ t('common.reload') }}
        </el-button>
      </el-alert>

      <el-table v-loading="requestsLoading" :data="requests" border stripe>
        <el-table-column :label="t('access.menuName')" min-width="180">
          <template #default="{ row }">
            <div class="cell-main">{{ menuLabel(row.MENU_KEY) }}</div>
            <div v-if="menuTitleOf(row.MENU_KEY)" class="cell-sub">{{ row.MENU_KEY }}</div>
          </template>
        </el-table-column>
        <el-table-column :label="t('access.requestType')" width="100">
          <template #default="{ row }">
            <el-tag :type="requestTypeTagType(row)" size="small" effect="plain">
              {{ requestTypeLabel(row) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="t('access.status')" width="110">
          <template #default="{ row }">
            <el-tag :type="statusTagType(row.STATUS)" size="small">
              {{ statusLabel(row.STATUS) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column
          prop="REASON"
          :label="t('access.reason')"
          min-width="220"
          show-overflow-tooltip
        />
        <el-table-column :label="t('access.createdAt')" width="180">
          <template #default="{ row }">{{ formatDate(row.CREATED_AT) }}</template>
        </el-table-column>
        <el-table-column :label="t('access.approveNote')" min-width="200" show-overflow-tooltip>
          <template #default="{ row }">{{ row.APPROVE_NOTE || '-' }}</template>
        </el-table-column>
        <el-table-column :label="t('access.action')" width="120" align="right">
          <template #default="{ row }">
            <div class="row-actions">
              <el-button
                v-if="isPending(row.STATUS)"
                link
                type="warning"
                :loading="cancelingId === String(row.ID || '')"
                @click="handleCancel(row)"
              >
                {{ t('access.withdraw') }}
              </el-button>
              <span v-else class="text-muted">-</span>
            </div>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty :description="t('access.requestsEmpty')" :image-size="64" />
        </template>
      </el-table>
    </el-card>

    <!-- 申请 / 取消对话框 -->
    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="520px">
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-position="top"
        @submit.prevent="handleSubmit"
      >
        <el-form-item :label="t('access.selectedMenu')">
          <div class="selected-menu">
            <div class="selected-menu__title">{{ selectedMenuTitle }}</div>
            <div class="selected-menu__meta">
              <span>{{ form.menuKey }}</span>
              <span v-if="selectedMenu?.path" class="text-muted">{{ selectedMenu.path }}</span>
            </div>
          </div>
        </el-form-item>

        <el-form-item :label="t('access.reason')" prop="reason">
          <el-input
            v-model="form.reason"
            type="textarea"
            :rows="4"
            maxlength="500"
            show-word-limit
            :placeholder="reasonPlaceholder"
            :disabled="submitting"
          />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button :disabled="submitting" @click="dialogVisible = false">
          {{ t('common.cancel') }}
        </el-button>
        <el-button type="primary" :loading="submitting" @click="handleSubmit">
          {{ t('access.submit') }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.row-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.row-actions :deep(.el-button) {
  margin-left: 0;
}

.cell-main {
  line-height: 1.4;
}

.cell-sub {
  margin-top: 2px;
  color: var(--app-text-muted);
  font-size: var(--app-font-xs);
}

.selected-menu {
  line-height: 1.6;
}

.selected-menu__title {
  font-weight: 600;
}

.selected-menu__meta {
  display: flex;
  gap: 8px;
  font-size: var(--app-font-xs);
  color: var(--app-text-secondary);
}
</style>
