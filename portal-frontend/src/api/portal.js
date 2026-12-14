import http from './http'
import { unwrap } from './unwrap'

/** 可登录的服务器列表（公开接口）：[{ serverId, description }] */
export function fetchServers() {
  return http.get('/servers').then((res) => unwrap(res) ?? [])
}

/**
 * 登录：{ serverId, username, password }
 * -> { username, serverId, scope, expiresIn }
 * 会话 Cookie 由 BFF 写入 httpOnly Cookie。
 */
export function login(payload) {
  return http.post('/session/login', payload)
}

/** 当前会话：{ username, serverId, servers, scope, expiresAt } */
export function fetchMe(config = {}) {
  return http.get('/session/me', config).then((res) => unwrap(res))
}

/** 退出登录，清除会话 Cookie。 */
export function logout() {
  return http.post('/session/logout')
}

/** 当前用户在当前服务器下的菜单树。 */
export function fetchMenus() {
  return http.get('/menus').then((res) => unwrap(res) ?? [])
}

/** 修改本人密码：{ currentPassword, newPassword, confirmPassword } */
export function changePassword(payload) {
  return http.post('/password', payload)
}
