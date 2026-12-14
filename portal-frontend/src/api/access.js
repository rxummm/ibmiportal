import http from './http'
import { unwrap } from './unwrap'

/**
 * 可申请的菜单目录（BFF 代理 /portal/access/catalog）：
 * [{ menuKey, titleKey, path, level }]，level 0=隐藏、1=需授权，均可申请。
 */
export function fetchAccessCatalog() {
  return http.get('/access/catalog').then((res) => unwrap(res) ?? [])
}

/**
 * 已获得个人授权的菜单（BFF 代理 /portal/access/granted）：
 * [{ menuKey, titleKey, path }]，仅有个人授权、可申请取消的菜单。
 */
export function fetchAccessGranted() {
  return http.get('/access/granted').then((res) => unwrap(res) ?? [])
}

/**
 * 提交菜单权限申请：{ menuKey, reason, requestType: 'GRANT' | 'REVOKE' }
 * -> ACCESS_REQUEST 行（列名大写：ID / USERNAME / SERVER_ID / MENU_KEY / REASON / REQUEST_TYPE / STATUS ...）
 */
export function submitAccessRequest(payload) {
  return http.post('/access/requests', payload).then((res) => unwrap(res))
}

/** 我的申请单（BFF 代理 /portal/access/requests），按申请时间倒序。 */
export function fetchAccessRequests() {
  return http.get('/access/requests').then((res) => unwrap(res) ?? [])
}

/** 撤回本人待审批（PENDING）的申请。 */
export function cancelAccessRequest(id) {
  return http
    .post(`/access/requests/${encodeURIComponent(id)}/cancel`)
    .then((res) => unwrap(res))
}
