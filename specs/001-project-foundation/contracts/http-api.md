# HTTP API 契约

所有响应均包含请求标识响应头 `X-Request-ID`。成功响应使用 `application/json`；错误响应使用
RFC 9457 规定的 `application/problem+json`。

## REST 约定

- 公开 API 前缀固定为 `/api/v1`。
- 资源路径使用复数名词，资源路径中不得出现 `get`、`create`、`delete`、`update` 等操作动词。
- HTTP 方法表达动作：`GET` 读取、`POST` 创建、`PATCH` 局部修改、`DELETE` 删除。
- HTTP 状态码表达结果：成功使用 `2xx`，请求错误使用 `4xx`，服务端或依赖错误使用 `5xx`。
- 健康检查属于运维子资源，保留 `/api/v1/health/live` 和 `/api/v1/health/ready` 两个只读路径。

## GET /api/v1/health/live

验证 HTTP 进程能够处理请求。该端点不查询数据库。

**成功：200**

```json
{
  "status": "ok",
  "requestId": "request-id"
}
```

**响应头**

```text
X-Request-ID: request-id
Content-Type: application/json
Cache-Control: no-store
```

## GET /api/v1/health/ready

验证服务能够查询数据库。

**成功：200**

```json
{
  "status": "ok",
  "checks": {
    "database": "ok"
  },
  "requestId": "request-id"
}
```

**依赖失败：503**

```json
{
  "type": "urn:linger:problem:not-ready",
  "title": "服务尚未就绪",
  "status": 503,
  "detail": "数据库当前不可用",
  "instance": "/api/v1/health/ready",
  "code": "not_ready",
  "requestId": "request-id"
}
```

## Problem Details 结构

```json
{
  "type": "urn:linger:problem:stable-code",
  "title": "安全的问题标题",
  "status": 400,
  "detail": "不包含堆栈或秘密的说明",
  "instance": "/api/v1/请求路径",
  "code": "stable_code",
  "requestId": "request-id"
}
```

基座错误码：

| 错误码             | 典型 HTTP 状态 | 含义                         |
| ------------------ | -------------: | ---------------------------- |
| `validation_error` |            400 | 请求数据未通过结构校验       |
| `not_found`        |            404 | 没有路由匹配当前请求         |
| `not_ready`        |            503 | 必需依赖不可用               |
| `internal_error`   |            500 | 意外服务故障，不暴露内部细节 |

## 非目标

本契约不包含认证、日记本、日记、附件、地点、媒体、检索、对话、AI 或命令分发资源。后续资源
必须继续使用版本化 REST 路径，不得退化为 RPC 风格操作接口。
