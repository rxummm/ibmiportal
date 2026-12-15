import { describe, expect, it } from 'vitest'
import router from '../index'

// 公共页：无需登录，匿名和已登录用户都应落在 PublicLayout 下。
const publicPaths = ['/403', '/500', '/missing/page']

describe('router', () => {
  it.each(publicPaths)('%s is a public route', (path) => {
    const resolved = router.resolve(path)
    expect(resolved.name).toBeTruthy()
    expect(resolved.meta.requiresAuth).toBeFalsy()
    expect(resolved.meta.public).toBe(true)
  })

  it('keeps application pages behind authentication', () => {
    for (const path of ['/', '/orders', '/data', '/customers', '/monitor', '/help', '/about']) {
      expect(router.resolve(path).meta.requiresAuth).toBe(true)
    }
  })

  it('resolves the login page outside the public layout', () => {
    const resolved = router.resolve('/login')
    expect(resolved.name).toBe('login')
    expect(resolved.meta.public).toBeFalsy()
  })
})
