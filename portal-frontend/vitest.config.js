import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

// 单元测试：jsdom + Vue 组件挂载，不启动浏览器。
export default defineConfig({
  plugins: [vue()],
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.spec.{js,ts}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      thresholds: {
        lines: 50,
        // 新增页面级 axe 与 errorReporter 测试后 functions 为 54.33%；
        // 若后续去掉测试导致低于 50，可降为 45 的保守阈值。
        functions: 50,
        branches: 40,
        statements: 50,
      },
    },
  },
})
