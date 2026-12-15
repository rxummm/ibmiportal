import { watch } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import type { RouteLocationNormalized, RouteRecordRaw } from 'vue-router'
import NProgress from 'nprogress'
import 'nprogress/nprogress.css'
import { useSessionStore } from '../stores/session'
import { useMenuStore } from '../stores/menu'
import { i18n } from '../i18n'

// 顶部路由进度条：不要转圈，只保留进度条本身。
NProgress.configure({ showSpinner: false })

/** 路由 meta 的类型扩展：标题、菜单、缓存、标签等页面声明。 */
declare module 'vue-router' {
  interface RouteMeta {
    titleKey?: string
    menuPath?: string
    cached?: boolean
    hideTags?: boolean
    icon?: string
    affix?: boolean
    requiresAuth?: boolean
    public?: boolean
  }
}

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('../views/LoginView.vue'),
    meta: { titleKey: 'menu.login', hideTags: true, icon: 'User' },
  },
  {
    path: '/',
    component: () => import('../layouts/PortalLayout.vue'),
    meta: { requiresAuth: true },
    children: [
      {
        path: '',
        name: 'home',
        component: () => import('../views/HomeView.vue'),
        meta: { titleKey: 'menu.home', affix: true, icon: 'HomeFilled' },
      },
      {
        path: 'data',
        name: 'dataView',
        component: () => import('../views/DataView.vue'),
        meta: { titleKey: 'menu.data', menuPath: '/data', cached: true, icon: 'DataLine' },
      },
      {
        path: 'query',
        name: 'query',
        component: () => import('../views/QueryView.vue'),
        meta: { titleKey: 'menu.query', menuPath: '/query', cached: true, icon: 'Search' },
      },
      {
        path: 'orders',
        name: 'orders',
        component: () => import('../views/OrdersView.vue'),
        meta: { titleKey: 'menu.orders', menuPath: '/orders', cached: true, icon: 'Tickets' },
      },
      {
        path: 'customers',
        name: 'customers',
        component: () => import('../views/CustomersView.vue'),
        meta: {
          titleKey: 'menu.customers',
          menuPath: '/customers',
          cached: true,
          icon: 'User',
        },
      },
      {
        path: 'calendar',
        name: 'calendar',
        component: () => import('../views/CalendarView.vue'),
        meta: { titleKey: 'menu.calendar', menuPath: '/calendar', cached: true, icon: 'Calendar' },
      },
      {
        path: 'password',
        name: 'password',
        component: () => import('../views/PasswordView.vue'),
        meta: { titleKey: 'menu.password', cached: true, icon: 'Key' },
      },
      {
        path: 'access',
        name: 'access',
        component: () => import('../views/AccessView.vue'),
        meta: { titleKey: 'menu.access', cached: true, icon: 'Lock' },
      },
      {
        path: 'monitor',
        name: 'monitor',
        component: () => import('../views/MonitorView.vue'),
        meta: { titleKey: 'menu.monitor', cached: true, icon: 'Monitor' },
      },
      {
        path: 'help',
        name: 'help',
        component: () => import('../views/HelpView.vue'),
        meta: { titleKey: 'menu.help', cached: true, icon: 'QuestionFilled' },
      },
      {
        path: 'about',
        name: 'about',
        component: () => import('../views/AboutView.vue'),
        meta: { titleKey: 'menu.about', cached: true, icon: 'InfoFilled' },
      },
    ],
  },
  // 公共页面：无需登录，统一使用 PublicLayout。
  // 已登录用户访问时也正常显示，不强制跳回应用布局。
  {
    path: '/',
    component: () => import('../layouts/PublicLayout.vue'),
    meta: { public: true },
    children: [
      {
        path: '403',
        name: 'forbidden',
        component: () => import('../views/ForbiddenView.vue'),
        meta: { titleKey: 'menu.forbidden', hideTags: true, icon: 'WarningFilled' },
      },
      {
        path: '500',
        name: 'server-error',
        component: () => import('../views/ServerErrorView.vue'),
        meta: { titleKey: 'menu.serverError', hideTags: true, icon: 'CircleCloseFilled' },
      },
      {
        // 未匹配路径的公共 404：匿名和已登录用户都落在 PublicLayout 内。
        path: ':pathMatch(.*)*',
        name: 'not-found-public',
        component: () => import('../views/NotFoundView.vue'),
        meta: { titleKey: 'menu.notFound', hideTags: true, icon: 'QuestionFilled' },
      },
    ],
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

/**
 * 登录守卫：
 * - 需要登录的页面或登录页首次进入时先探测 Cookie 会话（刷新后也能恢复）；
 *   公共页（帮助 / 关于 / 403 / 500 / 公共 404）不探测，未登录或后端不可用时也能直接打开。
 * - 需要登录的页面未登录时跳 /login，并带上 redirect。
 * - 已登录用户访问 /login 时回首页。
 * - 菜单权限：路由声明 menuPath 时，只有该菜单为 level=2（可用）才放行，
 *   否则跳 /403。/login、/403、首页、改密等公共页不受影响。
 */
router.beforeEach(async (to) => {
  // 重定向会再次进入守卫：已在运行时不再重复 start，避免进度条被重置。
  if (!NProgress.isStarted()) NProgress.start()
  const session = useSessionStore()
  if ((to.meta.requiresAuth || to.name === 'login') && !session.ready) {
    await session.bootstrap()
  }

  if (to.meta.requiresAuth && !session.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }

  if (to.name === 'login' && session.isAuthenticated) {
    return { path: '/' }
  }

  if (to.meta.menuPath && session.isAuthenticated) {
    const menu = useMenuStore()
    // 菜单尚未加载（接口失败）时不拦截，由页面级兜底和接口 403 处理。
    if (menu.loaded && !menu.isUsable(to.meta.menuPath)) {
      return { name: 'forbidden' }
    }
  }

  return true
})

/** 浏览器标题：路由跳转时更新，切换语言时也重新计算。 */
function updateTitle(route: RouteLocationNormalized): void {
  const appName = i18n.global.t('common.appName')
  const page = route.meta?.titleKey ? i18n.global.t(route.meta.titleKey) : ''
  document.title = page ? `${page} - ${appName}` : appName
}

router.afterEach((to) => {
  NProgress.done()
  updateTitle(to)
})
// 守卫抛错或组件加载失败时也结束进度条，避免卡在半路。
router.onError(() => NProgress.done())
watch(i18n.global.locale, () => updateTitle(router.currentRoute.value))

export default router
