import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import { visualizer } from 'rollup-plugin-visualizer'

/**
 * 把 node_modules 里的第三方依赖拆成稳定的 vendor chunk：
 * 页面按需加载时，Vue / Element Plus / ECharts / wangEditor 之间不会互相拖累。
 */
function manualChunks(id) {
  if (!id.includes('node_modules')) return undefined
  if (id.includes('echarts') || id.includes('zrender')) return 'echarts'
  if (
    id.includes('@wangeditor') ||
    id.includes('/slate') ||
    id.includes('snabbdom')
  ) {
    return 'wangeditor'
  }
  if (id.includes('element-plus') || id.includes('@element-plus')) return 'element-plus'
  if (
    id.includes('/vue/') ||
    id.includes('@vue/') ||
    id.includes('vue-router') ||
    id.includes('vue-i18n') ||
    id.includes('@intlify') ||
    id.includes('pinia')
  ) {
    return 'vue'
  }
  return undefined
}

// 用户门户前端：开发端口 5175，'/portal' 代理到门户 BFF（8082）。
export default defineConfig({
  plugins: [
    vue(),
    // Element Plus 按需引入：模板里的 el-* 组件与 v-loading 指令自动导入。
    AutoImport({ dts: false, resolvers: [ElementPlusResolver()] }),
    Components({ dts: false, resolvers: [ElementPlusResolver()] }),
    // ANALYZE=1（npm run analyze）时额外生成包体可视化报告，正常构建不受影响。
    ...(process.env.ANALYZE
      ? [visualizer({ filename: 'dist/stats.html', gzipSize: true, open: false })]
      : []),
  ],
  server: {
    port: 5175,
    proxy: {
      '/portal': {
        target: 'http://localhost:8082',
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: { manualChunks },
    },
  },
})
