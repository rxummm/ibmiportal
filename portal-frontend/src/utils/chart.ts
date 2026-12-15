/**
 * ECharts 配色工具：颜色一律取自 theme.css 的 CSS 变量，
 * 不在图表配置里硬编码色值，明暗主题切换后能自动跟随。
 */

/** 读取 html 根节点的 CSS 变量值；非浏览器环境返回空字符串。 */
export function cssVar(name: string): string {
  if (typeof document === 'undefined') return ''
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

/** 图表主色板：语义色顺序固定，索引对应业务含义。 */
export function chartPalette(): string[] {
  return [
    cssVar('--app-primary'),
    cssVar('--app-success'),
    cssVar('--app-warning'),
    cssVar('--app-danger'),
    cssVar('--app-info'),
  ].filter(Boolean)
}

export function chartTextColor(): string {
  return cssVar('--app-text-secondary')
}

export function chartAxisColor(): string {
  return cssVar('--app-border')
}
