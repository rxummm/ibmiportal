/**
 * 文件下载辅助：解析 Content-Disposition 文件名，并把 Blob 交给浏览器下载。
 * Excel / CSV / ICS 等导出共用，避免每个页面各写一份创建 <a> 的逻辑。
 */
import type { AxiosResponse } from 'axios'

/** 从 Content-Disposition 解析文件名，兼容 filename* 与普通 filename。 */
export function filenameFromDisposition(disposition: string | null | undefined): string {
  if (!disposition) return ''
  const encoded = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(disposition)
  if (encoded?.[1]) {
    const name = encoded[1].trim().replace(/^"|"$/g, '')
    try {
      return decodeURIComponent(name)
    } catch {
      return name
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(disposition)
  return plain?.[1]?.trim() ?? ''
}

/** 触发浏览器下载 Blob，并在点击后释放 object URL。 */
export function saveBlob(blob: Blob, filename?: string): void {
  if (typeof document === 'undefined') return
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename || 'download'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/**
 * 处理 Axios blob 响应：读取响应头里的文件名，缺省时使用 fallback。
 * 返回实际使用的文件名。
 */
export function saveBlobResponse(
  response: AxiosResponse | null | undefined,
  fallbackName: string,
): string {
  const data = response?.data
  const blob = data instanceof Blob ? data : new Blob([data ?? ''])
  const filename =
    filenameFromDisposition(response?.headers?.['content-disposition']) || fallbackName
  saveBlob(blob, filename)
  return filename
}
