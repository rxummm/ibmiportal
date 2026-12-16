<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'

// 组件名与路由 name 一致，keep-alive 的 include 才能命中缓存。
defineOptions({ name: 'access' })
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { InfoFilled, Refresh } from '@element-plus/icons-vue'
import {
  cancelAccessRequest,
  fetchAccessCatalog,
  fetchAccessGranted,
  fetchAccessRequests,
  submitAccessRequest,
} from '../api/access'
import type { AccessCatalogItem, AccessGrantedItem, AccessRequestRow } from '../api/access'
import DataTable from '../components/DataTable.vue'
import EmptyState from '../components/EmptyState.vue'
import RxSkeleton from '../components/RxSkeleton.vue'
import StatusTag from '../components/StatusTag.vue'
import TableDensitySelect from '../components/TableDensitySelect.vue'
import TimeText from '../components/TimeText.vue'
import { dictMap } from '../constants/dict'
import { useTablePage } from '../composables/useTablePage'
import { useTablePreferences } from '../composables/useTablePreferences'
import { formDraftKey, useFormDraft } from '../composables/useFormDraft'
import { focusFirstError } from '../utils/form'
import { useFormFeedback } from '../composables/useFormFeedback'

const { t, te } = useI18n()
const router = useRouter()
const { shake } = useFormFeedback()

/* ---------------- 可申请菜单 ---------------- */
const catalog = ref<AccessCatalogItem[]>([])
const catalogLoading = ref(false)
const catalogError = ref(false)

/* ---------------- 已获得菜单 ---------------- */
const granted = ref<AccessGrantedItem[]>([])
const grantedLoading = ref(false)
const grantedError = ref(false)

/* ---------------- 我的申请 ---------------- */
const requests = ref<AccessRequestRow[]>([])
const requestsError = ref(false)
// 申请列表由后端一次性返回，前端分页展示；页码从 0 开始。
const {
  page: requestsPage,
  size: requestsSize,
  total: requestsTotal,
  loading: requestsLoading,
  handlePageChange: handleRequestsPageChange,
  handleSizeChange: handleRequestsSizeChange,
  resetPage: resetRequestsPage,
} = useTablePage()

const pagedRequests = computed(() => {
  const start = requestsPage.value * requestsSize.value
  return requests.value.slice(start, start + requestsSize.value)
})

const requestStatusMap = dictMap('REQUEST_STATUS')
const requestTypeMap = dictMap('REQUEST_TYPE')

/* ---------------- 表格偏好（行密度 / 列宽） ---------------- */
// density 是全局共享 ref，所有表格的切换控件保持同步。
const {
  density,
  columnWidth: catalogColumnWidth,
  handleHeaderDragend: handleCatalogHeaderDragend,
} = useTablePreferences('access.catalog')
const { columnWidth: grantedColumnWidth, handleHeaderDragend: handleGrantedHeaderDragend } =
  useTablePreferences('access.granted')

const noAcl = computed(() => !catalog.value.length && !granted.value.length)

function handleCatalogEmptyAction() {
  if (noAcl.value) router.push('/')
  else loadCatalog()
}

const requestColumns = computed(() => [
  { key: 'MENU_KEY', label: t('access.menuName'), minWidth: 180, showOverflowTooltip: false },
  { key: 'REQUEST_TYPE', label: t('access.requestType'), width: 100 },
  { key: 'STATUS', label: t('access.status'), width: 110 },
  { key: 'PROGRESS', label: t('access.progress'), minWidth: 320, showOverflowTooltip: false },
  { key: 'REASON', label: t('access.reason'), minWidth: 220 },
  { key: 'CREATED_AT', label: t('access.createdAt'), width: 180 },
  { key: 'APPROVE_NOTE', label: t('access.approveNote'), minWidth: 200 },
  {
    key: 'actions',
    label: t('access.action'),
    width: 120,
    align: 'right',
    showOverflowTooltip: false,
  },
])

/* ---------------- 申请 / 取消对话框 ---------------- */
const dialogVisible = ref(false)
const submitting = ref(false)
const draftReady = ref(false)
const formRef = ref()
const form = reactive({ menuKey: '', reason: '', requestType: 'GRANT' })

// 草稿按「申请类型 + 菜单」隔离，取消对话框后重新打开仍能恢复原因。
const accessDraftKey = computed(() =>
  form.menuKey ? formDraftKey(`access-${form.requestType}`, String(form.menuKey)) : '',
)
const { restore: restoreAccessDraft, clear: clearAccessDraft } = useFormDraft(
  accessDraftKey,
  form,
  {
    pick: ['reason'],
    enabled: () => dialogVisible.value && draftReady.value,
  },
)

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
function translateTitle(titleKey: string | null | undefined) {
  if (!titleKey) return ''
  return te(titleKey) ? t(titleKey) : String(titleKey)
}

