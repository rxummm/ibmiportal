import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

// 单元测试：jsdom + Vue 组件挂载，不启动浏览器。
export default defineConfig({
  plugins: [vue()],
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.spec.js'],
  },
})
