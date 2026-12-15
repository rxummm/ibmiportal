/** Element Plus 表单实例里我们真正依赖的部分。 */
interface FormLike {
  $el?: Element
}

// 优先聚焦真正的输入控件；el-select 的外壳也带 tabindex，作为兜底。
const FOCUSABLE = [
  'input:not([type="hidden"]):not([disabled])',
  'textarea:not([disabled])',
  'select:not([disabled])',
  '.el-select__wrapper',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

/**
 * 表单校验失败后聚焦第一个错误字段。
 * 返回是否找到了可聚焦的元素，便于调用方决定是否滚动。
 */
export function focusFirstError(form: unknown): boolean {
  const root = (form as FormLike | null | undefined)?.$el
  if (!root) return false
  const item = root.querySelector('.el-form-item.is-error')
  if (!item) return false
  const field = item.querySelector<HTMLElement>(FOCUSABLE)
  if (!field) return false
  field.focus()
  return true
}
