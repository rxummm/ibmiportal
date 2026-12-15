/**
 * 手写的通用 API 类型（不是生成文件）。
 *
 * OpenAPI 生成类型在 ./api.d.ts，由 `npm run gen:api` 生成，请勿手改。
 * 两者描述不一致时，以“运行时实际返回结构”为准，并在使用处注释说明。
 */

/** 后端统一响应信封：{ code, message, data, traceId? }。 */
export interface ApiEnvelope<T> {
  code: string
  message: string
  data: T
  traceId?: string
}

/** 后端统一分页结构（订单、客户、审计、通知）。 */
export interface PageData<T> {
  content: T[]
  page: number
  size: number
  totalElements: number
}

/** 菜单权限等级：0=隐藏，1=可见但无权限，2=可用。 */
export type MenuLevel = 0 | 1 | 2

/**
 * 菜单节点。
 *
 * 注意：生成的 components.schemas.MenuNode 没有 children 字段，
 * 但 BFF 运行时返回的是嵌套树（menu store 依赖递归展开），因此这里保留 children。
 */
export interface MenuNode {
  menuKey: string
  titleKey: string
  path?: string | null
  icon?: string | null
  level: MenuLevel
  children: MenuNode[]
}

/**
 * 会话用户。
 *
 * 注意：生成契约里 /user/auth/me 只声明为 Map<String,Object>，
 * 这里的字段来自 BFF 实际返回（session store 读取并做兜底）。
 */
export interface SessionUser {
  username: string
  serverId: string
  servers: string[]
  scope: string
  permissions: string[]
  expiresAt: string
}
