import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive, ref } from 'vue'
import { formDraftKey, useFormDraft } from '../useFormDraft'

describe('useFormDraft', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useRealTimers()
  })

  it('persists and restores a draft per key', async () => {
    vi.useFakeTimers()
    const id = ref('A')
    const form = reactive({ reason: '', other: '' })
    const { restore } = useFormDraft(() => formDraftKey('access', id.value), form, {
      pick: ['reason'],
    })

    form.reason = 'need access'
    await nextTick()
    vi.advanceTimersByTime(300)
    expect(JSON.parse(localStorage.getItem(formDraftKey('access', 'A')))).toEqual({
      reason: 'need access',
    })

    form.reason = ''
    id.value = 'B'
    await nextTick()
    expect(restore()).toBe(false)

    id.value = 'A'
    await nextTick()
    expect(restore()).toBe(true)
    expect(form.reason).toBe('need access')
  })

  it('skips writes while disabled and removes empty drafts', async () => {
    vi.useFakeTimers()
    const form = reactive({ reason: '' })
    const enabled = ref(false)
    useFormDraft('draft-x', form, { enabled: () => enabled.value })

    form.reason = 'hidden'
    await nextTick()
    vi.advanceTimersByTime(300)
    expect(localStorage.getItem('draft-x')).toBeNull()

    enabled.value = true
    form.reason = 'saved'
    await nextTick()
    vi.advanceTimersByTime(300)
    expect(localStorage.getItem('draft-x')).toContain('saved')

    form.reason = ''
    await nextTick()
    vi.advanceTimersByTime(300)
    expect(localStorage.getItem('draft-x')).toBeNull()
  })
})
