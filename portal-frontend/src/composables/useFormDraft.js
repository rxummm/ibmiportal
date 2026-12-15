import { nextTick, watch } from 'vue'
import { STORAGE_KEYS } from '../constants/storageKeys'
import { readJson, removeKey, writeJson } from '../utils/storage'

/** 草稿 storage key：项目前缀 + 表单标识（可带一条记录的 id）。 */
export function formDraftKey(scope, id = '') {
  return [STORAGE_KEYS.formDraftPrefix, scope, id].filter(Boolean).join(':')
}

/**
 * 表单草稿：把未提交的内容写入 localStorage，重新打开时恢复。
 *
 * @param {string | (() => string) | { value: string }} key 草稿 key（可以是 computed）
 * @param {object} form reactive 表单对象
 * @param {object} [options]
 * @param {string[] | null} [options.pick] 只保存这些字段（默认保存全部）
 * @param {() => boolean} [options.enabled] 返回 false 时暂停写入（例如对话框关闭时）
 * @param {number} [options.delay] 写入防抖毫秒数
 * @returns {{ restore: () => boolean, clear: () => void }}
 */
export function useFormDraft(key, form, options = {}) {
  const { pick = null, enabled = () => true, delay = 300 } = options
  let timer = null
  let suspended = false

  function resolveKey() {
    if (typeof key === 'function') return key()
    if (key && typeof key === 'object' && 'value' in key) return key.value
    return key
  }

  function collect() {
    if (!pick) return { ...form }
    return Object.fromEntries(pick.map((field) => [field, form[field]]))
  }

  function clearTimer() {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }

  /** 恢复草稿，返回是否恢复。恢复期间暂停写入，避免默认值覆盖草稿。 */
  function restore() {
    const storageKey = resolveKey()
    if (!storageKey) return false
    const saved = readJson(storageKey, null)
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return false

    suspended = true
    const fields = pick ? pick.filter((field) => field in saved) : Object.keys(saved)
    for (const field of fields) form[field] = saved[field]
    nextTick(() => {
      suspended = false
    })
    return true
  }

  function clear() {
    clearTimer()
    const storageKey = resolveKey()
    if (storageKey) removeKey(storageKey)
  }

  // 切换到另一条记录时丢弃上一条的待写入内容。
  watch(resolveKey, clearTimer)

  watch(
    () => collect(),
    (value) => {
      const storageKey = resolveKey()
      if (!storageKey || suspended || !enabled()) return
      clearTimer()
      timer = setTimeout(() => {
        timer = null
        // 防抖期间切换了 key：不要把手头的内容写到上一条记录名下。
        if (resolveKey() !== storageKey) return
        // 表单被清空时删除草稿，避免恢复出一份空内容。
        const empty = Object.values(value).every(
          (item) => item === '' || item === null || item === undefined,
        )
        if (empty) removeKey(storageKey)
        else writeJson(storageKey, value)
      }, delay)
    },
    { deep: true },
  )

  return { restore, clear }
}
