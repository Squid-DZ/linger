# 实施计划：邀请制邮箱认证

**功能分支**：`feat/002-invite-auth` | **日期**：2026-12-11 | **规格**：[spec.md](./spec.md)

**输入**：来自 `specs/002-invite-auth/spec.md` 的功能规格

**说明**：本计划已实现并通过后端、PostgreSQL 和契约测试。Mailpit 镜像因本机 Docker Hub
网络超时未完成拉取；SMTP 适配器由内存 Mailer 测试覆盖，待网络恢复后补实际邮件 UI 验收。

## 摘要

在现有 Fastify 模块化单体中新增邀请制邮箱 OTP 认证。维护者通过 CLI 签发邀请；受邀用户请求
六位验证码，验证成功后创建或激活账号并取得 30 天有效的可撤销 Bearer 会话。新增用户、邀请、
验证挑战和会话数据表，邮件投递通过 SMTP 适配器完成，本地使用 Mailpit 捕获邮件。所有接口
继续使用 `/api/v1`、标准 HTTP 方法和 RFC 9457 Problem Details。

## 技术上下文

**语言/版本**：TypeScript 6.0.3，运行于 Node.js 26.13.1

**主要依赖**：Fastify 5.12.8、Zod 4.6.7、`@fastify/rate-limit` 11.3.0、Nodemailer 10.6.6、
`@types/nodemailer` 8.0.2

**存储**：PostgreSQL 19，新增 `users`、`invitations`、`email_verification_challenges` 和
`sessions` 四张表；OTP 与 Bearer token 仅保存不可逆摘要

**测试**：Vitest 5.1.2；契约单元测试、Fastify 注入测试、隔离 schema 的 PostgreSQL 集成测试、
并发验证测试、可控内存邮件投递测试

**目标平台**：服务端 Linux/Windows 开发环境；移动端只消费契约，本增量不修改移动端

**项目类型**：现有 pnpm 工作区中的模块化单体 API

**性能目标**：验证码请求在正常数据库和 SMTP 条件下 p95 小于 500 ms；Bearer 鉴权查询 p95
小于 100 ms；会话撤销在 1 秒内对所有新请求生效

**约束**：不使用密码、公开注册、JWT、refresh token、Cookie 会话或管理员 HTTP API；不在日志中
记录邮箱验证码、Bearer token、SMTP 密码或完整请求正文

**规模/范围**：首版面向少量受邀测试者；允许单用户拥有多个设备会话；账号资料只包含认证必需的
身份和隐私同意信息

## 项目宪法检查

_门禁：必须在阶段 0 研究前通过，并在阶段 1 设计完成后重新检查。_

- **规格先行增量交付**：通过。计划只覆盖 `002-invite-auth`，日记本和日记数据留给后续规格。
- **用户所有权与默认隐私**：通过。受保护资源只从 Bearer 会话确定用户；OTP、token 和 SMTP
  凭据不写入日志；验证码和会话凭证不以明文持久化。
- **用户原文是事实源**：本增量不处理用户正文，不引入任何 AI 派生数据。
- **类型安全模块化单体**：通过。认证契约进入共享 Zod 包，认证业务保留在 `features/auth`
  垂直模块，不引入微服务。
- **可验证且可复现交付**：通过。新增契约、API、数据库并发和真实 SMTP 适配测试；依赖与
  Mailpit 镜像固定版本。

**设计后结果**：通过。事务、限流、枚举防护和会话撤销设计满足全部宪法约束。

## 项目结构

### 文档（本功能）

```text
specs/002-invite-auth/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── http-api.md
│   └── invitation-cli.md
└── checklists/
    └── requirements.md
```

### 源代码（仓库根目录）

```text
apps/api/
├── drizzle/
│   └── 0001_invite_auth.sql
├── src/
│   ├── core/
│   │   ├── config/env.ts
│   │   └── http/app.ts
│   ├── features/auth/
│   │   ├── auth.routes.ts
│   │   ├── auth.service.ts
│   │   ├── auth.repository.ts
│   │   ├── auth.crypto.ts
│   │   ├── auth.context.ts
│   │   ├── auth.plugin.ts
│   │   └── mailer.ts
│   └── scripts/
│       └── invite.ts
└── test/
    ├── auth.api.test.ts
    ├── auth.crypto.test.ts
    ├── auth.integration.test.ts
    └── auth.mailer.test.ts

packages/contracts/src/
└── auth.ts

docker-compose.yml
```

**结构决策**：认证作为 API 的纵向功能模块，HTTP、事务服务、数据库访问、加密和邮件适配器
分离。共享公开契约进入 `@linger/contracts`；邀请维护命令保留在服务端脚本，不暴露 HTTP。

