import type { AxiosRequestConfig } from 'axios'
import type { components } from '@api-generated'
import type { MenuNode, SessionUser } from '../types/api'
import http from './http'
import { unwrap } from './unwrap'

type Schemas = components['schemas']

/** 登录响应：直接使用生成的 UserLoginResponse（该接口不是信封）。 */
export type LoginResponse = Schemas['UserLoginResponse']

/**
 * 登录请求体。
 *
 * 注意：生成类型 UserLoginRequest.password 是 string[]（后端内部字符数组表示），
 * 前端实际发送字符串，这里以运行时为准。
 */
export interface LoginPayload {
  serverId: string
  username: string
  password: string
  otp?: string
}

/**
 * 修改密码请求体。
 * 同样地，生成类型把密码字段声明为 string[]，前端实际发送字符串。
 */
export interface PasswordChangePayload {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}

/** 可登录的服务器选项（GET /portal/servers）。 */
export interface ServerOption {
  serverId?: string
  description?: string
}

/**
 * 用户偏好：GET /portal/preferences。
 * 运行时既可能是扁平对象，也可能包一层 { preferences: {...} }。
 */
export interface UserPreferences {
  theme?: 'dark' | 'light' | (string & {})
  themeColor?: string
  locale?: string
  tableDensity?: string
  preferences?: Record<string, unknown>
  [key: string]: unknown
}

/** 可登录的服务器列表（公开接口）：[{ serverId, description }] */
export function fetchServers(): Promise<ServerOption[]> {
  return http.get('/servers').then((res) => unwrap<ServerOption[]>(res) ?? [])
}

/**
 * 登录：{ serverId, username, password }
 * -> { username, serverId, scope, expiresIn }
 * 会话 Cookie 由 BFF 写入 httpOnly Cookie。
 */
export function login(payload: LoginPayload): Promise<LoginResponse> {
  return http.post<LoginResponse>('/session/login', payload)
}

/** 当前会话：{ username, serverId, servers, scope, expiresAt } */
export function fetchMe(config: AxiosRequestConfig = {}): Promise<SessionUser | undefined> {
  return http.get('/session/me', config).then((res) => unwrap<SessionUser>(res))
}

/** 退出登录，清除会话 Cookie。 */
export function logout(): Promise<unknown> {
  return http.post('/session/logout')
}

/** 当前用户在当前服务器下的菜单树。 */
export function fetchMenus(): Promise<MenuNode[]> {
  return http.get('/menus').then((res) => unwrap<MenuNode[]>(res) ?? [])
}

/** 修改本人密码：{ currentPassword, newPassword, confirmPassword } */
export function changePassword(payload: PasswordChangePayload): Promise<unknown> {
  return http.post('/password', payload)
}

/**
 * 用户偏好（主题色 / 明暗 / 语言 / 表格密度）：
 * GET /portal/preferences -> { theme, themeColor, locale, tableDensity }
 * 失败时由调用方静默回退到 localStorage。
 */
export function fetchPreferences(): Promise<UserPreferences> {
  return http
    .get('/preferences', { skipAuthRedirect: true, skipErrorMessage: true })
    .then((res) => unwrap<UserPreferences>(res) ?? {})
}

/** 保存用户偏好：PUT /portal/preferences，body { preferences: { key: value } } */
export function savePreferences(preferences: Record<string, unknown>): Promise<unknown> {
  return http.put(
    '/preferences',
    { preferences },
    { skipAuthRedirect: true, skipErrorMessage: true },
  )
}
