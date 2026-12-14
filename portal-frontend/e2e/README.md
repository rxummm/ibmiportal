# E2E 测试（Playwright）

`login.spec.js` 是“登录 → 首页”的 E2E 骨架。

> 本项目 `package.json` 暂未引入 Playwright，这里也不接入 CI。
> 需要跑的时候按下面的方式临时安装，不要提交依赖变更。

## 1. 启动依赖服务（各一个终端）

| 服务 | 目录 | 端口 |
|---|---|---|
| REST API | `D:\AS400\ibmirestapi\api` | 8080 |
| 门户 BFF | `D:\AS400\ibmiportal\portal-backend` | 8082 |
| 门户前端 | `D:\AS400\ibmiportal\portal-frontend` | 5175 |

```powershell
cd D:\AS400\ibmirestapi\api;              mvn spring-boot:run
cd D:\AS400\ibmiportal\portal-backend;    mvn spring-boot:run
cd D:\AS400\ibmiportal\portal-frontend;   npm run dev
```

前端 dev server 会把 `/portal` 代理到 8082，所以三个服务都必须启动。

## 2. 安装并运行

```powershell
cd D:\AS400\ibmiportal\portal-frontend
npm i --no-save --no-package-lock @playwright/test
npx playwright install chromium
npx playwright test e2e/login.spec.js --reporter=list
```

## 3. 可配置项

| 环境变量 | 默认值 | 说明 |
|---|---|---|
| `PORTAL_URL` | `http://localhost:5175` | 前端地址 |
| `PORTAL_USER` | `ADMIN` | 登录用户 |
| `PORTAL_PASS` | `123` | 登录密码 |

示例：

```powershell
$env:PORTAL_USER='USER1'; $env:PORTAL_PASS='user-pass'
npx playwright test e2e/login.spec.js
```

## 4. 说明

- 测试使用真实后端，不做 mock，因此需要可登录的测试账号和可用的服务器。
- 选择器基于 Element Plus 的结构（`.login-card`、`input[autocomplete=...]`、`button.login-submit`），
  如果登录页改版需要同步调整。
- 失败时 Playwright 会生成 trace/screenshot，可加 `--trace on` 运行。
