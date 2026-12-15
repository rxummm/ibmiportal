import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { createPinia, setActivePinia } from 'pinia'
import type { Pinia } from 'pinia'
import zhCN from '../../i18n/zh-CN.json'

// useRouter 在组件 setup 中调用；用 hoisted 变量便于断言跳转。
const routerMock = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => routerMock }))

// 页面只依赖 api 层的 fetchCustomers；测试不访问真实网络。
vi.mock('../../api/data', () => ({ fetchCustomers: vi.fn() }))

import CustomersView from '../CustomersView.vue'
import { fetchCustomers } from '../../api/data'
import { useMenuStore } from '../../stores/menu'
import { useSessionStore } from '../../stores/session'

const i18n = createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } })

const RecordTableStub = {
  name: 'RecordTable',
  props: ['load', 'labelNamespace'],
  template: '<div class="record-table-stub" />',
}
const ElCardStub = { name: 'ElCard', template: '<div><slot /></div>' }
const ElResultStub = {
  name: 'ElResult',
  props: ['icon', 'title', 'subTitle'],
  template:
    '<div class="el-result-stub"><div class="title">{{ title }}</div><slot name="extra" /></div>',
}
const ElButtonStub = {
  name: 'ElButton',
  template: '<button @click="$emit(\'click\')"><slot /></button>',
}

type LoadFn = (page: number, size: number) => Promise<unknown>

describe('CustomersView', () => {
  let pinia: Pinia

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    routerMock.push.mockReset()
    vi.mocked(fetchCustomers).mockReset()
    useSessionStore().user = {
      username: 'USER1',
      serverId: 'US400CND',
      servers: ['US400CND'],
      scope: '',
      permissions: [],
      expiresAt: '',
    }
  })

  function setMenu(level: 0 | 1 | 2 | null) {
    useMenuStore().setMenus(
      level === null
        ? []
        : [
            {
              menuKey: 'customers',
              titleKey: 'menu.customers',
              path: '/customers',
              level,
              children: [],
            },
          ],
    )
  }

  function mountView() {
    return mount(CustomersView, {
      global: {
        plugins: [pinia, i18n],
        stubs: {
          RecordTable: RecordTableStub,
          'el-card': ElCardStub,
          'el-result': ElResultStub,
          'el-button': ElButtonStub,
        },
      },
    })
  }

  it('shows the unavailable result when the server has no customers capability', () => {
    setMenu(null)
    const wrapper = mountView()

    expect(wrapper.text()).toContain(zhCN.customers.unavailable)
    expect(wrapper.findComponent(RecordTableStub).exists()).toBe(false)
  })

  it('shows the unauthorized result for a locked menu', () => {
    setMenu(1)
    const wrapper = mountView()

    expect(wrapper.text()).toContain(zhCN.customers.unauthorized)
    expect(wrapper.findComponent(RecordTableStub).exists()).toBe(false)
  })

  it('loads customers for the current server and requested page', async () => {
    setMenu(2)
    vi.mocked(fetchCustomers).mockResolvedValue({ records: [], total: 0, page: 0, size: 10 })
    const wrapper = mountView()

    const table = wrapper.findComponent(RecordTableStub)
    expect(table.props('labelNamespace')).toBe('customers')

    await (table.props('load') as LoadFn)(1, 20)

    expect(fetchCustomers).toHaveBeenCalledWith('US400CND', 1, 20)
  })

  it('falls back to the unauthorized result when the API returns 403', async () => {
    setMenu(2)
    vi.mocked(fetchCustomers).mockRejectedValue({ response: { status: 403 } })
    const wrapper = mountView()

    const load = wrapper.findComponent(RecordTableStub).props('load') as LoadFn
    await expect(load(0, 10)).rejects.toBeTruthy()
    await flushPromises()

    expect(wrapper.text()).toContain(zhCN.customers.unauthorized)
  })
})
