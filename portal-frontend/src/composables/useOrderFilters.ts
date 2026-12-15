import { computed, nextTick, onActivated, reactive, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from '../constants/pagination'
import { useSavedFilters } from './useSavedFilters'
import type { SavedFilterView } from './useSavedFilters'

/** 表单里的原始筛选值（输入框都是字符串）。 */
export interface OrderFilterForm {
  status: string
  customerId: string
  orderId: string
  minAmount: string
  maxAmount: string
}

/** 只包含有值条件的查询参数。 */
export type OrderFilters = {
  status?: string
  customerId?: string
  orderId?: string
  minAmount?: number
  maxAmount?: number
}

/** RecordTable 通过 defineExpose 暴露的查询方法。 */
export interface OrderTableSearch {
  search: (filters?: Record<string, unknown>, page?: number) => Promise<void>
}

/** 分页模式：pagination 保持页码分页；loadMore 使用 keyset 游标追加数据。 */
export type OrderPaginationMode = 'pagination' | 'loadMore'

export function createOrderFilters(): OrderFilterForm {
  return { status: '', customerId: '', orderId: '', minAmount: '', maxAmount: '' }
}

function queryString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** URL 里的 page 从 1 开始，表格内部从 0 开始。 */
function queryPage(value: unknown): number {
  const parsed = Number.parseInt(String(value ?? ''), 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed - 1 : 0
}

function querySize(value: unknown): number {
  const parsed = Number.parseInt(String(value ?? ''), 10)
  return PAGE_SIZES.includes(parsed) ? parsed : DEFAULT_PAGE_SIZE
}

function toAmount(value: unknown): number | undefined {
  if (value === '' || value === null || value === undefined) return undefined
  const amount = Number(value)
  return Number.isFinite(amount) ? amount : undefined
}

/**
 * 订单筛选状态：表单、已保存视图、URL 同步与分页模式。
 * 查询本身通过 tableRef 调用 RecordTable 暴露的 search()。
 */
export function useOrderFilters(options: { tableRef: Ref<OrderTableSearch | null> }) {
  const { t } = useI18n()
  const route = useRoute()
  const router = useRouter()

  const form = reactive<OrderFilterForm>(createOrderFilters())
  const page = ref(0)
  const size = ref(DEFAULT_PAGE_SIZE)
  const paginationMode = ref<OrderPaginationMode>('pagination')
  // 前端快速筛选：只过滤已加载的数据，不请求后端。
  const quickTerm = ref('')

  /* ---------------- 保存的筛选视图 ---------------- */
  const { views: savedViews, save: saveView, remove: removeView } = useSavedFilters('orders')
  const appliedViewId = ref('')

  function filtersEqual(
    a: Record<string, unknown> | null | undefined,
    b: Record<string, unknown> | null | undefined,
  ) {
    return Object.keys(createOrderFilters()).every(
      (key) => String(a?.[key] ?? '') === String(b?.[key] ?? ''),
    )
  }

  /** 手动修改条件后再查询时，清除不再匹配的已选视图。 */
  function syncAppliedView() {
    const view = savedViews.value.find((item) => item.id === appliedViewId.value)
    if (view && !filtersEqual(form, view.payload)) appliedViewId.value = ''
  }

  function handleSaveView(name: string) {
    const view = saveView(name, { ...form })
    if (view) appliedViewId.value = view.id
    ElMessage.success(t('savedFilters.saved'))
  }

  function handleApplyView(view: SavedFilterView) {
    Object.assign(form, createOrderFilters(), view.payload || {})
    appliedViewId.value = view.id
    handleSearch()
  }

  async function handleRemoveView(view: SavedFilterView) {
    try {
      await ElMessageBox.confirm(
        t('savedFilters.deleteConfirm', { name: view.name }),
        t('savedFilters.deleteTitle'),
        {
          type: 'warning',
          confirmButtonText: t('savedFilters.delete'),
          cancelButtonText: t('common.cancel'),
        },
      )
    } catch {
      return
    }
    removeView(view.id)
    if (appliedViewId.value === view.id) appliedViewId.value = ''
    ElMessage.success(t('savedFilters.deleted'))
  }

  /* ---------------- URL query 同步 ---------------- */
  /** 进入页面时从 URL 恢复筛选条件、页码、每页条数和分页模式。 */
  function restoreFromUrl() {
    const query = route.query
    Object.assign(form, {
      status: queryString(query.status),
      customerId: queryString(query.customerId),
      orderId: queryString(query.orderId),
      minAmount: queryString(query.minAmount),
      maxAmount: queryString(query.maxAmount),
    })
    page.value = queryPage(query.page)
    size.value = querySize(query.size)
    paginationMode.value = query.mode === 'loadMore' ? 'loadMore' : 'pagination'
    // 加载更多模式没有页码，避免把无意义的 page 留在 URL 里。
    if (paginationMode.value === 'loadMore') page.value = 0
  }

  function buildQuery() {
    const query: Record<string, string> = {}
    if (form.status) query.status = form.status
    const customerId = (form.customerId || '').trim()
    if (customerId) query.customerId = customerId
    const orderId = (form.orderId || '').trim()
    if (orderId) query.orderId = orderId
    if (form.minAmount !== '' && form.minAmount !== null) query.minAmount = String(form.minAmount)
    if (form.maxAmount !== '' && form.maxAmount !== null) query.maxAmount = String(form.maxAmount)
    if (page.value > 0 && paginationMode.value === 'pagination') {
      query.page = String(page.value + 1)
    }
    if (size.value !== DEFAULT_PAGE_SIZE) query.size = String(size.value)
    if (paginationMode.value !== 'pagination') query.mode = paginationMode.value
    return query
  }

  function querySignature(query: Record<string, unknown>) {
    return Object.keys(query)
      .filter((key) => query[key] !== undefined && query[key] !== null && query[key] !== '')
      .sort()
      .map((key) => `${key}=${query[key]}`)
      .join('&')
  }

  let suppressUrlSync = false

  /** 用 replace 回写 URL：筛选 / 翻页不新增历史记录，刷新后仍可恢复。 */
  function syncUrl() {
    if (suppressUrlSync) return
    const next = buildQuery()
    if (querySignature(next) === querySignature(route.query)) return
    router.replace({ query: next })
  }

  watch([page, size, paginationMode, form], syncUrl, { deep: true })

  restoreFromUrl()

  // keep-alive 重新进入时把当前状态同步回 URL（例如从标签栏切回）。
  onActivated(syncUrl)

  /** 只把有值的条件交给后端，空输入不参与查询。 */
  function normalizeFilters(): OrderFilters {
    const filters: OrderFilters = {
      status: form.status || undefined,
      customerId: (form.customerId || '').trim() || undefined,
      orderId: (form.orderId || '').trim() || undefined,
      minAmount: toAmount(form.minAmount),
      maxAmount: toAmount(form.maxAmount),
    }
    return Object.fromEntries(
      Object.entries(filters).filter(([, value]) => value !== undefined),
    ) as OrderFilters
  }

  /** 金额区间校验：查询与导出共用，避免导出非法条件。 */
  function filtersValid(filters: OrderFilters) {
    if (
      filters.minAmount !== undefined &&
      filters.maxAmount !== undefined &&
      filters.minAmount > filters.maxAmount
    ) {
      ElMessage.warning(t('orders.amountRangeInvalid'))
      return false
    }
    return true
  }

  /** 首次挂载时从 URL 恢复的筛选条件（RecordTable 只在初始化时读取）。 */
  const initialFilters = normalizeFilters()

  function handleSearch() {
    const filters = normalizeFilters()
    if (!filtersValid(filters)) return
    syncAppliedView()
    quickTerm.value = ''
    options.tableRef.value?.search(filters, 0)
  }

  /** 状态筛选变化后立即查询（与原先 el-select 的 change 行为一致）。 */
  function handleStatusChange(value: string | number | boolean) {
    form.status = value === undefined || value === null ? '' : String(value)
    handleSearch()
  }

  /** 重置：清空筛选条件、页码和 URL query。 */
  function handleReset() {
    Object.assign(form, createOrderFilters())
    appliedViewId.value = ''
    quickTerm.value = ''
    page.value = 0
    suppressUrlSync = true
    router.replace({ query: {} })
    nextTick(() => {
      suppressUrlSync = false
    })
    options.tableRef.value?.search({}, 0)
  }

  /** 切换分页模式后页码失去意义，回到第一页。 */
  function handleModeChange(value: unknown) {
    if (value === 'loadMore') page.value = 0
  }

  const hasActiveFilters = computed(() =>
    Object.values(form).some((value) => value !== '' && value !== null && value !== undefined),
  )

  return {
    form,
    page,
    size,
    paginationMode,
    quickTerm,
    savedViews,
    appliedViewId,
    initialFilters,
    hasActiveFilters,
    normalizeFilters,
    filtersValid,
    handleSearch,
    handleStatusChange,
    handleReset,
    handleModeChange,
    handleSaveView,
    handleApplyView,
    handleRemoveView,
  }
}