const menuTitleMap = computed(() => {
  const map = new Map<string, string>()
  for (const item of [...catalog.value, ...granted.value]) {
    map.set(String(item.menuKey || '').toUpperCase(), translateTitle(item.titleKey))
  }
  return map
})

function menuTitleOf(menuKey: unknown) {
  return menuTitleMap.value.get(String(menuKey || '').toUpperCase()) || ''
}

function menuLabel(menuKey: unknown) {
  return menuTitleOf(menuKey) || String(menuKey || '-')
}

/** 同一菜单已有待审批申请时不再允许重复提交（后端同样会拒绝）。 */
function pendingRequest(menuKey: unknown) {
  const key = String(menuKey || '').toUpperCase()
  return (
    requests.value.find(
      (item) =>
        String(item.STATUS || '').toUpperCase() === 'PENDING' &&
        String(item.MENU_KEY || '').toUpperCase() === key,
    ) || null
  )
}

function hasPending(menuKey: unknown) {
  return Boolean(pendingRequest(menuKey))
}

function isPending(status: unknown) {
  return String(status || '').toUpperCase() === 'PENDING'
}

/* ---------------- 申请进度（提交 → 审批 → 生效/拒绝） ---------------- */
function normalizedStatus(status: unknown) {
  return String(status || '').toUpperCase()
}

/** el-steps 的 active：PENDING 停在审批，REJECTED 停在结果，APPROVED 全部完成。 */
function requestStepActive(status: unknown) {
  const value = normalizedStatus(status)
  if (value === 'APPROVED') return 3
  if (value === 'REJECTED') return 2
  return 1
}

function requestStepStatus(status: unknown) {
  const value = normalizedStatus(status)
  if (value === 'REJECTED') return 'error'
  if (value === 'CANCELLED') return 'wait'
  if (value === 'APPROVED') return 'success'
  return 'process'
}

function requestOutcomeLabel(status: unknown) {
  const value = normalizedStatus(status)
  if (value === 'APPROVED') return t('access.stepApproved')
  if (value === 'REJECTED') return t('access.stepRejected')
  if (value === 'CANCELLED') return t('access.stepCancelled')
  return t('access.stepPending')
}

/* ---------------- 标签文案 / 语义类型 ---------------- */
function levelLabel(level: unknown) {
  const value = Number(level)
  if (value === 0) return t('access.levelValue.hidden')
  if (value === 1) return t('access.levelValue.locked')
  return t('access.levelValue.usable')
}

function levelTagType(level: unknown) {
  const value = Number(level)
  if (value === 0) return 'info'
  if (value === 1) return 'warning'
  return 'success'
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
    requestsTotal.value = requests.value.length
    // 撤回后当前页可能越界，回到第一页避免出现空白页。
    if (requestsPage.value > 0 && requestsPage.value * requestsSize.value >= requestsTotal.value) {
      resetRequestsPage()
    }
    requestsLoading.value = false
  }
}

/** 申请 / 撤回成功后统一刷新三个列表。 */
async function refreshAll() {
  await Promise.all([loadCatalog(), loadGranted(), loadRequests()])
}

/* ---------------- 申请 / 取消 ---------------- */
function openDialog(row: { menuKey: string }, requestType: 'GRANT' | 'REVOKE') {
  draftReady.value = false
  form.menuKey = row.menuKey
  form.reason = ''
  form.requestType = requestType
  dialogVisible.value = true
  nextTick(() => {
    restoreAccessDraft()
    draftReady.value = true
    formRef.value?.clearValidate()
  })
}

/** 对话框内回车提交；多行备注里的回车保持换行。 */
function handleFormEnter(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  if (target?.tagName === 'TEXTAREA') return
  void handleSubmit()
}

