import type { AxiosRequestConfig, AxiosResponse } from 'axios'
import type { components } from '@api-generated'
import http from './http'
import { unwrap } from './unwrap'

type Schemas = components['schemas']
/** 订单记录：使用生成的 Order 类型。 */
export type Order = Schemas['Order']
export type OrderHistory = Schemas['OrderHistory']
export type OrderAttachment = Schemas['OrderAttachment']

/** 查询筛选项：只把有值的键发送给后端。 */
export type FilterParams = Record<string, string | number | boolean | null | undefined>

/** IBM i 系统信息（GET .../ibmi/system）。 */
export interface SystemInfo {
  serverId?: string
  databaseProduct?: string
  databaseVersion?: string
  driver?: string
  driverVersion?: string
}

/**
 * 动态表查询结果。
 *
 * 注意：生成的 PageResult.rows 是 Record<string, never>[][]，
 * 但运行时每个单元格可以是任意值，这里以运行时结构为准用 unknown[][]。
 */
export interface TableData {
  columns: string[]
  rows: unknown[][]
  page: number
  size: number
  total: number
}

/** 统一后的分页结构（page 从 0 开始）。 */
export interface RecordPage<T = Record<string, unknown>> {
  records: T[]
  total: number
  page: number
  size: number
}

/** keyset 游标分页。 */
export interface CursorPage<T = Record<string, unknown>> {
  records: T[]
  size: number
  hasMore: boolean
  nextCursor: string
}

/** 订单导入结果：errors 为失败行 [{ row, reason, values }]。 */
export interface OrderImportResult {
  total?: number
  imported?: number
  failed?: number
  errors?: Array<{ row?: number; reason?: string; values?: unknown[] }>
}

/**
 * 订单更新请求体。
 * amount / customerId 允许 null：编辑对话框在字段为空时会显式发送 null（与迁移前一致）。
 */
export interface OrderUpdatePayload {
  status?: string
  amount?: number | null
  customerId?: number | null
}

/**
 * 客户记录：契约里没有 Customer schema，按运行时行数据用宽松记录表示。
 */
export type CustomerRecord = Record<string, unknown>

const enc = (value: string): string => encodeURIComponent(value)

/**
 * IBM i 系统信息：GET /portal/servers/{serverId}/ibmi/system
 * -> { serverId, databaseProduct, databaseVersion, driver, driverVersion }
 * 接口不可用时由调用页面展示兜底提示，因此不弹全局错误消息。
 */
export function fetchSystemInfo(serverId: string): Promise<SystemInfo> {
  return http
    .get(`/servers/${enc(serverId)}/ibmi/system`, { skipErrorMessage: true })
    .then((res) => unwrap<SystemInfo>(res) || {})
}

/** 库列表：string[] */
export function fetchLibraries(
  serverId: string,
  config: AxiosRequestConfig = {},
): Promise<string[]> {
  return http
    .get(`/servers/${enc(serverId)}/ibmi/libraries`, config)
    .then((res) => toStringList(unwrap<unknown>(res)))
}

/** 指定库下的表列表：string[] */
export function fetchTables(
  serverId: string,
  library: string,
  config: AxiosRequestConfig = {},
): Promise<string[]> {
  return http
    .get(`/servers/${enc(serverId)}/ibmi/${enc(library)}/tables`, config)
    .then((res) => toStringList(unwrap<unknown>(res)))
}

/**
 * 通用查询：后端返回 PageResult
 * { columns: string[], rows: Object[][], page, size, totalElements }
 */
export function fetchTableData(
  serverId: string,
  library: string,
  table: string,
  page: number,
  size: number,
  config: AxiosRequestConfig = {},
): Promise<TableData> {
  return http
    .get(`/servers/${enc(serverId)}/${enc(library)}/${enc(table)}`, {
      params: { page, size },
      ...config,
    })
    .then((res) => {
      const data = (unwrap<Record<string, unknown>>(res) || {}) as Record<string, unknown>
      return {
        columns: Array.isArray(data.columns) ? (data.columns as string[]) : [],
        rows: Array.isArray(data.rows) ? (data.rows as unknown[][]) : [],
        page: toNumber(data.page, page),
        size: toNumber(data.size, size),
        total: toNumber(data.totalElements ?? data.total, 0),
      }
    })
}

