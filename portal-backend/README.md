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
| `portal.cookie.secure` | `false`（生产 `true`） | `PORTAL_COOKIE_SECURE` |
| `portal.cors.allowed-origins` | `http://localhost:5175` | `PORTAL_CORS_ALLOWED_ORIGINS` |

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
