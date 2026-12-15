<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Delete, Download, Paperclip, Refresh, Upload, View } from '@element-plus/icons-vue'
import {
  deleteOrderAttachment,
  downloadOrderAttachment,
  fetchOrderAttachments,
  uploadOrderAttachment,
} from '../../api/data'
import { useSessionStore } from '../../stores/session'
import { saveBlobResponse } from '../../utils/download'
import { formatNumber } from '../../utils/intl'
import type { DateTimeInput } from '../../utils/format'
import TimeText from '../TimeText.vue'
import { firstDefined, firstValue } from './dynamicRow'
import type { DynamicRow } from './dynamicRow'

// 订单附件：列表 / 上传 / 下载 / 预览 / 删除；orderId 变化时由父级调用 load()。
const props = defineProps<{ orderId: string | number }>()

const { t, locale } = useI18n()
const session = useSessionStore()

const attachments = ref<DynamicRow[]>([])
const attachmentsLoading = ref(false)
const attachmentError = ref('')
const attachmentUploading = ref(false)
const attachmentDownloadingId = ref('')
const attachmentDeletingId = ref('')
const attachmentPreviewVisible = ref(false)
const attachmentPreviewLoadingId = ref('')
const attachmentPreviewUrl = ref('')
const attachmentPreviewKind = ref('')
const attachmentPreviewName = ref('')

/** 404 / 501 视为后端未提供该能力，其余按加载失败提示。 */
function detailErrorText(error: unknown, unavailableKey: string, failedKey: string): string {
  const status = (error as { response?: { status?: number } } | null)?.response?.status
  return status === 404 || status === 501 ? t(unavailableKey) : t(failedKey)
}

async function load(): Promise<void> {
  const orderId = props.orderId
  if (orderId === '' || orderId === null || orderId === undefined) return
  attachmentsLoading.value = true
  attachmentError.value = ''
  try {
    const list = await fetchOrderAttachments(session.serverId, orderId)
    if (props.orderId !== orderId) return
    attachments.value = list
  } catch (error) {
    if (props.orderId !== orderId) return
    attachments.value = []
    attachmentError.value = detailErrorText(
      error,
      'orders.attachmentUnavailable',
      'orders.attachmentFailed',
    )
  } finally {
    if (props.orderId === orderId) attachmentsLoading.value = false
  }
}

/* ---- 附件字段展示：兼容常见的字段命名 ---- */
function attachmentId(row: DynamicRow): string {
  return String(firstDefined(row, ['id', 'attachmentId', 'attId', 'fileId']) ?? '')
}

function attachmentName(row: DynamicRow): string {
  return String(
    firstValue(row, ['fileName', 'filename', 'originalName', 'name']) ?? `#${attachmentId(row)}`,
  )
}

function attachmentSize(row: DynamicRow): string {
  const size = Number(firstDefined(row, ['size', 'fileSize']))
  if (!Number.isFinite(size)) return '-'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = size
  let index = 0
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024
    index += 1
  }
  return `${formatNumber(value, locale.value, { maximumFractionDigits: index ? 1 : 0 })} ${
    units[index]
  }`
}

function attachmentUploadedAt(row: DynamicRow): DateTimeInput {
  const value = firstValue(row, ['uploadedAt', 'createdAt', 'uploadTime'])
  return typeof value === 'string' || typeof value === 'number' || value instanceof Date
    ? value
    : ''
}

const IMAGE_NAME = /\.(png|jpe?g|gif|webp|bmp|svg)$/i

/** 可内联预览的附件类型：image/* 与 PDF，其余保持下载。 */
function attachmentKind(row: DynamicRow): string {
  const mime = String(
    firstValue(row, ['mimeType', 'contentType', 'fileType', 'type']) ?? '',
  ).toLowerCase()
  if (mime.startsWith('image/')) return 'image'
  if (mime === 'application/pdf') return 'pdf'
  const name = attachmentName(row)
  if (IMAGE_NAME.test(name)) return 'image'
  if (/\.pdf$/i.test(name)) return 'pdf'
  return ''
}

