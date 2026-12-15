/**
 * 通用字典：value 为后端原始值，labelKey 为 i18n key，type 为 el-tag 语义类型。
 * DictSelect 负责下拉选项，StatusTag 负责标签展示，页面不再各自维护映射。
 */

/** 单个字典项。 */
export interface DictItem {
  value: string
  labelKey: string
  type: string
}

export const DICTS = {
  ORDER_STATUS: [
    { value: 'OPEN', labelKey: 'orders.statusValue.OPEN', type: 'primary' },
    { value: 'SHIPPED', labelKey: 'orders.statusValue.SHIPPED', type: 'success' },
    { value: 'CLOSED', labelKey: 'orders.statusValue.CLOSED', type: 'info' },
  ],
  REQUEST_STATUS: [
    { value: 'PENDING', labelKey: 'access.statusValue.PENDING', type: 'warning' },
    { value: 'APPROVED', labelKey: 'access.statusValue.APPROVED', type: 'success' },
    { value: 'REJECTED', labelKey: 'access.statusValue.REJECTED', type: 'danger' },
    { value: 'CANCELLED', labelKey: 'access.statusValue.CANCELLED', type: 'info' },
  ],
  REQUEST_TYPE: [
    { value: 'GRANT', labelKey: 'access.requestTypeValue.GRANT', type: 'success' },
    { value: 'REVOKE', labelKey: 'access.requestTypeValue.REVOKE', type: 'warning' },
  ],
} satisfies Record<string, DictItem[]>

/** 字典名（DICTS 的键）。 */
export type DictName = keyof typeof DICTS

/**
 * 把字典数组转成 StatusTag 需要的对象映射：{ VALUE: { value, labelKey, type } }。
 * @param name 字典名
 */
export function dictMap(name: DictName): Record<string, DictItem> {
  return Object.fromEntries((DICTS[name] || []).map((item) => [item.value, item]))
}
