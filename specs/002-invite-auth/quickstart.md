# 邀请制邮箱认证快速验收

## 前置条件

- Node.js 26.13.1
- pnpm 12.23.0
- Docker Desktop，Docker 引擎已启动
- PostgreSQL 19/pgvector 和 Mailpit 容器可运行

## 配置

在本地环境文件中设置：

```text
DATABASE_URL=postgresql://linger:linger@localhost:5432/linger
AUTH_OTP_PEPPER=local-development-only-pepper-at-least-32-characters
CURRENT_PRIVACY_VERSION=2026-12-11
SMTP_HOST=localhost
SMTP_PORT=1025
SMTP_SECURE=false
MAIL_FROM=Linger <no-reply@linger.local>
```

生产 SMTP 用户和密码只通过服务端秘密配置提供。

## 启动依赖

```powershell
pnpm db:up
pnpm db:migrate
pnpm dev:api
```

Mailpit Web UI：

```text
http://localhost:8025
```

## 签发邀请

```powershell
pnpm invite:create -- --email user@example.com
```

预期返回 `status: "issued"`、规范化邮箱和过期时间。

## 请求验证码

```powershell
Invoke-RestMethod `
  -Method Post `
  -Uri http://localhost:3000/api/v1/email-verification-challenges `
  -ContentType application/json `
  -Body '{"email":"user@example.com"}'
```

预期返回 `202 {"status":"accepted"}`，并在 Mailpit 中看到六位验证码邮件。

## 创建会话

从 Mailpit 读取验证码后：

```powershell
$response = Invoke-RestMethod `
  -Method Post `
  -Uri http://localhost:3000/api/v1/sessions `
  -ContentType application/json `
  -Body '{"email":"user@example.com","code":"123456","privacyConsentVersion":"2026-12-11"}'
```

预期返回 `sessionToken`、`expiresAt` 和当前用户资料。

## 访问当前用户

```powershell
Invoke-RestMethod `
  -Uri http://localhost:3000/api/v1/users/me `
  -Headers @{ Authorization = "Bearer $($response.sessionToken)" }
```

## 退出当前会话

```powershell
Invoke-WebRequest `
  -Method Delete `
  -Uri http://localhost:3000/api/v1/sessions/current `
  -Headers @{ Authorization = "Bearer $($response.sessionToken)" }
```

预期返回 `204`。再次访问 `/users/me` 应返回 `401 unauthenticated`。

## 自动化验证

```powershell
$env:DATABASE_URL='postgresql://linger:linger@localhost:5432/linger'
pnpm verify
pnpm verify:db
```

新增测试必须证明：

- 未受邀邮箱返回与受邀邮箱相同的挑战响应。
- OTP 单次使用、过期和尝试上限。
- 并发提交同一 OTP 只成功一次。
- 会话撤销和禁用账号立即生效。
- 多设备会话互不影响。
- 数据库中不存在 OTP 或 Bearer token 明文。

## 当前非目标

- 不修改移动端页面。
- 不实现密码、公开注册、JWT 或 refresh token。
- 不创建默认日记本、日记、修订、附件、地点、检索或 AI 数据。