## 阶段 0：认证研究

详见 [research.md](./research.md)。已决定邮箱规范化、OTP 摘要、会话模型、事务并发、邮件适配、
限流、CLI 邀请和测试隔离策略。

### 关键实现决策

- 邮箱使用 `trim().toLowerCase()` 规范化；用户表唯一约束阻止重复账号。
- OTP 为 6 位数字，使用 `crypto.randomInt` 生成；数据库保存
  `HMAC-SHA256(AUTH_OTP_PEPPER, challengeId + ":" + code)`。
- Bearer token 为 32 字节随机值并以 base64url 返回一次；数据库保存 SHA-256 摘要。
- 验证挑战的消费和会话创建在同一数据库事务中完成，并通过行锁或条件更新保证并发安全。
- 对未知邮箱、未受邀邮箱和禁用邮箱返回同样的挑战请求响应，不通过响应正文或状态码枚举账号。
- 邮件发送发生在挑战记录提交后；SMTP 临时失败只记录安全错误码，验证码仍可通过后续重试流程
  重新请求。
- 邮件冷却和每小时上限由数据库记录判定；客户端 IP 限流使用 `@fastify/rate-limit`。
- 会话鉴权 hook 查询未过期、未撤销的会话和启用用户，并把服务端用户身份挂载到请求上下文。
- 邀请 CLI 重复签发同一有效邮箱时返回现有邀请，不创建第二个可用邀请。

## 阶段 1：设计

- 数据模型：[data-model.md](./data-model.md)
- HTTP 契约：[contracts/http-api.md](./contracts/http-api.md)
- 本地验收：[quickstart.md](./quickstart.md)

### 数据库变更

新增一个不可逆向上迁移 `0001_invite_auth.sql`：

- `users`：唯一规范化邮箱、账号状态、隐私同意版本、时间字段。
- `invitations`：邮箱、来源、状态、有效期、接受/撤销时间；有效邀请有部分唯一约束。
- `email_verification_challenges`：邀请、邮箱、OTP 摘要、尝试次数、有效期、消费时间。
- `sessions`：用户、token 摘要、有效期、最近使用时间和撤销时间。
- 为挑战过期清理、会话鉴权和邀请查询建立必要索引。

不创建日记本、日记、修订、附件、地点、检索或 AI 表。

### 配置与运行

新增非秘密配置项：

- `AUTH_SESSION_TTL_DAYS=30`
- `AUTH_OTP_TTL_SECONDS=600`
- `AUTH_OTP_MAX_ATTEMPTS=5`
- `AUTH_OTP_RESEND_SECONDS=60`
- `AUTH_OTP_HOURLY_LIMIT=5`
- `AUTH_IP_RATE_MAX=60`
- `AUTH_IP_RATE_WINDOW_SECONDS=60`
- `AUTH_INVITE_TTL_DAYS=7`
- `AUTH_SESSION_TOUCH_SECONDS=900`
- `CURRENT_PRIVACY_VERSION`
- `SMTP_HOST`、`SMTP_PORT`、`SMTP_SECURE`、`SMTP_USER`、`SMTP_PASSWORD`、`MAIL_FROM`

新增秘密：

- `AUTH_OTP_PEPPER`，至少 32 字符，仅保存于服务端环境。

本地 Compose 新增固定版本 `axllent/mailpit:v1.34.1`，SMTP 端口 1025，Web UI 端口 8025。

### 邀请维护命令

- `pnpm invite:create -- --email user@example.com`
- `pnpm invite:list`
- `pnpm invite:revoke -- --id <invitation-id>`

命令使用现有 `DATABASE_URL`，不依赖 API 运行。输出不得包含 OTP 或会话凭证。

## 测试设计

- 契约测试：邮箱、OTP 提交、会话响应和 Problem Details 结构。
- 加密测试：OTP HMAC、Bearer token 生成与摘要、定时安全比较。
- API 测试：受邀挑战、未受邀同形响应、隐式邮件适配器、隐私版本错误、无会话/坏会话访问。
- 数据库集成测试：邀请签发与撤销、OTP 过期/尝试上限/单次消费、并发验证只成功一次、多设备
  会话、当前会话撤销、禁用用户拒绝和邮箱唯一性。
- 将 `test:db` 改为运行全部 `*.integration.test.ts`；CI 数据库作业必须实际执行认证集成测试，
  不能只运行基座迁移测试。
- 每个数据库测试继续使用唯一 schema，结束后强制清理。
- 日志测试确认 Authorization、OTP、SMTP 密码不会出现在结构化日志中。

## 复杂度跟踪

没有违反项目宪法且需要说明的例外。OTP 和 Session 摘要属于完成认证威胁模型所必需的安全机制。