async function handleSubmit() {
  if (submitting.value || !formRef.value) return
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) {
    // 校验失败时抖动提示并把焦点移到第一个错误字段，键盘用户不必自己找。
    shake(formRef.value)
    focusFirstError(formRef.value)
    return
  }

  submitting.value = true
  try {
    await submitAccessRequest({
      menuKey: form.menuKey,
      reason: form.reason.trim(),
      requestType: form.requestType as 'GRANT' | 'REVOKE',
    })
    ElMessage.success(isRevoke.value ? t('access.revokeSubmitSuccess') : t('access.submitSuccess'))
    clearAccessDraft()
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

async function handleCancel(row: AccessRequestRow) {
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
    await cancelAccessRequest(row.ID as string | number)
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
    <el-card shadow="never" class="mb-3">
      <template #header>
        <div class="card-header">
          <span>{{ t('access.catalogTitle') }}</span>
          <div class="toolbar">
            <TableDensitySelect v-model="density" />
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
        </div>
      </template>

      <el-alert
        v-if="catalogError"
        type="error"
        :title="t('access.catalogLoadFailed')"
        show-icon
        :closable="false"
        class="mb-3"
      >
        <el-button link type="primary" @click="loadCatalog">
          {{ t('common.reload') }}
        </el-button>
      </el-alert>

      <RxSkeleton :loading="catalogLoading && !catalog.length" :rows="5">
        <el-table
          v-loading="catalogLoading"
          :data="catalog"
          :size="density"
          border
          stripe
          @header-dragend="handleCatalogHeaderDragend"
        >
          <el-table-column
            prop="menuKey"
            :label="t('access.menuKey')"
            :width="catalogColumnWidth('menuKey')"
            :min-width="catalogColumnWidth('menuKey') ? undefined : 140"
          />
          <el-table-column
            prop="menuName"
            :label="t('access.menuName')"
            :width="catalogColumnWidth('menuName')"
            :min-width="catalogColumnWidth('menuName') ? undefined : 180"
          >
            <template #default="{ row }">{{
              translateTitle(row.titleKey) || row.menuKey
            }}</template>
          </el-table-column>
          <el-table-column
            prop="path"
            :label="t('access.path')"
            :width="catalogColumnWidth('path')"
            :min-width="catalogColumnWidth('path') ? undefined : 160"
          >
            <template #default="{ row }">{{ row.path || '-' }}</template>
          </el-table-column>
          <el-table-column
            prop="level"
            :label="t('access.level')"
            :width="catalogColumnWidth('level', 130)"
          >
            <template #default="{ row }">
              <el-tag :type="levelTagType(row.level)" size="small">
                {{ levelLabel(row.level) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column
            prop="actions"
            :label="t('access.action')"
            :width="catalogColumnWidth('actions', 120)"
            align="right"
          >
            <template #default="{ row }">
              <div class="row-actions">
                <el-tag v-if="hasPending(row.menuKey)" type="warning" size="small">
                  {{ t('access.pending') }}
                </el-tag>
                <el-button
                  v-else-if="Number(row.level) <= 1"
                  link
                  type="primary"
                  :aria-label="`${t('access.apply')} ${translateTitle(row.titleKey) || row.menuKey}`"
                  @click="openDialog(row, 'GRANT')"
                >
                  {{ t('access.apply') }}
                </el-button>
                <span v-else class="text-muted">-</span>
              </div>
            </template>
          </el-table-column>
          <template #empty>
            <EmptyState
              :description="t('access.catalogEmptyHint')"
              :action-label="noAcl ? t('common.backToHome') : t('common.refresh')"
              @action="handleCatalogEmptyAction"
            />
          </template>
        </el-table>
      </RxSkeleton>
    </el-card>

    <!-- 已获得菜单 -->
    <el-card shadow="never" class="mb-3">
      <template #header>
        <div class="card-header">
          <span>{{ t('access.grantedTitle') }}</span>
          <div class="toolbar">
            <TableDensitySelect v-model="density" />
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
        </div>
      </template>

      <el-alert
        v-if="grantedError"
        type="error"
        :title="t('access.grantedLoadFailed')"
        show-icon
        :closable="false"
        class="mb-3"
      >
        <el-button link type="primary" @click="loadGranted">
          {{ t('common.reload') }}
        </el-button>
      </el-alert>

      <RxSkeleton :loading="grantedLoading && !granted.length" :rows="5">
        <el-table
          v-loading="grantedLoading"
          :data="granted"
          :size="density"
          border
          stripe
          @header-dragend="handleGrantedHeaderDragend"
        >
          <el-table-column
            prop="menuKey"
            :label="t('access.menuKey')"
            :width="grantedColumnWidth('menuKey')"
            :min-width="grantedColumnWidth('menuKey') ? undefined : 140"
          />
          <el-table-column
            prop="menuName"
            :label="t('access.menuName')"
            :width="grantedColumnWidth('menuName')"
            :min-width="grantedColumnWidth('menuName') ? undefined : 180"
          >
            <template #default="{ row }">{{
              translateTitle(row.titleKey) || row.menuKey
            }}</template>
          </el-table-column>
          <el-table-column
            prop="path"
            :label="t('access.path')"
            :width="grantedColumnWidth('path')"
            :min-width="grantedColumnWidth('path') ? undefined : 160"
          >
            <template #default="{ row }">{{ row.path || '-' }}</template>
          </el-table-column>
          <el-table-column
            prop="actions"
            :label="t('access.action')"
            :width="grantedColumnWidth('actions', 120)"
            align="right"
          >
            <template #default="{ row }">
              <div class="row-actions">
                <el-tag v-if="hasPending(row.menuKey)" type="warning" size="small">
                  {{ t('access.pending') }}
                </el-tag>
                <el-button
                  v-else
                  link
                  type="primary"
                  :aria-label="`${t('access.revokeApply')} ${translateTitle(row.titleKey) || row.menuKey}`"
                  @click="openDialog(row, 'REVOKE')"
                >
                  {{ t('access.revokeApply') }}
                </el-button>
              </div>
            </template>
          </el-table-column>
          <template #empty>
            <EmptyState
              :description="t('access.grantedEmptyHint')"
              :action-label="t('common.refresh')"
              @action="loadGranted"
            />
          </template>
        </el-table>
      </RxSkeleton>
    </el-card>

    <!-- 我的申请 -->
    <RxSkeleton :loading="requestsLoading && !requests.length" :rows="5">
      <el-alert
        v-if="requestsError"
        type="error"
        :title="t('access.requestsLoadFailed')"
        show-icon
        :closable="false"
        class="mb-3"
      >
        <el-button link type="primary" @click="loadRequests">
          {{ t('common.reload') }}
        </el-button>
      </el-alert>

      <DataTable
        :title="t('access.myRequestsTitle')"
        :data="pagedRequests"
        :loading="requestsLoading"
        :total="requestsTotal"
        :page="requestsPage"
        :size="requestsSize"
        :columns="requestColumns"
        table-id="access.requests"
        @update:page="handleRequestsPageChange"
        @update:size="handleRequestsSizeChange"
      >
        <template #title-extra>
          <el-tooltip :content="t('access.requestsEmptyHint')" placement="top">
            <el-icon class="title-hint" role="img" :aria-label="t('access.requestsEmptyHint')">
              <InfoFilled />
            </el-icon>
          </el-tooltip>
        </template>

        <template #actions>
          <el-button
            plain
            :icon="Refresh"
            size="small"
            :loading="requestsLoading"
            @click="loadRequests"
          >
            {{ t('common.refresh') }}
          </el-button>
        </template>

        <template #empty>
          <EmptyState
            :description="t('access.requestsEmptyHint')"
            :action-label="t('common.refresh')"
            @action="loadRequests"
          />
        </template>

        <template #cell-MENU_KEY="{ row }">
          <div class="cell-main">{{ menuLabel(row.MENU_KEY) }}</div>
          <div v-if="menuTitleOf(row.MENU_KEY)" class="cell-sub">{{ row.MENU_KEY }}</div>
        </template>
        <template #cell-REQUEST_TYPE="{ value }">
          <StatusTag :value="value || 'GRANT'" :map="requestTypeMap" />
        </template>
        <template #cell-STATUS="{ value }">
          <StatusTag :value="value" :map="requestStatusMap" />
        </template>
        <template #cell-PROGRESS="{ row }">
          <el-steps
            :active="requestStepActive(row.STATUS)"
            :process-status="requestStepStatus(row.STATUS)"
            finish-status="success"
            simple
            class="request-steps"
          >
            <el-step :title="t('access.stepSubmitted')" />
            <el-step :title="t('access.stepReview')" />
            <el-step :title="requestOutcomeLabel(row.STATUS)" />
          </el-steps>
        </template>
        <template #cell-CREATED_AT="{ value }">
          <TimeText :value="value" />
        </template>
        <template #cell-APPROVE_NOTE="{ value }">{{ value || '-' }}</template>
        <template #cell-actions="{ row }">
          <div class="row-actions">
            <el-button
              v-if="isPending(row.STATUS)"
              link
              type="warning"
              :aria-label="`${t('access.withdraw')} ${menuLabel(row.MENU_KEY)}`"
              :loading="cancelingId === String(row.ID || '')"
              @click="handleCancel(row)"
            >
              {{ t('access.withdraw') }}
            </el-button>
            <span v-else class="text-muted">-</span>
          </div>
        </template>
      </DataTable>
    </RxSkeleton>

    <!-- 申请 / 取消对话框 -->
    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="480px">
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        :validate-on-rule-change="false"
        label-position="top"
        @submit.prevent="handleSubmit"
        @keydown.enter="handleFormEnter"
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

.request-steps {
  min-width: 280px;
  background: transparent;
}

.title-hint {
  color: var(--app-text-muted);
  font-size: var(--app-font-sm);
  cursor: help;
}

.request-steps :deep(.el-step__title) {
  font-size: var(--app-font-xs);
}
</style>
