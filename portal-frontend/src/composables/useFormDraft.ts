import { nextTick, watch } from 'vue'
import { STORAGE_KEYS } from '../constants/storageKeys'
import { readJson, removeKey, writeJson } from '../utils/storage'
import { useTimeout } from './useTimeout'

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
  let suspended = false

  // 待写入的草稿：防抖期间只保留最后一次内容。
  let pending: { storageKey: string; value: Record<string, unknown> } | null = null

  function resolveKey(): string {
    if (typeof key === 'function') return key()
    if (typeof key === 'string') return key
    return key.value
  }

  function collect(): Record<string, unknown> {
    if (!pick) return { ...form }
    return Object.fromEntries(pick.map((field) => [field, form[field]]))
  }

  // 组件卸载 / keep-alive 停用时自动清理待写入的定时器。
  const persist = useTimeout(
    () => {
      const job = pending
      pending = null
      if (!job) return
      // 防抖期间切换了 key：不要把手头的内容写到上一条记录名下。
      if (resolveKey() !== job.storageKey) return
      // 表单被清空时删除草稿，避免恢复出一份空内容。
      const empty = Object.values(job.value).every(
        (item) => item === '' || item === null || item === undefined,
      )
      if (empty) removeKey(job.storageKey)
      else writeJson(job.storageKey, job.value)
    },
    delay,
    { immediate: false },
  )

  function clearTimer(): void {
    pending = null
    persist.stop()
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
      pending = { storageKey, value }
      persist.start()
    },
    { deep: true },
  )

  return { restore, clear }
}
