import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { createPinia, setActivePinia } from 'pinia'
import type { Pinia } from 'pinia'
import ElementPlus from 'element-plus'
import { axe } from 'vitest-axe'
import zhCN from '../../i18n/zh-CN.json'

// 页面在 setup 里取 router；测试只断言渲染结果，不需要真实路由。
const routerMock = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => routerMock }))

// 页面数据全部来自 API，测试中返回空列表，不访问网络。
vi.mock('../../api/access', () => ({
  fetchAccessCatalog: vi.fn(() => Promise.resolve([])),
  fetchAccessGranted: vi.fn(() => Promise.resolve([])),
  fetchAccessRequests: vi.fn(() => Promise.resolve([])),
  submitAccessRequest: vi.fn(() => Promise.resolve()),
  cancelAccessRequest: vi.fn(() => Promise.resolve()),
}))
vi.mock('../../api/data', () => ({
  fetchCustomers: vi.fn(() => Promise.resolve({ records: [], total: 0, page: 0, size: 10 })),
}))

import AccessView from '../AccessView.vue'
import CustomersView from '../CustomersView.vue'
import { useMenuStore } from '../../stores/menu'
import { useSessionStore } from '../../stores/session'

const i18n = createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } })

// jsdom 没有 ResizeObserver，Element Plus 的表格 / 弹层依赖它。
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)

// region 是页面 landmark 规则：真实应用里由 PortalLayout 提供 main/nav，单独挂载页面时不适用。
// color-contrast 需要真实颜色计算，jsdom 无法完成；对比度由 README 的人工检查清单覆盖。
const axeOptions = {
  rules: {
    region: { enabled: false },
    'color-contrast': { enabled: false },
  },
}

describe('页面级可访问性（axe）', () => {
  let pinia: Pinia

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    useSessionStore().user = {
      username: 'USER1',
      serverId: 'US400CND',
      servers: ['US400CND'],
      scope: '',
      permissions: [],
      expiresAt: '',
    }
  })

  async function scanPage(component: Component) {
    const wrapper = mount(component, {
      global: { plugins: [pinia, i18n, ElementPlus] },
    })
    await flushPromises()
    const results = await axe(wrapper.element, axeOptions)
    expect(results.violations).toEqual([])
  }

  it('AccessView 没有可访问性问题', async () => {
    await scanPage(AccessView)
  })

  it('CustomersView 没有可访问性问题', async () => {
    useMenuStore().setMenus([
      {
        menuKey: 'customers',
        titleKey: 'menu.customers',
        path: '/customers',
        level: 2,
        children: [],
      },
    ])
    await scanPage(CustomersView)
  })
})
