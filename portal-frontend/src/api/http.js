import axios from 'axios'
import { ElMessage } from 'element-plus'
import { i18n } from '../i18n'

/**
 * 门户 Axios 实例。
 *
 * - baseURL '/portal'：开发环境由 Vite 代理到 BFF（8082）。
 * - withCredentials：会话在 BFF 的 httpOnly Cookie 中，同源代理下浏览器自动携带。
 * - 401 后的清理/跳转由 main.js 通过 configureHttp 注入，避免循环引用。
 */
const http = axios.create({
  baseURL: '/portal',
  timeout: 15000,
  withCredentials: true,
})

let unauthorizedHandler = () => {}

export function configureHttp({ unauthorizedHandler: onUnauthorized } = {}) {
  if (onUnauthorized) unauthorizedHandler = onUnauthorized
}

http.interceptors.response.use(
  // 直接返回响应体，调用方无需再解一层 .data；
  // 文件下载（blob）需要读取 Content-Disposition 等响应头，因此保留完整响应。
  (response) => (response.config?.responseType === 'blob' ? response : response.data),
  (error) => {
    // 主动取消的请求（AbortController）不是错误：不提示，也不触发 401 处理。
    if (axios.isCancel(error) || error.code === 'ERR_CANCELED') {
      return Promise.reject(error)
    }
    const status = error.response?.status
    const config = error.config || {}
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

export default http
