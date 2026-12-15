import { describe, expect, it } from 'vitest'
import { h } from 'vue'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zhCN from '../../i18n/zh-CN.json'
import AppPagination from '../AppPagination.vue'

const i18n = createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } })

const PaginationStub = {
  name: 'ElPagination',
  props: ['total', 'pageSize', 'currentPage', 'background', 'layout'],
  emits: ['current-change'],
  render() {
    return h('div', { class: 'pagination-stub' })
  },
}

const SelectStub = {
  name: 'ElSelect',
  props: ['modelValue', 'ariaLabel'],
  emits: ['update:model-value'],
  render() {
    return h('div', { class: 'select-stub' })
  },
}

function mountPagination(props) {
  return mount(AppPagination, {
    props,
    global: {
      plugins: [i18n],
      stubs: { 'el-pagination': PaginationStub, 'el-select': SelectStub, 'el-option': true },
    },
  })
}

describe('AppPagination', () => {
  it('converts the 0-based page into the 1-based Element Plus page', () => {
    const wrapper = mountPagination({ total: 100, page: 2, size: 20 })
    const pagination = wrapper.findComponent(PaginationStub)
    expect(pagination.props('currentPage')).toBe(3)
    expect(pagination.props('total')).toBe(100)
    expect(pagination.props('pageSize')).toBe(20)
  })

  it('emits a 0-based page when the page changes', () => {
    const wrapper = mountPagination({ total: 100, page: 0, size: 10 })
    wrapper.findComponent(PaginationStub).vm.$emit('current-change', 5)
    expect(wrapper.emitted('update:page')).toEqual([[4]])
  })

  it('returns to the first page when the page size changes', () => {
    const wrapper = mountPagination({ total: 100, page: 3, size: 10 })
    wrapper.findComponent(SelectStub).vm.$emit('update:model-value', 50)
    expect(wrapper.emitted('update:size')).toEqual([[50]])
    expect(wrapper.emitted('update:page')).toEqual([[0]])
  })
})
