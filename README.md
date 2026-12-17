# Linger

Linger 是一个以用户原文为中心的私人日记与记忆应用。当前仓库处于
`001-project-foundation` 工程基座阶段，只包含可运行、可测试的脚手架，不包含登录、日记、
编辑器、媒体、地图或 AI 业务。

## 技术基线

- Node.js 26.13.1
- pnpm 12.23.0
- TypeScript 6.0.3
- JDK 17
- Expo 58.1.2 / React Native 0.88.2 / React 19.3.0
- Fastify 5.12.8 / Zod 4.6.7
- PostgreSQL 19 / pgvector，使用 `pgvector/pgvector:pg19`

## 目录结构

```text
apps/api/           REST API、数据库适配和迁移
apps/mobile/        Expo 移动端空壳
packages/contracts/ 共享 Zod 契约与 TypeScript 类型
scripts/            工具链和移动端配置检查
specs/              Spec Kit 规格、计划、任务和验收文档
```

## 安装

```powershell
nvm use 26.13.1
pnpm install
pnpm toolchain:check
```

`pnpm toolchain:check` 强制验证 Node.js 26、pnpm 12 和 JDK 17。Android SDK 未配置时只输出
跳过信息，不影响基座静态验证。

## 启动 API

```powershell
$env:DATABASE_URL = 'postgresql://linger:linger@localhost:5432/linger'
$env:AUTH_OTP_PEPPER = 'local-development-only-pepper-at-least-32-characters'
$env:CURRENT_PRIVACY_VERSION = '2026-12-11'
pnpm dev:api
```

数据库未启动时，API 仍可运行：

- `GET http://localhost:3000/api/v1/health/live` 返回存活状态。
- `GET http://localhost:3000/api/v1/health/ready` 返回符合 RFC 9457 的 `503` Problem Details。

开发环境的 OpenAPI 文档位于 `http://localhost:3000/api/v1/docs`。

## 邀请制认证

维护者通过 CLI 签发、查看和撤销邀请：

```powershell
pnpm invite:create
pnpm invite:list -- --status issued
pnpm invite:revoke -- --id invitation-id
```

签发时仅显示一次 invitationCode，请私下交付。升级前先备份，停止旧服务后执行 `pnpm db:migrate`。迁移保留旧账号和会话，撤销未使用的旧邮箱邀请并使旧验证码失效，管理员需换发邀请码。旧账号继续使用验证码登录。

认证接口详见[注册与登录契约](specs/003-invite-registration/contracts/http-api.md)。

- `POST /api/v1/registration-verifications`
- `POST /api/v1/users`
- `PATCH /api/v1/users/me`

- `POST /api/v1/email-verification-challenges`
- `POST /api/v1/sessions`
- `GET /api/v1/users/me`
- `DELETE /api/v1/sessions/current`

注册需要邮箱验证码和一次性邀请码。登录支持密码或邮箱验证码，退出登录仅撤销当前 Bearer 会话。

本地邮件由 Mailpit 捕获。执行 `pnpm db:up` 后，Mailpit Web UI 位于
`http://localhost:8025`。

## 启动数据库

```powershell
pnpm db:up
pnpm db:migrate
pnpm db:migrate
pnpm db:verify
```

第二次迁移应当为空操作。完整数据库验证还会运行真实 PostgreSQL 集成测试：

```powershell
pnpm verify:db
```

没有 Docker 引擎时，上述命令会失败；普通 `pnpm verify` 不伪造成数据库检查成功。

## 启动移动端

```powershell
pnpm dev:mobile
```

首次配置 Android 开发环境前，需要安装 Android Studio、Android SDK、Platform Tools 和
Emulator。没有 Android SDK 时可继续执行配置检查、Expo Doctor 与 Android/iOS 资源导出。

## 质量门禁

```powershell
pnpm verify
```

该命令依次执行：

1. 工具链检查
2. Prettier 格式检查
3. ESLint
4. TypeScript 类型检查
5. 共享契约与 API 测试
6. 契约与 API 构建
7. 移动端配置检查
8. Expo Doctor
9. Android 与 iOS 资源导出

CI 使用同一质量门禁，并额外启动 PostgreSQL 19/pgvector 服务，执行两次迁移、扩展检查和真实
数据库测试。

## 常用命令

| 命令                 | 用途                     |
| -------------------- | ------------------------ |
| `pnpm dev:api`       | 启动 API 开发服务器      |
| `pnpm dev:mobile`    | 启动 Expo 开发服务器     |
| `pnpm test`          | 运行契约和 API 测试      |
| `pnpm build`         | 构建共享契约和 API       |
| `pnpm invite:create` | 签发邀请                 |
| `pnpm invite:list`   | 查看邀请                 |
| `pnpm invite:revoke` | 撤销邀请                 |
| `pnpm mobile:doctor` | 检查 Expo 工程           |
| `pnpm mobile:export` | 导出 Android 与 iOS 资源 |
| `pnpm verify`        | 执行本地完整基座验证     |
| `pnpm verify:db`     | 执行真实数据库验证       |

## 当前边界

- 包含邀请码注册、密码和邮箱验证码登录、可撤销会话和当前用户接口。
- 不包含密码、公开注册、JWT 或 refresh token。
- 不创建日记、修订、附件、地点、检索或 AI 数据表。
- 不包含业务页面、地图、媒体或编辑器依赖。
- 移动端是只有一个启动界面的空壳。
- Windows 不执行原生 iOS 编译；本阶段只验证 Expo 配置与 JavaScript 资源导出。
