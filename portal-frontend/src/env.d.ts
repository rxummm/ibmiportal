/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 会话到期前多少秒弹出续期提醒，默认 120。 */
  readonly VITE_SESSION_WARN_SECONDS?: string
  /** 错误收集端地址；未配置时错误只写本地 console。 */
  readonly VITE_ERROR_REPORT_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>
  export default component
}
