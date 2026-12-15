import type { ApiEnvelope } from '../types/api'

/**
 * 运行时判断是否为后端信封：只要有 code 与 data 两个字段就按信封处理。
 * 与迁移前完全一致（登录等接口直接返回扁平对象）。
 */
function isEnvelope(payload: unknown): payload is ApiEnvelope<unknown> {
  return (
    !!payload &&
    typeof payload === 'object' &&
    !Array.isArray(payload) &&
    'code' in payload &&
    'data' in payload
  )
}

/**
 * 后端成功响应通常是 { code, message, data } 的信封结构，
 * 登录等接口则直接返回扁平对象。这里统一取出真正的数据。
 */
export function unwrap<T = unknown>(payload: unknown): T {
  if (isEnvelope(payload)) {
    return payload.data as T
  }
  return payload as T
}
