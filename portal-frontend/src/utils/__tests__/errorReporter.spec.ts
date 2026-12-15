import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEDUPE_WINDOW_MS,
  isReportableStatus,
  reportError,
  resetErrorReports,
  statusOf,
} from '../errorReporter'

// 整个文件替换 console.error，测试里只断言调用次数与结构化参数。
const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

describe('errorReporter', () => {
  beforeEach(() => {
    resetErrorReports()
    errorSpy.mockClear()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('输出结构化记录（route / status / message / traceId）', () => {
    const report = reportError(new Error('boom'), {
      route: '/orders',
      source: 'test',
      status: 500,
      traceId: 'trace-1',
    })

    expect(report).toMatchObject({
      route: '/orders',
      status: 500,
      message: 'boom',
      traceId: 'trace-1',
      source: 'test',
    })
    expect(errorSpy).toHaveBeenCalledTimes(1)
    expect(errorSpy.mock.calls[0][0]).toBe('[error-report]')
    expect(errorSpy.mock.calls[0][1]).toMatchObject({ route: '/orders', status: 500 })
  })

  it('从 AxiosError 的 response 读取 status 与 x-trace-id', () => {
    const error = {
      message: 'server exploded',
      response: {
        status: 502,
        headers: { get: (name: string) => (name === 'x-trace-id' ? 'abc-123' : undefined) },
      },
    }

    const report = reportError(error, { source: 'http', method: 'GET', url: '/portal/orders' })

    expect(report).toMatchObject({
      status: 502,
      traceId: 'abc-123',
      method: 'GET',
      url: '/portal/orders',
    })
  })

  it('去重窗口内相同错误只上报一次', () => {
    reportError(new Error('same'), { source: 'test', status: 500 })
    const second = reportError(new Error('same'), { source: 'test', status: 500 })

    expect(second).toBeNull()
    expect(errorSpy).toHaveBeenCalledTimes(1)
  })

  it('超过去重窗口后再次上报', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
    reportError(new Error('later'), { source: 'test', status: 500 })

    vi.setSystemTime(new Date(Date.parse('2026-01-01T00:00:00Z') + DEDUPE_WINDOW_MS + 1))
    const report = reportError(new Error('later'), { source: 'test', status: 500 })

    expect(report).not.toBeNull()
    expect(errorSpy).toHaveBeenCalledTimes(2)
  })

  it.each([401, 403, 404, 429])('不上报 %i', (status) => {
    expect(isReportableStatus(status)).toBe(false)
    expect(reportError({ response: { status } }, { source: 'http' })).toBeNull()
    expect(errorSpy).not.toHaveBeenCalled()
  })

  it('5xx、网络错误和未知错误会上报', () => {
    expect(isReportableStatus(500)).toBe(true)
    expect(isReportableStatus(undefined)).toBe(true)
    expect(reportError(new Error('network'), { source: 'http' })).not.toBeNull()
    expect(reportError(new Error('server'), { source: 'http', status: 503 })).not.toBeNull()
  })

  it('未配置 VITE_ERROR_REPORT_URL 时只记本地', () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    reportError(new Error('local only'), { source: 'test', status: 500 })

    expect(errorSpy).toHaveBeenCalledTimes(1)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('配置 VITE_ERROR_REPORT_URL 后 POST 结构化记录', () => {
    vi.stubEnv('VITE_ERROR_REPORT_URL', 'https://errors.test/report')
    const fetchSpy = vi.fn((_url: string, _init?: RequestInit) => Promise.resolve({ ok: true }))
    vi.stubGlobal('fetch', fetchSpy)

    reportError(new Error('remote'), { source: 'test', status: 500, traceId: 'trace-9' })

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://errors.test/report')
    expect(init).toMatchObject({ method: 'POST', keepalive: true })
    expect(JSON.parse(String(init.body))).toMatchObject({
      message: 'remote',
      status: 500,
      traceId: 'trace-9',
    })
  })

  it('statusOf 兼容普通对象与非 HTTP 错误', () => {
    expect(statusOf({ response: { status: 500 } })).toBe(500)
    expect(statusOf(new Error('x'))).toBeUndefined()
    expect(statusOf(null)).toBeUndefined()
  })
})
