# E2E 测试

本项目暂未接入 Playwright（或其它 E2E 框架）：

- `package.json` 没有 Playwright 依赖，也没有 `test:e2e` 脚本；
- 这里不接入 CI。

原先的 `login.spec.js` 骨架依赖临时安装的 Playwright 和三个本地服务，长期无法直接运行，
已删除，避免留下“看似可跑、实际跑不起来”的测试。

## 以后要接入时

1. 添加 devDependencies：`@playwright/test`，并执行 `npx playwright install chromium`。
2. 在 `package.json` 增加脚本，例如 `"test:e2e": "playwright test e2e"`。
3. 编写用例前先启动 REST API（8080）、门户 BFF（8082）和前端 dev server（5175）；
   前端 dev server 会把 `/portal` 代理到 BFF。
4. 如需在 CI 运行，再单独评估服务启动方式与测试账号。
