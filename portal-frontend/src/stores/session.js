import { defineStore } from 'pinia'
import { fetchMe, login as loginApi, logout as logoutApi } from '../api/portal'
import { parseExpiry } from '../utils/session'
import { useMenuStore } from './menu'
import { usePreferencesStore } from './preferences'

/**
 * 会话状态。
 *
 * 安全约定：前端不接触 JWT 或 IBM i 凭据，只保存 BFF 返回的用户信息；
 * 真正的会话在 httpOnly Cookie 中。页面刷新时通过 /session/me 恢复。
 */
export const useSessionStore = defineStore('session', {
  state: () => ({
    /** { username, serverId, servers, scope, permissions, expiresAt } */
    user: null,
    /** 是否已完成首次 /session/me 探测 */
    ready: false,
    /** 登录成功后的欢迎提示：{ username, at }；由门户布局消费后清空 */
    welcome: null,
  }),

  getters: {
    isAuthenticated: (state) => Boolean(state.user),
    username: (state) => state.user?.username || '',
    serverId: (state) => state.user?.serverId || '',
    servers: (state) => state.user?.servers || [],
    scope: (state) => state.user?.scope || '',
    /** 按钮级权限列表，如 ["orders.edit", "calendar.sync"]；旧后端无此字段时为空数组。 */
    permissions: (state) => state.user?.permissions || [],
    expiresAt: (state) => state.user?.expiresAt || '',
  },

  actions: {
    /** 应用启动时探测已有 Cookie 会话（失败则视为未登录，不弹错误）。 */
    async bootstrap() {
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

    async loadMe() {
      const me = await fetchMe()
      if (me) {
        this.user = {
          ...(this.user || {}),
          ...me,
          servers: Array.isArray(me.servers) ? me.servers : this.servers,
        }
      }
      return me
    },

    async loadMenus() {
      const menu = useMenuStore()
      try {
        await menu.load()
      } catch {
        menu.clear()
      }
    },

    /** 登录后从后端恢复主题 / 语言 / 表格密度；失败时保持本地偏好。 */
    async loadPreferences() {
      await usePreferencesStore().load()
    },

    async login(credentials) {
      const res = await loginApi(credentials)
      const payload = res?.data ?? res ?? {}

      this.user = {
        username: payload.username || credentials.username,
        serverId: payload.serverId || credentials.serverId,
        servers: [payload.serverId || credentials.serverId],
        scope: payload.scope || '',
        expiresAt: payload.expiresIn
          ? new Date(Date.now() + Number(payload.expiresIn) * 1000).toISOString()
          : '',
      }

      // 登录响应较简，再从 /me 补全 servers / expiresAt，并拉取菜单。
      await this.loadMe().catch(() => {})
      await this.loadMenus()
      await this.loadPreferences()

      // 每次登录成功都生成新的提示对象，门户布局据此播放欢迎卡片。
      this.welcome = { username: this.username, at: Date.now() }
    },

    dismissWelcome() {
      this.welcome = null
    },

    async logout() {
      try {
        await logoutApi()
      } catch {
        // 会话已失效时也继续清理本地状态
      }
      this.clear()
    },

    clear() {
      this.user = null
      this.welcome = null
      useMenuStore().clear()
      usePreferencesStore().reset()
    },
  },
})
