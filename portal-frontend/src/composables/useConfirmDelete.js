import { ElMessageBox } from 'element-plus'
import { i18n } from '../i18n'

/**
 * 二次确认删除框：确认返回 true，取消 / 关闭返回 false（不向外抛异常）。
 * 文案由调用方用 t() 生成，按钮文字与默认标题走全局 i18n。
 * @param {string} message 提示内容
 * @param {string} [title] 标题，缺省为「删除确认」
 * @returns {Promise<boolean>}
 */
export async function confirmDelete(message, title) {
  try {
    await ElMessageBox.confirm(message, title || i18n.global.t('common.deleteTitle'), {
      type: 'warning',
      confirmButtonText: i18n.global.t('common.delete'),
      cancelButtonText: i18n.global.t('common.cancel'),
    })
    return true
  } catch {
    return false
  }
}
