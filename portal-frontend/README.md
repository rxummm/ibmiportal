# ibmiportal-frontend

IBM i 用户门户前端：普通用户选择服务器、用 IBM i 账号登录，登录后按服务器能力动态渲染菜单。

技术栈：Vue 3 + Vite + Element Plus + Pinia + Vue Router + vue-i18n + axios。

## 开发

```bash
npm install
npm run dev      # http://localhost:5175
npm run build    # 产物在 dist/
npm run check    # i18n key 门禁
```

开发服务器把 `/portal` 代理到门户 BFF：`http://localhost:8082`（见 `vite.config.js`）。

### 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `VITE_SESSION_WARN_SECONDS` | `120` | 会话到期前多少秒弹出“继续使用 / 退出”的续期提醒；到期后仍会自动登出。可在 `.env.local` 中覆盖。 |

复制示例文件后按需修改（`.env.local` 不会被提交）：

```bash
cp .env.example .env.local
```

## 生成类型

`src/types/api.d.ts` 由 `contracts/openapi.json` 生成，不要手改：

```bash
npm run gen:api     # 重新生成
npm run verify:api  # 生成后检查是否有未提交的漂移（CI 使用）
```

## 目录

```
src/
├── api/          # http 实例、portal 会话接口、data 数据接口
├── components/   # 菜单递归渲染、图标、服务器下拉、分页表格、页头
├── composables/  # useTheme（明暗 + 主题色）
├── constants/    # localStorage key 登记
├── i18n/         # zh-CN / en-US 语言包
├── layouts/      # PortalLayout（可折叠侧栏 + 顶栏 + 面包屑）
├── router/       # 静态路由 + 登录守卫
├── stores/       # session（会话）、menu（动态菜单）
├── styles/       # theme / common / responsive / index（--app-* 变量体系）
├── utils/        # storage、format
└── views/        # 登录、首页、数据浏览、查询、订单、客户、改密、403、404
```

## 页面

| 路由 | 说明 |
|---|---|
| `/login` | 服务器下拉、用户名、密码、中英文切换 |
| `/` | 首页：当前服务器、用户、权限范围、可用模块 |
| `/data` | 库 → 表 → 数据浏览 |
| `/query` | 选库 / 表分页查询 |
| `/orders` | 订单（服务器无能力或未授权时显示提示） |
| `/customers` | 客户（同上） |
| `/password` | 修改本人密码 |
| `/403` | 无权限 |
| `/:pathMatch(.*)*` | 404 |

## 约定

- 会话由 BFF 的 httpOnly Cookie 管理；前端不接触 JWT 或 IBM i 凭据。
- `serverId`、菜单全部来自后端（`/portal/servers`、`/portal/menus`），前端不硬编码。
- 组件样式只用 `--app-*` CSS 变量，支持暗色与主题色。
- 文案全部走 i18n，`npm run check` 校验两个语言包 key 一致。

## 可访问性人工检查清单（对比度）

自动化 axe 测试运行在 jsdom 中，无法计算真实颜色，因此 `color-contrast` 规则在测试里关闭；
每次调整 `styles/theme.css` 的颜色 token 后，请按下面的清单人工复核（目标 WCAG 2.1 AA：
普通文本 ≥ 4.5:1，大文本 ≥ 3:1，图形 / 边框等非文本 ≥ 3:1）。

- [ ] 浅色模式：`--app-text-muted`（#6b6f76）分别放在 `--app-card-bg`（#ffffff）、`--app-bg`
      （#f5f7fa）、`--app-tag-bg`（#f4f4f5）上，均 ≥ 4.5:1。
- [ ] 浅色模式：`--app-text-secondary` / `--app-text-regular`（#606266）在卡片与页面底色上 ≥ 4.5:1。
- [ ] 暗色模式：`--app-text-muted`（#95989d）在 `--app-card-bg`（#1d1e1f）、`--app-bg`
      （#141414）、`--app-tag-bg`（#2b2b2c）上均 ≥ 4.5:1。
- [ ] 暗色模式：`--app-text-secondary`（#cfd3dc）在卡片与页面底色上 ≥ 4.5:1。
- [ ] 五种主题色（默认蓝 / 绿 / 紫 / 橙 / 青）下，主色作为普通文本放在卡片底色上 ≥ 4.5:1；
      主色按钮上的文字按字号分别 ≥ 4.5:1（普通）或 ≥ 3:1（≥24px，或 ≥18.66px 粗体）。
      未达标时改用更深的文字色，或加粗放大文字。
- [ ] 状态色（成功 #2f7d1f / 警告 #8a5a00 / 危险 #c03636 / 信息 #6b7280，暗色模式另有覆盖）作为文字时
      在卡片 / 页面 / 标签底色上 ≥ 4.5:1；作为标签背景时，标签文字与背景 ≥ 4.5:1。
- [ ] 非文本对比：输入框边框、焦点环、表格分隔线、开关 / 复选等控件的边界 ≥ 3:1
      （Element Plus 默认边框偏浅，是重点检查项）。
- [ ] 用浏览器 DevTools 的对比度检查器或 axe DevTools 扩展在明 / 暗两种模式下各抽查登录页、
      首页、订单页、权限页与通知面板。
- [ ] 开启系统“减少动效”（`prefers-reduced-motion: reduce`）后，页面切换与提示不再有可见动画。
