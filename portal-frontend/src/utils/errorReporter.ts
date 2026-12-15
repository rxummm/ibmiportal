/**
 * 统一错误上报：把运行时错误、未处理的 Promise 拒绝、HTTP 失败和 Vue 错误边界
 * 收敛成同一种结构化记录（route / status / message / traceId）。
 *
 * - 默认只写本地 console；配置 VITE_ERROR_REPORT_URL 后额外 POST 一份。
 * - 相同错误在去重窗口内只上报一次，避免请求风暴或重复渲染刷屏。
 * - 4xx 属于用户或业务可预期的结果（401/403/404/429 等），不上报；只上报
 *   5xx、网络错误（没有 HTTP 状态）和未知错误。
 */

/** 上报时附带的上下文，字段都可选，缺省时尽量从 error / 当前页面推断。 */
export interface ErrorContext {
  /** 页面路由；缺省用 window.location.pathname。 */
  route?: string
  /** 错误来源，例如 http、window.error、unhandledrejection、vue.errorCaptured。 */
  source?: string
  /** HTTP 状态码；缺省从 AxiosError.response.status 读取。 */
  status?: number
  /** 请求方法（HTTP 来源时）。 */
  method?: string
  /** 请求地址（HTTP 来源时）。 */
  url?: string
  /** 后端或调用方提供的链路 ID；缺省从响应头 x-trace-id 读取，再缺省自动生成。 */
  traceId?: string
}

/** 最终写出的结构化记录。 */
export interface ErrorReport {
  route: string
  status?: number
  message: string
  traceId: string
  source?: string
  method?: string
  url?: string
  timestamp: string
}

/** 去重窗口：同一错误在该时间（毫秒）内只上报一次。 */
export const DEDUPE_WINDOW_MS = 10_000

// 去重表：key -> 最近一次上报时间。
const reportedAt = new Map<string, number>()

/** 清空去重状态（单元测试使用，也可在会话切换时手动调用）。 */
export function resetErrorReports(): void {
  reportedAt.clear()
}

/** 从 AxiosError（或任意带 response.status 的对象）读取 HTTP 状态码。 */
export function statusOf(error: unknown): number | undefined {
  const status = (error as { response?: { status?: unknown } } | null)?.response?.status
  return typeof status === 'number' ? status : undefined
}

/**
 * 是否值得上报：没有状态码（网络错误 / 未知错误）或 5xx 才上报。
 * 401/403/404/429 等 4xx 是客户端可预期的结果，只提示不打扰错误平台。
 */
export function isReportableStatus(status?: number): boolean {
  return status === undefined || status >= 500
}

/** 从 error 中提取可读消息：优先 Error.message，其次后端返回的 message。 */
function messageOf(error: unknown): string {
  if (typeof error === 'string' && error) return error
  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string' && message) return message
    const dataMessage = (error as { response?: { data?: { message?: unknown } } }).response?.data
      ?.message
    if (typeof dataMessage === 'string' && dataMessage) return dataMessage
  }
  try {
    return JSON.stringify(error) ?? String(error)
  } catch {
    return String(error)
  }
}

/** 读取响应头里的 x-trace-id；兼容 AxiosHeaders.get() 与普通对象。 */
function headerValue(headers: unknown, name: string): string | undefined {
  if (!headers) return undefined
  const getter = (headers as { get?: unknown }).get
  if (typeof getter === 'function') {
    const value = (getter as (key: string) => unknown).call(headers, name)
    return value == null ? undefined : String(value)
  }
  const record = headers as Record<string, unknown>
  const raw = record[name] ?? record[name.toLowerCase()]
  if (Array.isArray(raw)) return raw.length ? String(raw[0]) : undefined
  return raw == null ? undefined : String(raw)
}

/** 优先复用后端链路 ID，没有时生成一个，保证每条记录都能被检索。 */
function resolveTraceId(error: unknown, context: ErrorContext): string {
  if (context.traceId) return context.traceId
  const fromHeader = headerValue(
    (error as { response?: { headers?: unknown } } | null)?.response?.headers,
    'x-trace-id',
  )
  if (fromHeader) return fromHeader
  const cryptoObj = globalThis.crypto
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') return cryptoObj.randomUUID()
  return `trace-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** 当前页面路径；非浏览器环境（测试 / SSR）返回空串。 */
function currentRoute(): string {
  if (typeof window === 'undefined') return ''
  return window.location.pathname || ''
}

/** 可选上报地址：未配置时只记本地。 */
function reportUrl(): string {
  const url = import.meta.env.VITE_ERROR_REPORT_URL
  return typeof url === 'string' ? url.trim() : ''
}

/** POST 到错误收集端；失败时静默，避免上报本身引发新的错误循环。 */
function send(report: ErrorReport): void {
  const url = reportUrl()
  if (!url || typeof fetch !== 'function') return
  try {
    void fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
      keepalive: true,
    }).catch(() => {})
  } catch {
    // 忽略：上报失败不能影响主流程。
  }
}

/**
 * 上报一个错误。不可上报的状态码（4xx）会被直接忽略；
 * 去重窗口内的重复错误只记录第一次。
 */
export function reportError(error: unknown, context: ErrorContext = {}): ErrorReport | null {
  const status = context.status ?? statusOf(error)
  if (!isReportableStatus(status)) return null

  const message = messageOf(error)
  const source = context.source
  const method = context.method
  const url = context.url
  const dedupeKey = [source, method, url, status, message].join('|')
  const now = Date.now()

  const last = reportedAt.get(dedupeKey)
  if (last !== undefined && now - last < DEDUPE_WINDOW_MS) return null
  // 长时间运行的去重表只保留最近窗口，避免无限增长。
  if (reportedAt.size > 200) reportedAt.clear()
  reportedAt.set(dedupeKey, now)

  const report: ErrorReport = {
    route: context.route ?? currentRoute(),
    status,
    message,
    traceId: resolveTraceId(error, context),
    source,
    method,
    url,
    timestamp: new Date(now).toISOString(),
  }

  console.error('[error-report]', report)
  send(report)
  return report
}
