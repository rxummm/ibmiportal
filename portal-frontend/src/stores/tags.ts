import { defineStore } from 'pinia'
import { STORAGE_KEYS } from '../constants/storageKeys'
import { readJson, removeKey, writeJson } from '../utils/storage'

/** 一个已访问标签：{ path, titleKey, icon?, affix?, cacheName? }。 */
export interface TagView {
  path: string
  titleKey?: string
  icon?: string
  affix?: boolean
  cacheName?: string
}

interface TagsState {
  visitedViews: TagView[]
  cachedViews: string[]
  refreshKeys: Record<string, number>
}

/**
 * 固定标签：首页。标题存 titleKey，切换语言时随渲染重新翻译。
 * affix 标签不持久化，也不可关闭。
 */
const AFFIX_VIEWS: TagView[] = [{ path: '/', titleKey: 'menu.home', affix: true }]

function affixViews(): TagView[] {
  return AFFIX_VIEWS.map((view) => ({ ...view }))
}

function loadVisited(): TagView[] {
  const saved = readJson(STORAGE_KEYS.visitedViews, []) as TagView[]
  return Array.isArray(saved)
    ? saved.filter((view) => view && view.path && !view.affix && view.path !== '/')
    : []
}

/** 只持久化非固定标签；固定标签每次启动由 AFFIX_VIEWS 重建。 */
function persist(views: TagView[]): void {
  writeJson(
    STORAGE_KEYS.visitedViews,
    views.filter((view) => !view.affix),
  )
}

export const useTagsStore = defineStore('tags', {
  state: (): TagsState => ({
    /** 已访问标签：{ path, titleKey, icon?, affix?, cacheName? } */
    visitedViews: [...affixViews(), ...loadVisited()],
    /** 需要 keep-alive 的组件名 */
    cachedViews: [],
    /** path -> 自增版本号，用于强制重建组件 */
    refreshKeys: {},
  }),

  actions: {
    /** 用当前路由表对账持久化标签的缓存声明。 */
    init(resolveMeta?: (path: string) => { cacheName?: string } | null): void {
      const views: TagView[] = this.visitedViews
      const saved = views
        .filter((view) => !view.affix)
        .map((view) => {
          const meta = resolveMeta ? resolveMeta(view.path) : null
          return { ...view, cacheName: meta?.cacheName || undefined }
        })
      this.visitedViews = [...affixViews(), ...saved]
      this.syncCache()
    },

    addView(view: TagView): void {
      const views: TagView[] = this.visitedViews
      const existing = views.find((item) => item.path === view.path)
      if (existing) {
        let changed = false
        if (view.icon && !existing.icon) {
          existing.icon = view.icon
          changed = true
        }
        if (view.cacheName && !existing.cacheName) {
          existing.cacheName = view.cacheName
          changed = true
        }
        if (changed) this.syncCache()
        return
      }
      const next = { ...view }
      if (next.affix) {
        const lastAffix = views.reduce((acc, item, index) => (item.affix ? index : acc), -1)
        this.visitedViews.splice(lastAffix + 1, 0, next)
      } else {
        this.visitedViews.push(next)
      }
      persist(this.visitedViews)
      this.syncCache()
    },

    syncCache(): void {
      const views: TagView[] = this.visitedViews
      this.cachedViews = views
        .map((view) => view.cacheName)
        .filter((name): name is string => Boolean(name))
    },

    isAffix(view?: TagView | null): boolean {
      return Boolean(view?.affix)
    },

    /** 关闭标签，返回关闭后应该跳转的路径（未关闭固定标签时）。 */
    closeView(view: TagView): string | null {
      const views: TagView[] = this.visitedViews
      const index = views.findIndex((item) => item.path === view.path)
      if (index === -1 || this.visitedViews[index].affix) return null
      this.visitedViews.splice(index, 1)
      persist(this.visitedViews)
      this.syncCache()
      const remaining = this.visitedViews
      return remaining.length ? remaining[Math.min(index, remaining.length - 1)].path : '/'
    },

    closeOthers(view: TagView): void {
      const views: TagView[] = this.visitedViews
      this.visitedViews = views.filter((item) => item.path === view.path || item.affix)
      persist(this.visitedViews)
      this.syncCache()
    },

    closeAll(): string {
      const views: TagView[] = this.visitedViews
      this.visitedViews = views.filter((item) => item.affix)
      persist(this.visitedViews)
      this.syncCache()
      return this.visitedViews[0]?.path || '/'
    },

    refreshView(view: Pick<TagView, 'path'>): void {
      const key = view.path
      this.refreshKeys[key] = (this.refreshKeys[key] || 0) + 1
    },

    clear(): void {
      this.visitedViews = affixViews()
      this.cachedViews = []
      this.refreshKeys = {}
      removeKey(STORAGE_KEYS.visitedViews)
    },
  },
})
