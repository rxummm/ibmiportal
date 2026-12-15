import { ref } from 'vue'
import type { Ref } from 'vue'
import { STORAGE_KEYS } from '../constants/storageKeys'
import { readString, writeString } from '../utils/storage'

/** 主题色选项：颜色值由 styles/theme.css 的 --app-theme-* token 提供。 */
export interface ThemeColorOption {
  name: string
  labelKey: string
}

/**
 * 主题管理：
 * - isDark：明暗切换（html.dark + localStorage）
 * - themeColor：5 种主色（html[data-theme] + localStorage），Element Plus 主色由 CSS 变量派生
 * - 模块加载立即应用，刷新时不会先闪默认色
 */
export const THEME_COLORS: ThemeColorOption[] = [
  { name: 'default', labelKey: 'theme.colorDefault' },
  { name: 'green', labelKey: 'theme.colorGreen' },
  { name: 'purple', labelKey: 'theme.colorPurple' },
  { name: 'orange', labelKey: 'theme.colorOrange' },
  { name: 'cyan', labelKey: 'theme.colorCyan' },
]

function normalizeColor(name: string | null | undefined): string {
  return THEME_COLORS.some((option) => option.name === name) ? (name as string) : 'default'
}

const isDark: Ref<boolean> = ref(readString(STORAGE_KEYS.theme) === 'dark')
const themeColor: Ref<string> = ref(normalizeColor(readString(STORAGE_KEYS.themeColor)))

function applyTheme(): void {
  document.documentElement.classList.toggle('dark', isDark.value)
  if (themeColor.value === 'default') {
    document.documentElement.removeAttribute('data-theme')
  } else {
    document.documentElement.setAttribute('data-theme', themeColor.value)
  }
}

function persistTheme(): void {
  writeString(STORAGE_KEYS.theme, isDark.value ? 'dark' : 'light')
  writeString(STORAGE_KEYS.themeColor, themeColor.value)
}

applyTheme()

/** 主题状态与操作：明暗、主色。 */
export interface ThemeController {
  isDark: Ref<boolean>
  themeColor: Ref<string>
  themeColors: ThemeColorOption[]
  setDark: (value: boolean) => void
  toggleTheme: () => void
  setThemeColor: (name?: string | null) => void
}

export function useTheme(): ThemeController {
  const setDark = (value: boolean): void => {
    isDark.value = Boolean(value)
    applyTheme()
    persistTheme()
  }

  const toggleTheme = (): void => setDark(!isDark.value)

  const setThemeColor = (name?: string | null): void => {
    themeColor.value = normalizeColor(name)
    applyTheme()
    persistTheme()
  }

  return {
    isDark,
    themeColor,
    themeColors: THEME_COLORS,
    setDark,
    toggleTheme,
    setThemeColor,
  }
}
