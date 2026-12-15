import { ref } from 'vue'
import { STORAGE_KEYS } from '../constants/storageKeys'
import { readJson, writeJson } from '../utils/storage'

/** 每个页面最多保留的筛选视图数量。 */
const MAX_VIEWS = 20

function normalizeView(raw) {
  if (!raw || typeof raw !== 'object') return null
  const name = String(raw.name || '').trim()
  const payload =
    raw.payload && typeof raw.payload === 'object' && !Array.isArray(raw.payload)
      ? raw.payload
      : null
  if (!name || !payload) return null
  return {
    id: String(raw.id || name),
    name,
    payload,
    createdAt: Number(raw.createdAt) || 0,
  }
}

function createId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

/**
 * 保存的筛选视图：按页面 key 存 localStorage，同一浏览器多页面互不影响。
 * payload 由调用页面决定（例如订单页存表单条件，查询页存库 / 表）。
 */
export function useSavedFilters(pageKey) {
  const views = ref(load())

  function load() {
    const all = readJson(STORAGE_KEYS.savedFilters, {})
    const list = all?.[pageKey]
    return Array.isArray(list) ? list.map(normalizeView).filter(Boolean) : []
  }

  function persist() {
    const all = readJson(STORAGE_KEYS.savedFilters, {})
    all[pageKey] = views.value
    writeJson(STORAGE_KEYS.savedFilters, all)
  }

  /** 同名视图覆盖旧视图，新视图排在最前。 */
  function save(name, payload) {
    const trimmed = String(name || '').trim()
    if (!trimmed) return null
    const existing = views.value.find((view) => view.name === trimmed)
    const view = {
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

  function remove(id) {
    views.value = views.value.filter((view) => view.id !== id)
    persist()
  }

  function find(id) {
    return views.value.find((view) => view.id === id) || null
  }

  return { views, save, remove, find }
}
