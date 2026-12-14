// Playwright E2E 骨架：登录 → 首页
//
// 依赖（不要修改 package.json，按需临时安装）：
//   npm i --no-save --no-package-lock @playwright/test
//   npx playwright install chromium
//
// 运行：
//   npx playwright test e2e/login.spec.js --reporter=list
//
// 需要本地已启动：
//   API       http://localhost:8080
//   BFF       http://localhost:8082
//   前端      http://localhost:5175
//
// 可用环境变量：
//   PORTAL_URL   前端地址，默认 http://localhost:5175
//   PORTAL_USER  登录用户，默认 ADMIN
//   PORTAL_PASS  登录密码，默认 123

import { test, expect } from '@playwright/test'

const BASE_URL = process.env.PORTAL_URL || 'http://localhost:5175'
const USERNAME = process.env.PORTAL_USER || 'ADMIN'
const PASSWORD = process.env.PORTAL_PASS || '123'

test.describe('登录', () => {
  test('登录后进入首页', async ({ page }) => {
    await page.goto(`${BASE_URL}/login`)

    // 登录卡片渲染完成（服务器列表请求也在此阶段发出）。
    await expect(page.locator('.login-card')).toBeVisible()

    // 服务器下拉：只有一个服务器时前端会自动选中；
    // 否则点开下拉选择第一项。
    const serverSelect = page.locator('.login-card .el-select')
    if (await serverSelect.isVisible()) {
      await serverSelect.click()
      const firstOption = page.locator('.el-select-dropdown__item:visible').first()
      if (await firstOption.isVisible().catch(() => false)) {
        await firstOption.click()
      } else {
        await page.keyboard.press('Escape')
      }
    }

    await page.locator('input[autocomplete="username"]').fill(USERNAME)
    await page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
    await page.locator('button.login-submit').click()

    // 登录成功后跳转首页（路由 /）。
    await expect(page).not.toHaveURL(/\/login/)
    await expect(page).toHaveURL(`${BASE_URL}/`)
    await expect(page.locator('.page-container')).toBeVisible()
  })
})
