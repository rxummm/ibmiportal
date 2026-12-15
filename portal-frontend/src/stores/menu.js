import { defineStore } from 'pinia'
import { fetchMenus } from '../api/portal'

/**
 * 菜单权限等级（后端 MenuNode.level）：
 * - 0：隐藏，后端不返回；
 * - 1：可见但无权限，只能展示，不能进入；
 * - 2：可用，正常渲染和跳转。
 */
export const MENU_LEVEL = {
  HIDDEN: 0,
  LOCKED: 1,
  USABLE: 2,
}

/** 兼容旧后端：没有 level 字段时视为可用。 */
export function menuLevel(item) {
  const level = Number(item?.level)
  return Number.isFinite(level) ? level : MENU_LEVEL.USABLE
}

/** 递归展开菜单树（含父节点）。 */
function flatten(items, out = []) {
  for (const item of items || []) {
    out.push(item)
    if (item.children?.length) flatten(item.children, out)
  }
  return out
}

/**
 * 动态菜单：完全来自 BFF 的 /portal/menus，
 * 不在前端硬编码任何菜单或 serverId。
 */
export const useMenuStore = defineStore('menu', {
  state: () => ({
    items: [],
    loaded: false,
    /** 菜单是否正在加载（首页首屏骨架屏使用） */
    loading: false,
  }),

  getters: {
    flat: (state) => flatten(state.items),
    /** 带 path 的叶子菜单，可用于首页模块卡片和 capability 判断。 */
    leafItems() {
      return this.flat.filter((item) => item.path)
    },
    paths() {
      return this.leafItems.map((item) => item.path)
    },
    /** 仅有权限进入（level=2）的菜单路径。 */
    usablePaths() {
      return this.leafItems
        .filter((item) => menuLevel(item) === MENU_LEVEL.USABLE)
        .map((item) => item.path)
    },
  },

  actions: {
    async load() {
      this.loading = true
      try {
        const menus = await fetchMenus()
        this.items = Array.isArray(menus) ? menus : []
        this.loaded = true
        return this.items
      } finally {
        this.loading = false
      }
    },

    setMenus(items) {
      this.items = Array.isArray(items) ? items : []
      this.loaded = true
    },

    findByPath(path) {
      return this.flat.find((item) => item.path === path)
    },

    /** 菜单等级；路径不在菜单中返回 null（区别于 level=0）。 */
    levelOf(path) {
      const item = this.findByPath(path)
      return item ? menuLevel(item) : null
    },

    /** 菜单是否可见（level >= 1），用于服务器能力判断。 */
    hasPath(path) {
      const level = this.levelOf(path)
      return level !== null && level >= MENU_LEVEL.LOCKED
    },

    isUsable(path) {
      return this.levelOf(path) === MENU_LEVEL.USABLE
    },

    isLocked(path) {
      return this.levelOf(path) === MENU_LEVEL.LOCKED
    },

    clear() {
      this.items = []
      this.loaded = false
      this.loading = false
    },
  },
})
