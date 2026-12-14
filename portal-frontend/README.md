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
