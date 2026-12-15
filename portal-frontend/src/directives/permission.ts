import type { Directive, DirectiveBinding } from 'vue'
import { useSessionStore } from '../stores/session'

/** 把指令值统一成权限数组：支持字符串和字符串数组。 */
function toRequired(value: unknown): string[] {
  const list = Array.isArray(value) ? value : [value]
  return list
    .filter((item): item is string => typeof item === 'string' && Boolean(item))
    .map((item) => item.trim())
}

/**
 * v-permission：按会话权限控制元素是否渲染。
 *
 * 用法：
 *   v-permission="'orders.edit'"
 *   v-permission="['orders.edit', 'orders.delete']"  // 满足其一即可
 *
 * 无权限时直接从 DOM 移除元素；权限只在 mounted 时判断一次。
 * 这里只做展示控制，真正的授权必须由后端校验。
 */
export const permission: Directive<HTMLElement, string | string[]> = {
  mounted(el: HTMLElement, binding: DirectiveBinding<string | string[]>): void {
    const required = toRequired(binding.value)
    if (!required.length) return
    const granted = useSessionStore().permissions
    const allowed = required.some((item) => granted.includes(item))
    if (!allowed) el.parentNode?.removeChild(el)
  },
}

export default permission
