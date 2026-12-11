# 认证 HTTP API 契约

所有公开接口使用 `/api/v1` 前缀、`application/json` 请求和 RFC 9457
`application/problem+json` 错误响应。每个响应包含 `X-Request-ID`。

## 认证方式

受保护资源使用：

```http
Authorization: Bearer <session-token>
```

会话 token 不通过 URL、查询参数或 Cookie 传递。服务端不接受客户端指定的 `user_id` 作为身份。

## POST /api/v1/email-verification-challenges

请求向某个邮箱发送一次性登录验证码。

### 请求

```json
{
  "email": "user@example.com"
}
```

### 响应：202

对任意格式合法邮箱统一返回：

```json
{
  "status": "accepted"
}
```

该响应不代表邮箱已经受邀或账号存在。实际是否发送邮件由服务端内部资格判断决定。

### 限流

- 同一规范化邮箱：60 秒冷却，每小时最多 5 次。
- 同一客户端 IP：使用通用 API 限流。
- 超过限制返回 `429 rate_limited`。

## POST /api/v1/sessions

使用邮箱验证码和隐私政策同意版本创建会话。

### 请求

```json
{
  "email": "user@example.com",
  "code": "123456",
  "privacyConsentVersion": "2026-12-11"
}
```

### 成功：201

```json
{
  "sessionToken": "base64url-token",
  "expiresAt": "2027-01-10T10:00:00.000Z",
  "user": {
    "id": "5b1e0f6a-5cf2-4f54-9f95-a4018c0ca101",
    "email": "user@example.com",
    "status": "active",
    "privacyConsentVersion": "2026-12-11",
    "createdAt": "2026-12-11T10:00:00.000Z"
  }
}
```

`sessionToken` 只在此响应中返回一次。

### 失败

- `400 privacy_consent_required`：缺少或不是当前隐私版本。
- `401 invalid_credentials`：验证码错误、过期、已消费或邀请不可用。
- `401 account_disabled`：验证码有效但账号禁用。

## GET /api/v1/users/me

需要 Bearer 会话。返回当前会话绑定用户。

### 成功：200

```json
{
  "id": "5b1e0f6a-5cf2-4f54-9f95-a4018c0ca101",
  "email": "user@example.com",
  "status": "active",
  "privacyConsentVersion": "2026-12-11",
  "createdAt": "2026-12-11T10:00:00.000Z"
}
```

### 失败

- `401 unauthenticated`：缺少、格式错误、过期或已撤销的会话。
- `401 account_disabled`：会话存在但账号已禁用。

## DELETE /api/v1/sessions/current

需要 Bearer 会话。撤销当前会话。

### 成功：204

无响应体。同一 token 后续使用返回 `401 unauthenticated`。

## 通用 Problem Details

```json
{
  "type": "urn:linger:problem:unauthenticated",
  "title": "需要登录",
  "status": 401,
  "detail": "当前会话无效或已过期",
  "instance": "/api/v1/users/me",
  "code": "unauthenticated",
  "requestId": "request-id"
}
```

认证错误码：

| 错误码                     | 状态 | 含义                   |
| -------------------------- | ---: | ---------------------- |
| `validation_error`         |  400 | 请求结构无效           |
| `privacy_consent_required` |  400 | 隐私政策版本缺失或过期 |
| `invalid_credentials`      |  401 | 验证码或注册资格无效   |
| `unauthenticated`          |  401 | Bearer 会话缺失或无效  |
| `account_disabled`         |  401 | 账号已禁用             |
| `rate_limited`             |  429 | 请求超过冷却或频率限制 |
| `internal_error`           |  500 | 未处理的内部错误       |

## 非目标

本契约不包含公开注册、密码登录、JWT、refresh token、Cookie 会话、社会登录、管理员 HTTP API、
日记本、日记或其他业务资源。