function imageMime(name: string): string {
  const ext = String(name).toLowerCase().split('.').pop() ?? ''
  const types: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    webp: 'image/webp',
    bmp: 'image/bmp',
    svg: 'image/svg+xml',
  }
  return types[ext] || 'image/png'
}

function revokeAttachmentPreview(): void {
  if (attachmentPreviewUrl.value) URL.revokeObjectURL(attachmentPreviewUrl.value)
  attachmentPreviewUrl.value = ''
}

/** 图片 / PDF 先用 blob 生成对象 URL 内联预览；其他类型直接下载。 */
async function handleAttachmentPreview(row: DynamicRow): Promise<void> {
  const id = attachmentId(row)
  const orderId = props.orderId
  const kind = attachmentKind(row)
  if (!id || orderId === '' || !kind) {
    await handleAttachmentDownload(row)
    return
  }

  attachmentPreviewLoadingId.value = String(id)
  try {
    const response = await downloadOrderAttachment(session.serverId, orderId, id)
    const data = response?.data instanceof Blob ? response.data : new Blob([response?.data])
    // 后端常以 octet-stream 返回，按预览类型补一个浏览器可识别的 MIME。
    const type =
      kind === 'pdf'
        ? 'application/pdf'
        : data.type?.startsWith('image/')
          ? data.type
          : imageMime(attachmentName(row))
    revokeAttachmentPreview()
    attachmentPreviewUrl.value = URL.createObjectURL(new Blob([data], { type }))
    attachmentPreviewKind.value = kind
    attachmentPreviewName.value = attachmentName(row)
    attachmentPreviewVisible.value = true
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    attachmentPreviewLoadingId.value = ''
  }
}

function openAttachmentPreviewWindow(): void {
  if (attachmentPreviewUrl.value) window.open(attachmentPreviewUrl.value, '_blank', 'noopener')
}

watch(attachmentPreviewVisible, (visible) => {
  if (!visible) revokeAttachmentPreview()
})
onBeforeUnmount(revokeAttachmentPreview)

async function handleAttachmentUpload(options: { file: File }): Promise<void> {
  const orderId = props.orderId
  if (orderId === '') return
  attachmentUploading.value = true
  try {
    await uploadOrderAttachment(session.serverId, orderId, options.file)
    ElMessage.success(t('orders.attachmentUploadSuccess'))
    await load()
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    attachmentUploading.value = false
  }
}

async function handleAttachmentDownload(row: DynamicRow): Promise<void> {
  const id = attachmentId(row)
  const orderId = props.orderId
  if (!id || orderId === '') return
  attachmentDownloadingId.value = String(id)
  try {
    const response = await downloadOrderAttachment(session.serverId, orderId, id)
    saveBlobResponse(response, attachmentName(row))
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    attachmentDownloadingId.value = ''
  }
}

async function handleAttachmentDelete(row: DynamicRow): Promise<void> {
  const id = attachmentId(row)
  const orderId = props.orderId
  if (!id || orderId === '') return
  try {
    await ElMessageBox.confirm(
      t('orders.attachmentDeleteConfirm', { name: attachmentName(row) }),
      t('orders.attachmentDeleteTitle'),
      {
        type: 'warning',
        confirmButtonText: t('common.delete'),
        cancelButtonText: t('common.cancel'),
      },
    )
  } catch {
    return
  }
  attachmentDeletingId.value = String(id)
  try {
    await deleteOrderAttachment(session.serverId, orderId, id)
    ElMessage.success(t('orders.attachmentDeleteSuccess'))
    await load()
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    attachmentDeletingId.value = ''
  }
}

defineExpose({ load })
</script>

