import { useSessionStore } from '../stores/session'

/** 把指令值统一成权限数组：支持字符串和字符串数组。 */
function toRequired(value) {
  const list = Array.isArray(value) ? value : [value]
  return list.filter((item) => typeof item === 'string' && item).map((item) => item.trim())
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
export const permission = {
  mounted(el, binding) {
    const required = toRequired(binding.value)
    if (!required.length) return
    const granted = useSessionStore().permissions
    const allowed = required.some((item) => granted.includes(item))
    if (!allowed) el.parentNode?.removeChild(el)
  },
}

export default permission
