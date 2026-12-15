/**
 * 后端 MENU.TITLE_KEY 会下发的内置 key。
 *
 * 菜单标题由数据驱动（见 ibmirestapi 的 ControlSchemaService.seedDefaultMenus 与
 * db/control/V*.sql），源码里没有静态的 t() 调用，因此 check-i18n 需要这份清单
 * 来保证 zh-CN / en-US 两个语言包都覆盖到。
 *
 * 新增后端内置菜单 / 操作权限时同步更新这里。
 */
export const BACKEND_MENU_KEYS = [
  // 一级菜单
  'menu.home',
  'menu.data',
  'menu.query',
  'menu.orders',
  'menu.customers',
  'menu.calendar',
  // 订单操作权限
  'orders.action.edit',
  'orders.action.delete',
  'orders.action.export',
  'orders.action.import',
  // 日历操作权限
  'calendar.action.sync',
  'calendar.action.event',
] as const

export type BackendMenuKey = (typeof BACKEND_MENU_KEYS)[number]
