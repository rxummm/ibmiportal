import type { AxiosRequestConfig } from 'axios'
import { defineStore } from 'pinia'
import { fetchMe, login as loginApi, logout as logoutApi } from '../api/portal'
import type { LoginPayload, LoginResponse } from '../api/portal'
import type { SessionUser } from '../types/api'
import { parseExpiry } from '../utils/session'
import { useMenuStore } from './menu'
import { usePreferencesStore } from './preferences'

/** 登录成功后的欢迎提示，门户布局消费后清空。 */
export interface WelcomeNotice {
  username: string
  at: number
}

interface SessionState {
  user: SessionUser | null
  ready: boolean
  welcome: WelcomeNotice | null
}

/** 登录响应兼容扁平与信封两种形态。 */
type LoginResult = Partial<LoginResponse> & { data?: Partial<LoginResponse> }

/**
 * 会话状态。
 *
 * 安全约定：前端不接触 JWT 或 IBM i 凭据，只保存 BFF 返回的用户信息；
 * 真正的会话在 httpOnly Cookie 中。页面刷新时通过 /session/me 恢复。
 */
export const useSessionStore = defineStore('session', {
  state: (): SessionState => ({
    /** { username, serverId, servers, scope, permissions, expiresAt } */
    user: null,
    /** 是否已完成首次 /session/me 探测 */
    ready: false,
    /** 登录成功后的欢迎提示：{ username, at }；由门户布局消费后清空 */
    welcome: null,
  }),

  getters: {
    isAuthenticated: (state): boolean => Boolean(state.user),
    username: (state): string => state.user?.username || '',
    serverId: (state): string => state.user?.serverId || '',
    servers: (state): string[] => state.user?.servers || [],
    scope: (state): string => state.user?.scope || '',
    /** 按钮级权限列表，如 ["orders.edit", "calendar.sync"]；旧后端无此字段时为空数组。 */
    permissions: (state): string[] => state.user?.permissions || [],
    expiresAt: (state): string => state.user?.expiresAt || '',
  },

  actions: {
    /** 应用启动时探测已有 Cookie 会话（失败则视为未登录，不弹错误）。 */
    async bootstrap(): Promise<void> {
      if (this.ready) return
      this.ready = true
      try {
        const me = await fetchMe({ skipAuthRedirect: true, skipErrorMessage: true })
        if (!me) {
          this.clear()
          return
        }
        const expiry = parseExpiry(me.expiresAt)
        if (expiry && Date.now() >= expiry) {
          this.clear()
          return
        }
        this.user = me
        await this.loadPreferences()
        await this.loadMenus()
      } catch {
        this.clear()
      }
    },

    async loadMe(config: AxiosRequestConfig = {}): Promise<SessionUser | undefined> {
      const me = await fetchMe(config)
      if (me) {
        const merged = {
          ...(this.user || {}),
          ...me,
          servers: Array.isArray(me.servers) ? me.servers : this.servers,
        } as SessionUser
        // /me 反映的是发起请求时所用 token 的过期时间；若 BFF 已通过
        // X-Session-Expires-In 写入续期后的时间，不能被响应体里的旧值覆盖。
        if (parseExpiry(this.expiresAt) > parseExpiry(me.expiresAt)) {
          merged.expiresAt = this.expiresAt
        }
        this.user = merged
      }
      return me
    },

    /** 会话续期：用 BFF 返回的新有效期（秒）刷新过期时间。 */
    applyExpiresIn(expiresInSeconds: number): void {
      const seconds = Number(expiresInSeconds)
      if (!this.user || !Number.isFinite(seconds) || seconds <= 0) return
      this.user = {
        ...this.user,
        expiresAt: new Date(Date.now() + seconds * 1000).toISOString(),
      }
    },

    async loadMenus(): Promise<void> {
      const menu = useMenuStore()
      try {
        await menu.load()
      } catch {
        menu.clear()
      }
    },

    /** 登录后从后端恢复主题 / 语言 / 表格密度；失败时保持本地偏好。 */
    async loadPreferences(): Promise<void> {
      await usePreferencesStore().load()
    },

    async login(credentials: LoginPayload): Promise<void> {
      const res = (await loginApi(credentials)) as LoginResult | undefined
      const payload: Partial<LoginResponse> = res?.data ?? res ?? {}

      // 登录响应较简，permissions 等字段随后由 /session/me 补全；
      // getter 对缺失字段有兜底，因此这里保持与迁移前一致的运行时状态。
      this.user = {
        username: payload.username || credentials.username,
        serverId: payload.serverId || credentials.serverId,
        servers: [payload.serverId || credentials.serverId],
        scope: payload.scope || '',
        expiresAt: payload.expiresIn
          ? new Date(Date.now() + Number(payload.expiresIn) * 1000).toISOString()
          : '',
      } as SessionUser

      // 登录响应较简，再从 /me 补全 servers / expiresAt，并拉取菜单。
      await this.loadMe().catch(() => {})
      await this.loadMenus()
      await this.loadPreferences()

      // 每次登录成功都生成新的提示对象，门户布局据此播放欢迎卡片。
      this.welcome = { username: this.username, at: Date.now() }
    },

    dismissWelcome(): void {
      this.welcome = null
    },

    async logout(): Promise<void> {
      try {
        await logoutApi()
      } catch {
        // 会话已失效时也继续清理本地状态
      }
      this.clear()
    },

    clear(): void {
      this.user = null
      this.welcome = null
      useMenuStore().clear()
      usePreferencesStore().reset()
    },
  },
})
