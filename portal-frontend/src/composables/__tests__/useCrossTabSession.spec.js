import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { STORAGE_KEYS } from '../../constants/storageKeys'
import { useSessionStore } from '../../stores/session'
import { expiresInSeconds, useCrossTabSession } from '../useCrossTabSession'

const { replaceMock } = vi.hoisted(() => ({ replaceMock: vi.fn() }))

vi.mock('vue-router', () => ({
  useRouter: () => ({
    currentRoute: { value: { name: 'home' } },
    replace: replaceMock,
  }),
}))

let pinia

function mountSync() {
  return mount(
    defineComponent({
      setup() {
        useCrossTabSession()
        return () => h('div')
      },
    }),
    { global: { plugins: [pinia] } },
  )
}

function dispatchStorage(payload) {
  window.dispatchEvent(
    new StorageEvent('storage', {
      key: STORAGE_KEYS.sessionSync,
      newValue: JSON.stringify(payload),
    }),
  )
}

describe('useCrossTabSession', () => {
  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    replaceMock.mockReset()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('computes remaining seconds from an expiry timestamp', () => {
    expect(expiresInSeconds('2026-01-01T00:02:00Z')).toBe(120)
    expect(expiresInSeconds('2025-12-31T23:59:00Z')).toBe(0)
    expect(expiresInSeconds('not-a-date')).toBe(0)
  })

  it('applies a renewed expiry received from another tab', () => {
    const session = useSessionStore()
    session.user = {
      username: 'USER01',
      serverId: 'SRV1',
      servers: ['SRV1'],
      scope: '',
      expiresAt: '2026-01-01T00:01:00Z',
    }

    const wrapper = mountSync()
    dispatchStorage({
      type: 'renewed',
      expiresAt: '2026-01-01T00:05:00Z',
      source: 'other-tab',
      at: Date.now(),
    })

    expect(session.expiresAt).toBe('2026-01-01T00:05:00.000Z')
    wrapper.unmount()
  })

  it('clears the session and returns to login on a remote logout', () => {
    const session = useSessionStore()
    session.user = {
      username: 'USER01',
      serverId: 'SRV1',
      servers: ['SRV1'],
      scope: '',
      expiresAt: '2026-01-01T00:05:00Z',
    }

    const wrapper = mountSync()
    dispatchStorage({ type: 'logout', source: 'other-tab', at: Date.now() })

    expect(session.user).toBeNull()
    expect(replaceMock).toHaveBeenCalledWith({ name: 'login' })
    wrapper.unmount()
  })

  it('ignores its own broadcasts and malformed messages', () => {
    const session = useSessionStore()
    session.user = {
      username: 'USER01',
      serverId: 'SRV1',
      servers: ['SRV1'],
      scope: '',
      expiresAt: '2026-01-01T00:05:00Z',
    }

    const wrapper = mountSync()
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: STORAGE_KEYS.sessionSync,
        newValue: '{not-json',
      }),
    )
    dispatchStorage({ type: 'unknown', source: 'other-tab' })

    expect(session.user).not.toBeNull()
    wrapper.unmount()
  })
})
