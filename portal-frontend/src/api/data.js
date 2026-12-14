import http from './http'
import { unwrap } from './unwrap'

const enc = (value) => encodeURIComponent(value)

/** 库列表：string[] */
export function fetchLibraries(serverId) {
  return http
    .get(`/servers/${enc(serverId)}/ibmi/libraries`)
    .then((res) => toStringList(unwrap(res)))
}

/** 指定库下的表列表：string[] */
export function fetchTables(serverId, library) {
  return http
    .get(`/servers/${enc(serverId)}/ibmi/${enc(library)}/tables`)
    .then((res) => toStringList(unwrap(res)))
}

/**
 * 通用查询：后端返回 PageResult
 * { columns: string[], rows: Object[][], page, size, totalElements }
 */
export function fetchTableData(serverId, library, table, page, size) {
  return http
    .get(`/servers/${enc(serverId)}/${enc(library)}/${enc(table)}`, { params: { page, size } })
    .then((res) => {
      const data = unwrap(res) || {}
      return {
        columns: Array.isArray(data.columns) ? data.columns : [],
        rows: Array.isArray(data.rows) ? data.rows : [],
        page: toNumber(data.page, page),
        size: toNumber(data.size, size),
        total: toNumber(data.totalElements ?? data.total, 0),
      }
    })
}

/** 只把有值的筛选项转成查询参数，空值不发送，避免被后端当作有效条件。 */
function toFilterParams(filters) {
  const params = {}
  for (const [key, value] of Object.entries(filters || {})) {
    if (value !== '' && value !== null && value !== undefined) params[key] = value
  }
  return params
}

/**
 * 订单（分页）：后端返回 MyBatis-Plus Page<Order>。
 * filters 支持 status / customerId / orderId / minAmount / maxAmount。
 */
export function fetchOrders(serverId, page, size, filters = {}) {
  const params = { page, size, ...toFilterParams(filters) }
  return http
    .get(`/servers/${enc(serverId)}/orders`, { params })
    .then((res) => toRecordPage(unwrap(res), page, size))
}

/**
 * 订单（keyset 游标分页）：GET /portal/servers/{serverId}/orders/cursor。
 * afterOrderId 为空表示第一页；返回 { records, size, hasMore, nextCursor }。
 */
export function fetchOrdersCursor(serverId, size, afterOrderId, filters = {}) {
  const params = { size, ...toFilterParams(filters) }
  if (afterOrderId !== '' && afterOrderId !== null && afterOrderId !== undefined) {
    params.afterOrderId = afterOrderId
  }
  return http.get(`/servers/${enc(serverId)}/orders/cursor`, { params }).then((res) => {
    const data = unwrap(res) || {}
    return {
      records: Array.isArray(data.content)
        ? data.content
        : Array.isArray(data.records)
          ? data.records
          : [],
      size: toNumber(data.size, size),
      hasMore: Boolean(data.hasMore),
      nextCursor: data.nextCursor ?? '',
    }
  })
}

/**
 * 导出订单 Excel：GET /portal/servers/{serverId}/orders/export。
 * 返回完整 Axios 响应（blob + 响应头），由调用方解析文件名并触发下载。
 */
export function exportOrders(serverId, filters = {}) {
  return http.get(`/servers/${enc(serverId)}/orders/export`, {
    params: toFilterParams(filters),
    responseType: 'blob',
  })
}

/**
 * 导入订单 Excel：POST /portal/servers/{serverId}/orders/import。
 * multipart/form-data，字段名 file；返回 { total, imported, failed }。
 */
export function importOrders(serverId, file) {
  const formData = new FormData()
  formData.append('file', file)
  return http
    .post(`/servers/${enc(serverId)}/orders/import`, formData)
    .then((res) => unwrap(res) || {})
}

/** 删除订单：DELETE /portal/servers/{serverId}/orders/{orderId}（BFF 已实现）。 */
export function deleteOrder(serverId, orderId) {
  return http.delete(`/servers/${enc(serverId)}/orders/${enc(orderId)}`)
}

/** 批量删除订单：POST /portal/servers/{serverId}/orders/batch-delete，body { ids }。 */
export function batchDeleteOrders(serverId, ids) {
  return http.post(`/servers/${enc(serverId)}/orders/batch-delete`, { ids })
}

/** 更新订单：PUT /portal/servers/{serverId}/orders/{orderId}，body { status?, amount?, customerId? }。 */
export function updateOrder(serverId, orderId, payload) {
  return http.put(`/servers/${enc(serverId)}/orders/${enc(orderId)}`, payload)
}

/** 客户（分页）：后端返回 MyBatis-Plus Page<Customer> */
export function fetchCustomers(serverId, page, size) {
  return http
    .get(`/servers/${enc(serverId)}/customers`, { params: { page, size } })
    .then((res) => toRecordPage(unwrap(res), page, size))
}

function toStringList(data) {
  if (!Array.isArray(data)) return []
  return data
    .map((item) =>
      typeof item === 'string' ? item : item?.name ?? item?.library ?? item?.table ?? '',
    )
    .filter(Boolean)
}

function toRecordPage(data, page, size) {
  const records = Array.isArray(data?.content)
    ? data.content
    : Array.isArray(data?.records)
      ? data.records
      : Array.isArray(data)
        ? data
        : []
  // 统一分页结构 page 从 0 开始；兼容旧的 MyBatis-Plus current（从 1 开始）。
  const zeroBased =
    data?.page !== undefined
      ? toNumber(data.page, page)
      : Math.max(toNumber(data?.current, page + 1) - 1, 0)
  return {
    records,
    total: toNumber(data?.totalElements ?? data?.total, records.length),
    page: Math.max(zeroBased, 0),
    size: toNumber(data?.size, size),
  }
}

function toNumber(value, fallback) {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}
