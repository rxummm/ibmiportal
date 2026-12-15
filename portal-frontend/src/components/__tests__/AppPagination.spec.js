import { describe, expect, it } from 'vitest'
import { h } from 'vue'
import { mount } from '@vue/test-utils'
import AppPagination from '../AppPagination.vue'

const PaginationStub = {
  name: 'ElPagination',
  props: ['total', 'pageSize', 'pageSizes', 'currentPage', 'background', 'layout'],
  emits: ['current-change', 'size-change'],
  render() {
    return h('div', { class: 'pagination-stub' })
  },
}

function mountPagination(props) {
  return mount(AppPagination, {
    props,
    global: { stubs: { 'el-pagination': PaginationStub } },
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
    wrapper.findComponent(PaginationStub).vm.$emit('size-change', 50)
    expect(wrapper.emitted('update:size')).toEqual([[50]])
    expect(wrapper.emitted('update:page')).toEqual([[0]])
  })
})
