import { describe, expect, it } from 'vitest'
import { h } from 'vue'
import type { Slots } from 'vue'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { axe } from 'vitest-axe'
import EmptyState from '../EmptyState.vue'
import StatusTag from '../StatusTag.vue'
import TimeText from '../TimeText.vue'
import zhCN from '../../i18n/zh-CN.json'

const i18n = createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } })

// el-tag 在单元测试里没有自动导入，用等价语义的 span 代替。
const ElTagStub = {
  name: 'ElTag',
  props: ['type', 'size'],
  setup(_props: Record<string, unknown>, { slots }: { slots: Slots }) {
    return () => h('span', slots.default?.())
  },
}

// region 是页面级 landmark 的最佳实践规则，组件级扫描不适用。
// color-contrast 依赖真实渲染后的颜色，jsdom 无法计算；对比度由 README 的人工检查清单覆盖。
const axeOptions = {
  rules: {
    region: { enabled: false },
    'color-contrast': { enabled: false },
  },
}

describe('可访问性（axe）', () => {
  it('TimeText 没有可访问性问题', async () => {
    const wrapper = mount(TimeText, {
      props: { value: '2026-12-15T10:00:00' },
      global: { plugins: [i18n] },
    })
    const results = await axe(wrapper.element, axeOptions)
    expect(results.violations).toEqual([])
  })

  it('EmptyState 没有可访问性问题', async () => {
    const wrapper = mount(EmptyState, {
      props: { description: '暂无数据', actionLabel: '刷新' },
      global: {
        stubs: {
          'el-empty': {
            name: 'ElEmpty',
            props: ['description', 'imageSize'],
            template: '<div class="el-empty"><slot /></div>',
          },
          'el-button': {
            name: 'ElButton',
            props: ['type', 'plain'],
            template: '<button type="button"><slot /></button>',
          },
        },
      },
    })
    const results = await axe(wrapper.element, axeOptions)
    expect(results.violations).toEqual([])
  })

  it('StatusTag 没有可访问性问题', async () => {
    const wrapper = mount(StatusTag, {
      props: {
        value: 'OPEN',
        map: { OPEN: { labelKey: 'orders.statusValue.OPEN', type: 'success' } },
      },
      global: { plugins: [i18n], stubs: { 'el-tag': ElTagStub } },
    })
    const results = await axe(wrapper.element, axeOptions)
    expect(results.violations).toEqual([])
  })
})
