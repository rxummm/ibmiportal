import { defineStore } from 'pinia'
import { nextTick, ref, watch } from 'vue'
import { fetchPreferences, savePreferences } from '../api/portal'
import type { UserPreferences } from '../api/portal'
import { i18n, setLocale } from '../i18n'
import { useTablePreferences, TABLE_DENSITIES } from '../composables/useTablePreferences'
import { useTheme } from '../composables/useTheme'

/** 一次 PUT 的防抖时间：连续切换主题 / 语言时只发送最后一次。 */
const SAVE_DELAY = 500

/**
 * 用户偏好：主题色、明暗、语言、表格密度。
 *
 * 后端 GET /portal/preferences 可用时以服务端为准恢复；
 * 接口失败时什么都不做，页面继续使用 localStorage 里已有的本地偏好。
 * 每次修改先写入 localStorage（各 composable 自己负责），再防抖同步到后端。
 */
export const usePreferencesStore = defineStore('preferences', () => {
  const { isDark, themeColor, setDark, setThemeColor } = useTheme()
  const { density } = useTablePreferences()
  const locale = i18n.global.locale

  // 只有成功从后端恢复后才回写，避免用本地默认值覆盖服务端偏好。
  const ready = ref(false)
  let applying = false
  let timer: ReturnType<typeof setTimeout> | null = null

  function clearTimer(): void {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }

  function snapshot(): UserPreferences {
    return {
      theme: isDark.value ? 'dark' : 'light',
      themeColor: themeColor.value,
      locale: locale.value,
      tableDensity: density.value,
    }
  }

  function apply(preferences: UserPreferences | null | undefined): void {
    if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences)) return
    applying = true
    try {
      if (preferences.theme === 'dark' || preferences.theme === 'light') {
        setDark(preferences.theme === 'dark')
      }
      if (preferences.themeColor) setThemeColor(preferences.themeColor)
      if (preferences.locale) setLocale(preferences.locale)
      const tableDensity = preferences.tableDensity
      if (typeof tableDensity === 'string' && TABLE_DENSITIES.includes(tableDensity)) {
        density.value = tableDensity as typeof density.value
      }
    } finally {
      // 等这一轮 watcher 刷新完再解除标记，避免把刚恢复的值又 PUT 回后端。
      nextTick(() => {
        applying = false
      })
    }
  }

  /** 登录后恢复偏好；失败时静默保留 localStorage 中的本地值。 */
  async function load(): Promise<void> {
    clearTimer()
    ready.value = false
    try {
      const data = await fetchPreferences()
      apply(data?.preferences ?? data)
      ready.value = true
    } catch {
      // 后端不可用 / 尚未登录：继续使用本地偏好。
    }
  }

  /** 退出登录或会话失效时停止回写。 */
  function reset(): void {
    clearTimer()
    ready.value = false
  }

  watch([isDark, themeColor, locale, density], () => {
    if (!ready.value || applying) return
    clearTimer()
    timer = setTimeout(() => {
      timer = null
      savePreferences(snapshot()).catch(() => {
        // 保存失败不打断使用：本地 localStorage 已是最新值。
      })
    }, SAVE_DELAY)
  })

  return { ready, load, reset }
})