<template>
  <div class="detail-section">
    <div class="attachment-toolbar">
      <el-upload
        :show-file-list="false"
        :disabled="attachmentUploading"
        :http-request="handleAttachmentUpload"
      >
        <el-button
          size="small"
          plain
          :icon="Upload"
          :loading="attachmentUploading"
          :disabled="attachmentUploading"
        >
          {{ t('orders.uploadAttachment') }}
        </el-button>
      </el-upload>
      <el-button size="small" plain :icon="Refresh" :loading="attachmentsLoading" @click="load">
        {{ t('common.refresh') }}
      </el-button>
    </div>

    <el-alert
      v-if="attachmentError"
      type="warning"
      :closable="false"
      show-icon
      :title="attachmentError"
    />

    <el-table
      v-else
      v-loading="attachmentsLoading"
      :data="attachments"
      size="small"
      border
      class="attachment-table"
    >
      <el-table-column :label="t('orders.attachmentName')" min-width="150">
        <template #default="{ row }">
          <span class="attachment-name">
            <el-icon><Paperclip /></el-icon>
            <span class="attachment-name__text">{{ attachmentName(row) }}</span>
          </span>
        </template>
      </el-table-column>
      <el-table-column :label="t('orders.attachmentSize')" width="90">
        <template #default="{ row }">{{ attachmentSize(row) }}</template>
      </el-table-column>
      <el-table-column :label="t('orders.attachmentUploadedAt')" width="150">
        <template #default="{ row }">
          <TimeText :value="attachmentUploadedAt(row)" />
        </template>
      </el-table-column>
      <el-table-column :label="t('orders.actions')" width="150" align="right">
        <template #default="{ row }">
          <el-button
            v-if="attachmentKind(row)"
            link
            type="primary"
            :icon="View"
            :aria-label="`${t('orders.previewAttachment')} ${attachmentName(row)}`"
            :loading="attachmentPreviewLoadingId === String(attachmentId(row))"
            @click="handleAttachmentPreview(row)"
          />
          <el-button
            link
            type="primary"
            :icon="Download"
            :aria-label="`${t('orders.downloadAttachment')} ${attachmentName(row)}`"
            :loading="attachmentDownloadingId === String(attachmentId(row))"
            @click="handleAttachmentDownload(row)"
          />
          <el-button
            link
            type="danger"
            :icon="Delete"
            :aria-label="`${t('orders.deleteAttachment')} ${attachmentName(row)}`"
            :loading="attachmentDeletingId === String(attachmentId(row))"
            @click="handleAttachmentDelete(row)"
          />
        </template>
      </el-table-column>
      <template #empty>
        <el-empty :description="t('orders.attachmentEmpty')" :image-size="40" />
      </template>
    </el-table>

    <!-- 附件预览：图片内联展示，PDF 用 iframe；其他类型仍走下载 -->
    <el-dialog
      v-model="attachmentPreviewVisible"
      :title="attachmentPreviewName"
      width="min(900px, 94vw)"
      destroy-on-close
    >
      <div class="attachment-preview">
        <img
          v-if="attachmentPreviewKind === 'image'"
          :src="attachmentPreviewUrl"
          :alt="attachmentPreviewName"
          class="attachment-preview__image"
        />
        <iframe
          v-else-if="attachmentPreviewKind === 'pdf'"
          :src="attachmentPreviewUrl"
          :title="attachmentPreviewName"
          class="attachment-preview__frame"
        />
      </div>
      <template #footer>
        <el-button @click="openAttachmentPreviewWindow">
          {{ t('orders.openInNewWindow') }}
        </el-button>
        <el-button type="primary" @click="attachmentPreviewVisible = false">
          {{ t('common.close') }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.detail-section {
  min-height: 48px;
}

.attachment-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.attachment-table {
  width: 100%;
}

.attachment-name {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.attachment-name__text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attachment-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 320px;
  max-height: 70vh;
  overflow: auto;
}

.attachment-preview__image {
  max-width: 100%;
  max-height: 70vh;
  object-fit: contain;
}

.attachment-preview__frame {
  width: 100%;
  height: 70vh;
  border: 0;
}
</style>
