/**
 * @wangeditor/editor-for-vue 官方类型不完整（Vue 3 版本未随包发布 d.ts），
 * 这里只声明 HelpView 用到的两个组件。属于第三方边界的局部 any。
 */
declare module '@wangeditor/editor-for-vue' {
  import type { DefineComponent } from 'vue'

  export const Editor: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>
  export const Toolbar: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>
}
