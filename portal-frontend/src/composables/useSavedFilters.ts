import { ref } from 'vue'
import type { Ref } from 'vue'
import { STORAGE_KEYS } from '../constants/storageKeys'
import { readJson, writeJson } from '../utils/storage'

/** 每个页面最多保留的筛选视图数量。 */
const MAX_VIEWS = 20

/** 一个已保存的筛选视图。 */
export interface SavedFilterView {
  id: string
  name: string
  payload: Record<string, unknown>
  createdAt: number
}

/** 已保存筛选视图的状态与操作。 */
export interface SavedFiltersController {
  views: Ref<SavedFilterView[]>
  save: (name: string, payload: Record<string, unknown>) => SavedFilterView | null
  remove: (id: string) => void
  find: (id: string) => SavedFilterView | null
}

function normalizeView(raw: unknown): SavedFilterView | null {
  if (!raw || typeof raw !== 'object') return null
  const item = raw as Record<string, unknown>
  const name = String(item.name || '').trim()
  const rawPayload = item.payload
  const payload =
    rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)
      ? (rawPayload as Record<string, unknown>)
      : null
  if (!name || !payload) return null
  return {
    id: String(item.id || name),
    name,
    payload,
    createdAt: Number(item.createdAt) || 0,
  }
}

function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

/**
 * 保存的筛选视图：按页面 key 存 localStorage，同一浏览器多页面互不影响。
 * payload 由调用页面决定（例如订单页存表单条件，查询页存库 / 表）。
 */
export function useSavedFilters(pageKey: string): SavedFiltersController {
  const views: Ref<SavedFilterView[]> = ref(load())

  function load(): SavedFilterView[] {
    const all = readJson<Record<string, unknown>>(STORAGE_KEYS.savedFilters, {})
    const list = all?.[pageKey]
    return Array.isArray(list)
      ? list
          .map(normalizeView)
          .filter((view): view is SavedFilterView => view !== null)
      : []
  }

  function persist(): void {
    const all = readJson<Record<string, unknown>>(STORAGE_KEYS.savedFilters, {})
    all[pageKey] = views.value
    writeJson(STORAGE_KEYS.savedFilters, all)
  }

  /** 同名视图覆盖旧视图，新视图排在最前。 */
  function save(name: string, payload: Record<string, unknown>): SavedFilterView | null {
    const trimmed = String(name || '').trim()
    if (!trimmed) return null
    const existing = views.value.find((view) => view.name === trimmed)
    const view: SavedFilterView = {
      id: existing?.id || createId(),
      name: trimmed,
      payload: { ...payload },
      createdAt: Date.now(),
    }
    if (existing) {
      views.value = views.value.map((item) => (item.id === existing.id ? view : item))
    } else {
      views.value = [view, ...views.value].slice(0, MAX_VIEWS)
    }
    persist()
    return view
  }

  function remove(id: string): void {
    views.value = views.value.filter((view) => view.id !== id)
    persist()
  }

  function find(id: string): SavedFilterView | null {
    return views.value.find((view) => view.id === id) || null
  }

  return { views, save, remove, find }
}
