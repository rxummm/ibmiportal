/**
 * 复制文本到剪贴板。
 * 优先使用异步 Clipboard API；在非安全上下文或权限被拒时回退到 execCommand。
 */
export async function copyText(value: unknown): Promise<boolean> {
  const text = value === null || value === undefined ? '' : String(value)
  if (!text) return false

  const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined
  if (clipboard?.writeText) {
    try {
      await clipboard.writeText(text)
      return true
    } catch {
      // 继续尝试回退方案。
    }
  }

  if (typeof document === 'undefined') return false
  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.top = '-1000px'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const copied = document.execCommand('copy')
    document.body.removeChild(textarea)
    return copied
  } catch {
    return false
  }
}