/** 只把有值的筛选项转成查询参数，空值不发送，避免被后端当作有效条件。 */
function toFilterParams(filters: FilterParams | null | undefined): Record<string, string | number | boolean> {
  const params: Record<string, string | number | boolean> = {}
  for (const [key, value] of Object.entries(filters || {})) {
    if (value !== '' && value !== null && value !== undefined) params[key] = value
  }
  return params
}

/**
 * 订单（分页）：后端返回 MyBatis-Plus Page<Order>。
 * filters 支持 status / customerId / orderId / minAmount / maxAmount。
 */
export function fetchOrders(
  serverId: string,
  page: number,
  size: number,
  filters: FilterParams = {},
  config: AxiosRequestConfig = {},
): Promise<RecordPage<Order>> {
  const params = { page, size, ...toFilterParams(filters) }
  return http
    .get(`/servers/${enc(serverId)}/orders`, { params, ...config })
    .then((res) => toRecordPage<Order>(unwrap<unknown>(res), page, size))
}

/**
 * 订单（keyset 游标分页）：GET /portal/servers/{serverId}/orders/cursor。
 * afterOrderId 为空表示第一页；返回 { records, size, hasMore, nextCursor }。
 */
export function fetchOrdersCursor(
  serverId: string,
  size: number,
  afterOrderId: string | number | null | undefined,
  filters: FilterParams = {},
  config: AxiosRequestConfig = {},
): Promise<CursorPage<Order>> {
  const params: Record<string, string | number | boolean> = { size, ...toFilterParams(filters) }
  if (afterOrderId !== '' && afterOrderId !== null && afterOrderId !== undefined) {
    params.afterOrderId = afterOrderId
  }
  return http.get(`/servers/${enc(serverId)}/orders/cursor`, { params, ...config }).then((res) => {
    const data = (unwrap<Record<string, unknown>>(res) || {}) as Record<string, unknown>
    return {
      records: Array.isArray(data.content)
        ? (data.content as Order[])
        : Array.isArray(data.records)
          ? (data.records as Order[])
          : [],
      size: toNumber(data.size, size),
      hasMore: Boolean(data.hasMore),
      nextCursor: (data.nextCursor as string) ?? '',
    }
  })
}

/**
 * 导出订单 Excel：GET /portal/servers/{serverId}/orders/export。
 * 返回完整 Axios 响应（blob + 响应头），由调用方解析文件名并触发下载。
 */
export function exportOrders(
  serverId: string,
  filters: FilterParams = {},
): Promise<AxiosResponse<Blob>> {
  return http.get<AxiosResponse<Blob>>(`/servers/${enc(serverId)}/orders/export`, {
    params: toFilterParams(filters),
    responseType: 'blob',
  })
}

/**
 * 导入订单 Excel：POST /portal/servers/{serverId}/orders/import。
 * multipart/form-data，字段名 file；返回 { total, imported, failed, errors? }，
 * errors 为失败行 [{ row, reason, values }]，由页面导出 CSV。
 */
export function importOrders(serverId: string, file: File | Blob): Promise<OrderImportResult> {
  const formData = new FormData()
  formData.append('file', file)
  return http
    .post(`/servers/${enc(serverId)}/orders/import`, formData)
    .then((res) => unwrap<OrderImportResult>(res) || {})
}

/**
 * 下载导入模板：GET /portal/servers/{serverId}/orders/import-template。
 * 返回完整 Axios 响应（blob + 响应头），由调用方解析文件名并触发下载。
 */
export function fetchOrderImportTemplate(serverId: string): Promise<AxiosResponse<Blob>> {
  return http.get<AxiosResponse<Blob>>(`/servers/${enc(serverId)}/orders/import-template`, {
    responseType: 'blob',
  })
}

/** 订单编辑历史：GET /portal/servers/{serverId}/orders/{orderId}/history。 */
export function fetchOrderHistory(
  serverId: string,
  orderId: string | number,
  config: AxiosRequestConfig = {},
): Promise<OrderHistory[]> {
  return http
    .get(`/servers/${enc(serverId)}/orders/${enc(String(orderId))}/history`, {
      skipErrorMessage: true,
      ...config,
    })
    .then((res) => toList<OrderHistory>(unwrap<unknown>(res)))
}

/** 订单附件列表：GET /portal/servers/{serverId}/orders/{orderId}/attachments。 */
export function fetchOrderAttachments(
  serverId: string,
  orderId: string | number,
  config: AxiosRequestConfig = {},
): Promise<OrderAttachment[]> {
  return http
    .get(`/servers/${enc(serverId)}/orders/${enc(String(orderId))}/attachments`, {
      skipErrorMessage: true,
      ...config,
    })
    .then((res) => toList<OrderAttachment>(unwrap<unknown>(res)))
}

