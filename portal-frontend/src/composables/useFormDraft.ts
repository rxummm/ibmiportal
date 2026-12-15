import { nextTick, watch } from 'vue'
import { STORAGE_KEYS } from '../constants/storageKeys'
import { readJson, removeKey, writeJson } from '../utils/storage'

/** 草稿 key：字符串、getter 或 computed。 */
export type FormDraftKey = string | (() => string) | { value: string }

/** useFormDraft 的可选参数。 */
export interface FormDraftOptions {
  /** 只保存这些字段（默认保存全部）。 */
  pick?: string[] | null
  /** 返回 false 时暂停写入（例如对话框关闭时）。 */
  enabled?: () => boolean
  /** 写入防抖毫秒数。 */
  delay?: number
}

/** 草稿控制器。 */
export interface FormDraftController {
  restore: () => boolean
  clear: () => void
}

/** 可被草稿读写的表单对象（reactive）。 */
export type DraftForm = Record<string, unknown>

/** 草稿 storage key：项目前缀 + 表单标识（可带一条记录的 id）。 */
export function formDraftKey(scope: string, id = ''): string {
  return [STORAGE_KEYS.formDraftPrefix, scope, id].filter(Boolean).join(':')
}

/**
 * 表单草稿：把未提交的内容写入 localStorage，重新打开时恢复。
 */
export function useFormDraft(
  key: FormDraftKey,
  form: DraftForm,
  options: FormDraftOptions = {},
): FormDraftController {
  const { pick = null, enabled = () => true, delay = 300 } = options
  let timer: ReturnType<typeof setTimeout> | null = null
  let suspended = false

  function resolveKey(): string {
    if (typeof key === 'function') return key()
    if (typeof key === 'string') return key
    return key.value
  }

  function collect(): Record<string, unknown> {
    if (!pick) return { ...form }
    return Object.fromEntries(pick.map((field) => [field, form[field]]))
  }

  function clearTimer(): void {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }

  /** 恢复草稿，返回是否恢复。恢复期间暂停写入，避免默认值覆盖草稿。 */
  function restore(): boolean {
    const storageKey = resolveKey()
    if (!storageKey) return false
    const saved = readJson<Record<string, unknown> | null>(storageKey, null)
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return false

    suspended = true
    const fields = pick ? pick.filter((field) => field in saved) : Object.keys(saved)
    for (const field of fields) form[field] = saved[field]
    nextTick(() => {
      suspended = false
    })
    return true
  }

  function clear(): void {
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
