import { describe, expect, it } from 'vitest'
import { h } from 'vue'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import StatusTag from '../StatusTag.vue'
import zhCN from '../../i18n/zh-CN.json'

const i18n = createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } })

const ElTagStub = {
  name: 'ElTag',
  props: ['type', 'size'],
  render() {
    return h('span', { class: 'el-tag-stub', 'data-type': this.type }, this.$slots.default?.())
  },
}

function mountTag(props) {
  return mount(StatusTag, {
    props,
    global: { plugins: [i18n], stubs: { 'el-tag': ElTagStub } },
  })
}

describe('StatusTag', () => {
  it('maps a status to its i18n label and tag type', () => {
    const wrapper = mountTag({
      value: 'OPEN',
      map: { OPEN: { labelKey: 'orders.statusValue.OPEN', type: 'success' } },
    })
    expect(wrapper.text()).toBe('开放')
    expect(wrapper.find('.el-tag-stub').attributes('data-type')).toBe('success')
  })

  it('accepts a plain string mapping and keeps the raw label', () => {
    const wrapper = mountTag({ value: 'PENDING', map: { PENDING: 'warning' } })
    expect(wrapper.text()).toBe('PENDING')
    expect(wrapper.find('.el-tag-stub').attributes('data-type')).toBe('warning')
  })

  it('falls back to info when the value is not mapped', () => {
    const wrapper = mountTag({ value: 'UNKNOWN', map: {} })
    expect(wrapper.text()).toBe('UNKNOWN')
    expect(wrapper.find('.el-tag-stub').attributes('data-type')).toBe('info')
  })

  it('shows a placeholder for an empty value', () => {
    const wrapper = mountTag({ value: '' })
    expect(wrapper.text()).toBe('-')
  })
})
