import { ref } from 'vue'

/**
 * 列表分页状态：page 从 0 开始，与 AppPagination / DataTable 的 update:page 一致。
 * 返回的 handler 可直接绑定到组件事件，loading 由调用方在请求前后维护。
 * @param {{ pageSize?: number, initialPage?: number, total?: number }} [options]
 */
export function useTablePage(options = {}) {
  const { pageSize = 10, initialPage = 0, total: initialTotal = 0 } = options

  const page = ref(initialPage)
  const size = ref(pageSize)
  const total = ref(initialTotal)
  const loading = ref(false)

  /** 接收 0 起页码。 */
  function handlePageChange(nextPage) {
    page.value = Math.max(Number(nextPage) || 0, 0)
  }

  /** 每页条数变化后回到第一页。 */
  function handleSizeChange(nextSize) {
    size.value = Number(nextSize) || pageSize
    page.value = 0
  }

  /** 筛选条件变化、数据变少时回到第一页。 */
  function resetPage() {
    page.value = 0
  }

  return { page, size, total, loading, handlePageChange, handleSizeChange, resetPage }
}
