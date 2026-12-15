import http from './http'
import { unwrap } from './unwrap'

/** 可申请菜单目录项：level 0=隐藏、1=需授权，均可申请。 */
export interface AccessCatalogItem {
  menuKey: string
  titleKey: string
  path?: string | null
  level?: number
}

/** 已获得个人授权的菜单（仅个人授权、可申请取消）。 */
export interface AccessGrantedItem {
  menuKey: string
  titleKey: string
  path?: string | null
}

/** 菜单权限申请：requestType 为 GRANT（申请）或 REVOKE（取消）。 */
export interface AccessRequestPayload {
  menuKey: string
  reason?: string
  requestType: 'GRANT' | 'REVOKE'
}

/**
 * 申请单行：后端返回 ACCESS_REQUEST 的大写列名
 * （ID / USERNAME / SERVER_ID / MENU_KEY / REASON / REQUEST_TYPE / STATUS ...），
 * 生成契约未声明该结构，因此用宽松记录表示。
 */
export type AccessRequestRow = Record<string, unknown>

/**
 * 可申请的菜单目录（BFF 代理 /portal/access/catalog）：
 * [{ menuKey, titleKey, path, level }]，level 0=隐藏、1=需授权，均可申请。
 */
export function fetchAccessCatalog(): Promise<AccessCatalogItem[]> {
  return http.get('/access/catalog').then((res) => unwrap<AccessCatalogItem[]>(res) ?? [])
}

/**
 * 已获得个人授权的菜单（BFF 代理 /portal/access/granted）：
 * [{ menuKey, titleKey, path }]，仅有个人授权、可申请取消的菜单。
 */
export function fetchAccessGranted(): Promise<AccessGrantedItem[]> {
  return http.get('/access/granted').then((res) => unwrap<AccessGrantedItem[]>(res) ?? [])
}

/**
 * 提交菜单权限申请：{ menuKey, reason, requestType: 'GRANT' | 'REVOKE' }
 * -> ACCESS_REQUEST 行（列名大写：ID / USERNAME / SERVER_ID / MENU_KEY / REASON / REQUEST_TYPE / STATUS ...）
 */
export function submitAccessRequest(payload: AccessRequestPayload): Promise<AccessRequestRow | undefined> {
  return http.post('/access/requests', payload).then((res) => unwrap<AccessRequestRow>(res))
}

/** 我的申请单（BFF 代理 /portal/access/requests），按申请时间倒序。 */
export function fetchAccessRequests(): Promise<AccessRequestRow[]> {
  return http.get('/access/requests').then((res) => unwrap<AccessRequestRow[]>(res) ?? [])
}

/** 撤回本人待审批（PENDING）的申请。 */
export function cancelAccessRequest(id: string | number): Promise<unknown> {
  return http
    .post(`/access/requests/${encodeURIComponent(id)}/cancel`)
    .then((res) => unwrap<unknown>(res))
}
