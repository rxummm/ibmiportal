import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 用户门户前端：开发端口 5175，'/portal' 代理到门户 BFF（8082）。
export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5175,
    proxy: {
      '/portal': {
        target: 'http://localhost:8082',
        changeOrigin: true,
      },
    },
  },
})
