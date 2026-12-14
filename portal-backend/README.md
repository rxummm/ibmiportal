# portal-backend

用户门户（ibmiportal）的 BFF，Spring Boot 2.7.18 / Java 11（用 JDK 17 构建），端口 8082。

浏览器只持有 httpOnly 会话 Cookie（默认 `PORTAL_TOKEN`），JWT 与 IBM i 凭据都留在 BFF。
所有 `/portal/**` 请求代理到 ibmirestapi（默认 `http://localhost:8080`）。

## 配置

`src/main/resources/application.yml`，可用环境变量覆盖：

| 配置 | 默认值 | 环境变量 |
|---|---|---|
| `ibmi.api.base-url` | `http://localhost:8080` | `IBMI_API_BASE_URL` |
| `server.port` | `8082` | `SERVER_PORT` |
| `portal.cookie.name` | `PORTAL_TOKEN` | `PORTAL_COOKIE_NAME` |
| `portal.cookie.secure` | `false`（生产必须 `true`） | `PORTAL_COOKIE_SECURE` |
| `portal.session.renew-threshold` | `10m` | `PORTAL_SESSION_RENEW_THRESHOLD` |
| `portal.allowed-origins` | `http://localhost:5175` | `PORTAL_ALLOWED_ORIGINS` |
| `portal.cors.allowed-origins` | `http://localhost:5175` | `PORTAL_CORS_ALLOWED_ORIGINS` |

`portal.allowed-origins`（CSRF Origin 校验）与 `portal.cors.allowed-origins`（CORS）应保持一致，
都填门户前端的实际地址。

## 会话与安全

- **Cookie**：`httpOnly`、`SameSite=Lax`、`Path=/`。`portal.cookie.secure` 默认 `false` 只是
  为了方便本地 HTTP 调试；**生产（HTTPS）必须设为 `true`**（`PORTAL_COOKIE_SECURE=true`），
  否则 Cookie 可能在明文链路上被截获。
- **Origin/Referer 校验（CSRF 防护）**：所有非 `GET`/`HEAD` 的 `/portal/**` 请求（包括登录、
  登出）都会校验 `Origin`；缺失时使用 `Referer` 的 scheme+host+port。来源必须在
  `portal.allowed-origins` 中，否则返回 `403 {"code":"FORBIDDEN","message":"Invalid origin"}`。
  两个头都缺失时视为非浏览器客户端（curl、健康检查）放行，浏览器发起的状态变更请求至少会带一个。
- **安全响应头**：所有响应带 `X-Frame-Options: DENY`、`X-Content-Type-Options: nosniff`、
  `Referrer-Policy: same-origin`、`Content-Security-Policy: default-src 'self'; frame-ancestors 'none'`；
  `/portal/**` 响应额外带 `Cache-Control: no-store`。
- **会话吊销**：登出时解析 Cookie 中 JWT 的 `jti` 与 `exp`，把 `jti` 放进内存黑名单（按 `exp`
  过期清理并清 Cookie），旧 Cookie 再用会返回 401。**仅单实例有效**：黑名单不跨实例共享，
  重启即清空；多实例部署需要 Redis 等共享存储。
- **滑动续期**：Cookie 中 JWT 的剩余有效期小于 `portal.session.renew-threshold`（默认 10 分钟）时，
  BFF 用当前 token 调用 API `POST /api/v1/user/auth/refresh`，成功后用新 token 与原 Cookie 属性
  （httpOnly、SameSite、Path、新的 `expiresIn` Max-Age）重写 Cookie，并重新计算菜单权限。
  空闲会话不续期：API 返回 401（token 已过期/不可刷新）时清除 Cookie 并返回 401，前端跳转登录。
  `/portal/session/login`、`/portal/session/logout`、`/portal/servers` 不参与续期。

## 启动

```powershell
cd D:\AS400\ibmiportal\portal-backend
mvn spring-boot:run
```

或打包后运行：

```powershell
mvn -q package
java -jar target\portal-backend-0.1.0-SNAPSHOT.jar
```

## 测试

```powershell
mvn test
```
