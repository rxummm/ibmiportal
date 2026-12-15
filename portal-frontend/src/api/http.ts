import axios from 'axios'
import type { AxiosError, AxiosRequestConfig, AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { ElMessage } from 'element-plus'
import { i18n } from '../i18n'

/**
 * 扩展 axios 配置字段（module augmentation）：
 * - skipErrorMessage：请求失败时不弹全局错误提示；
 * - skipAuthRedirect：401 时不触发会话清理 / 跳转登录页。
 *
 * 泛型参数必须与 axios 原声明完全一致，否则声明合并会报错。
 */
declare module 'axios' {
  export interface AxiosRequestConfig<D = any, P = any> {
    skipErrorMessage?: boolean
    skipAuthRedirect?: boolean
  }
}

/**
 * 门户 Axios 实例。
 *
 * - baseURL '/portal'：开发环境由 Vite 代理到 BFF（8082）。
 * - withCredentials：会话在 BFF 的 httpOnly Cookie 中，同源代理下浏览器自动携带。
 * - 401 后的清理/跳转由 main.ts 通过 configureHttp 注入，避免循环引用。
 */
const instance = axios.create({
  baseURL: '/portal',
  timeout: 15000,
  withCredentials: true,
})

let unauthorizedHandler: () => void = () => {}

export interface ConfigureHttpOptions {
  unauthorizedHandler?: () => void
}

export function configureHttp({ unauthorizedHandler: onUnauthorized }: ConfigureHttpOptions = {}): void {
  if (onUnauthorized) unauthorizedHandler = onUnauthorized
}

instance.interceptors.response.use(
  // 直接返回响应体，调用方无需再解一层 .data；
  // 文件下载（blob）需要读取 Content-Disposition 等响应头，因此保留完整响应。
  (response: AxiosResponse) =>
    response.config?.responseType === 'blob' ? response : response.data,
  (error: AxiosError<{ message?: string }>) => {
    // 主动取消的请求（AbortController）不是错误：不提示，也不触发 401 处理。
    if (axios.isCancel(error) || error.code === 'ERR_CANCELED') {
      return Promise.reject(error)
    }
    const status = error.response?.status
    const config: Partial<InternalAxiosRequestConfig> = error.config ?? {}
    const message =
      error.response?.data?.message || error.message || i18n.global.t('common.networkError')

    if (status === 401 && !config.skipAuthRedirect) {
      unauthorizedHandler()
    }

    if (!config.skipErrorMessage) {
      ElMessage.error(message)
    }

    return Promise.reject(error)
  },
)

/**
 * 响应拦截器已经把 AxiosResponse 解包成 response.data（blob 请求除外），
 * 因此这里用接口描述调用方实际拿到的返回值。
 *
 * 泛型 T 表示拦截器解包后的响应体（通常是信封或扁平对象），
 * 需要具体字段时由调用方在 api/*.ts 里声明。
 */
export interface Http {
  get<T = unknown>(url: string, config?: AxiosRequestConfig): Promise<T>
  post<T = unknown>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T>
  put<T = unknown>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T>
  delete<T = unknown>(url: string, config?: AxiosRequestConfig): Promise<T>
}

const http = instance as unknown as Http

export default http
