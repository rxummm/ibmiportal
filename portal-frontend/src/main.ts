import { createApp } from 'vue'
import { createPinia } from 'pinia'
// Element Plus 组件由 unplugin-vue-components 按需导入；
// 这里只补充命令式 API（ElMessage / ElMessageBox）与暗色变量的样式。
import 'element-plus/es/components/message/style/css'
import 'element-plus/es/components/message-box/style/css'
import 'element-plus/es/components/notification/style/css'
import 'element-plus/es/components/loading/style/css'
import 'element-plus/theme-chalk/dark/css-vars.css'

import App from './App.vue'
import router from './router'
import { i18n } from './i18n'
// 主题模块加载即应用（明暗 + 主题色），登录页也能保持上次选择
import './composables/useTheme'
import { configureHttp } from './api/http'
import { reportError } from './utils/errorReporter'
import { permission } from './directives/permission'
import { useSessionStore } from './stores/session'
import { useTagsStore } from './stores/tags'
import { broadcastSessionEvent } from './composables/useCrossTabSession'
import './styles/index.css'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(router)
app.use(i18n)
app.directive('permission', permission)

// 兜底捕获未处理的运行时错误与 Promise 拒绝，统一走结构化上报。
window.addEventListener('error', (event) => {
  reportError(event.error ?? event.message, { source: 'window.error' })
})
window.addEventListener('unhandledrejection', (event) => {
  reportError(event.reason, { source: 'unhandledrejection' })
})

// 会话失效（401）时清理本地状态并回到登录页。
// 通过注入回调让 api/http.js 不直接依赖 store / router，避免循环引用。
configureHttp({
  unauthorizedHandler: () => {
    const session = useSessionStore(pinia)
    session.clear()
    // 会话失效后旧标签已无意义，清掉避免下次登录恢复上一个用户的页面。
    useTagsStore(pinia).clear()
    // 其他标签页也立即登出，避免它们继续用失效会话发请求。
    broadcastSessionEvent({ type: 'logout' })
    const current = router.currentRoute.value
    if (current.name !== 'login') {
      router.replace({ name: 'login', query: { redirect: current.fullPath } })
    }
  },
  // BFF 滑动续期成功时带回了新的过期时间，刷新 store 里的倒计时。
  sessionExpiryHandler: (expiresIn) => {
    const session = useSessionStore(pinia)
    session.applyExpiresIn(expiresIn)
    // 续期也同步到其他标签页，倒计时与自动登出时间保持一致。
    if (session.expiresAt) {
      broadcastSessionEvent({ type: 'renewed', expiresAt: session.expiresAt })
    }
  },
})

app.mount('#app')