/** 上传附件：POST .../attachments，multipart/form-data，字段名 file。 */
export function uploadOrderAttachment(
  serverId: string,
  orderId: string | number,
  file: File | Blob,
): Promise<OrderAttachment | undefined> {
  const formData = new FormData()
  formData.append('file', file)
  return http
    .post(`/servers/${enc(serverId)}/orders/${enc(String(orderId))}/attachments`, formData)
    .then((res) => unwrap<OrderAttachment>(res))
}

/** 下载附件：GET .../attachments/{attId}，返回完整 blob 响应。 */
export function downloadOrderAttachment(
  serverId: string,
  orderId: string | number,
  attachmentId: string,
): Promise<AxiosResponse<Blob>> {
  return http.get<AxiosResponse<Blob>>(
    `/servers/${enc(serverId)}/orders/${enc(String(orderId))}/attachments/${enc(attachmentId)}`,
    { responseType: 'blob' },
  )
}

/** 删除附件：DELETE .../attachments/{attId}。 */
export function deleteOrderAttachment(
  serverId: string,
  orderId: string | number,
  attachmentId: string,
): Promise<unknown> {
  return http.delete(
    `/servers/${enc(serverId)}/orders/${enc(String(orderId))}/attachments/${enc(attachmentId)}`,
  )
}

/** 删除订单：DELETE /portal/servers/{serverId}/orders/{orderId}（BFF 已实现）。 */
export function deleteOrder(serverId: string, orderId: string | number): Promise<unknown> {
  return http.delete(`/servers/${enc(serverId)}/orders/${enc(String(orderId))}`)
}

/** 批量删除订单：POST /portal/servers/{serverId}/orders/batch-delete，body { ids }。 */
export function batchDeleteOrders(
  serverId: string,
  ids: Array<string | number>,
): Promise<unknown> {
  return http.post(`/servers/${enc(serverId)}/orders/batch-delete`, { ids })
}

/** 更新订单：PUT /portal/servers/{serverId}/orders/{orderId}，body { status?, amount?, customerId? }。 */
export function updateOrder(
  serverId: string,
  orderId: string | number,
  payload: OrderUpdatePayload,
): Promise<unknown> {
  return http.put(`/servers/${enc(serverId)}/orders/${enc(String(orderId))}`, payload)
}

/** 客户（分页）：后端返回 MyBatis-Plus Page<Customer> */
export function fetchCustomers(
  serverId: string,
  page: number,
  size: number,
): Promise<RecordPage<CustomerRecord>> {
  return http
    .get(`/servers/${enc(serverId)}/customers`, { params: { page, size } })
    .then((res) => toRecordPage<CustomerRecord>(unwrap<unknown>(res), page, size))
}

function toStringList(data: unknown): string[] {
  if (!Array.isArray(data)) return []
  return data
    .map((item) => {
      if (typeof item === 'string') return item
      const record = item as Record<string, string> | null | undefined
      return record?.name ?? record?.library ?? record?.table ?? ''
    })
    .filter(Boolean)
}

/** 后端列表可能是数组，也可能包在 { records } / { content } / { items } 等字段里。 */
function toList<T = unknown>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[]
  const record = data as Record<string, unknown> | null | undefined
  for (const key of ['records', 'content', 'items', 'list', 'rows', 'history', 'attachments']) {
    const value = record?.[key]
    if (Array.isArray(value)) return value as T[]
  }
  return []
}

function toRecordPage<T = unknown>(data: unknown, page: number, size: number): RecordPage<T> {
  const source = (data ?? {}) as Record<string, unknown>
  const records: T[] = Array.isArray(data)
    ? (data as T[])
    : Array.isArray(source.content)
      ? (source.content as T[])
      : Array.isArray(source.records)
        ? (source.records as T[])
        : []
  // 统一分页结构 page 从 0 开始；兼容旧的 MyBatis-Plus current（从 1 开始）。
  const zeroBased =
    source.page !== undefined
      ? toNumber(source.page, page)
      : Math.max(toNumber(source.current, page + 1) - 1, 0)
  return {
    records,
    total: toNumber(source.totalElements ?? source.total, records.length),
    page: Math.max(zeroBased, 0),
    size: toNumber(source.size, size),
  }
}

function toNumber(value: unknown, fallback: number): number {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}
