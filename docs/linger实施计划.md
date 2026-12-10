# Linger Monorepo 工程底座实施计划

## 摘要

- 在现有仓库初始化 Spec Kit `1.5.1.dev0`，使用 Codex Skills、PowerShell 脚本和严格 SDD 流程。
- 保留现有产品设计作为长期输入；创建首个功能规格 `001-project-foundation`，而不是把整个产品塞入单一规格。
- 从 `feat/001-project-foundation` 分支实施，分别完成规格与计划评审后才开始代码。
- 交付可运行的工程底座，不实现登录、日记、编辑器页面、AI、地图或媒体业务。
- 使用 Android 作为主要本地验证平台；iOS 在 Windows 上完成配置、预构建和 bundle 验证。

## 实施变更

- **SDD 初始化**
  - 运行 `specify init --here --force --non-interactive --integration codex --integration-options="--skills" --script ps`。
  - 检查生成文件并保留现有 `docs/superpowers/specs` 设计文档。
  - Constitution 纳入规格先行、用户数据隔离、类型安全契约、可独立验收增量和严格隐私边界。
  - 通过 Spec Kit 依次创建 `001-project-foundation` 的 spec、clarify、plan、tasks 和 analyze。
  - 规格评审后暂停；技术计划评审后再次暂停，不跨过评审门禁写代码。

- **Workspace 与工具链**
- 固定 Node `26.13.1`、pnpm `12.23.0`、TypeScript `6.0.3`，使用精确依赖版本和
  `pnpm-lock.yaml`。
  - 目录为 `apps/api`、`apps/mobile`、`packages/contracts`；共享类型不放回应用内部。
  - `@linger/contracts` 由 tsc 构建 ESM 与声明文件，API 和移动端消费 `dist`。
  - 根级统一 TS、ESLint、Prettier、Vitest 配置与 workspace 脚本。
  - 提供 `pnpm dev`、`build`、`typecheck`、`lint`、`test`、`verify`、`db:up`、`db:down`、`db:migrate`。

- **API 与数据库**
  - 固定 Fastify `5.12.8`、Zod `4.6.7`、Fastify Zod Type Provider `7.0.0`、Drizzle ORM `0.45.4`、Drizzle Kit `0.31.11`。
  - 使用功能垂直结构，建立 `core/config`、`core/db`、`core/http` 和 `features/health`。
  - 使用 `pg` + Drizzle 连接 PostgreSQL 19；启动时通过 Zod 校验 `HOST`、`PORT`、
    `DATABASE_URL` 和 `LOG_LEVEL`。
  - Docker Compose 使用 `pgvector/pgvector:pg19` 和独立开发数据库，初始迁移只启用
    `pgvector`，不创建业务表。
  - HTTP 接口遵循 REST 风格，统一使用 `/api/v1` 前缀、标准 HTTP 方法和状态码；错误响应采用
    RFC 9457 Problem Details。
  - 统一请求 ID、结构化日志、优雅停机和测试可注入的应用工厂。
  - OpenAPI JSON 始终提供；Swagger UI 仅非生产环境启用。

- **移动端**
  - 固定 Expo `58.1.2`、React Native `0.88.2`、React `19.3.0` 和 Expo Status Bar `58.0.6`。
  - 基座阶段不引入 Expo Router、TenTap 或编辑器依赖，等导航或编辑增量再添加。
  - 后续使用 Expo Dev Build；不提交生成后的 `android/`、`ios/` 目录。
  - 应用名 `Linger`、slug/scheme `linger`、应用标识 `com.squiddz.linger`，只支持 Android/iOS。
  - 提供最小启动页和主题 token，不创建编辑页面。
  - 不加入 Web 目标、登录页或业务导航。

- **CI 与质量门禁**
  - GitHub Actions 在 PR 和 `main` 上执行 frozen install、lint、类型检查、Vitest、API build、Android/iOS export 和 Expo Doctor。
  - 独立数据库作业使用相同的 pgvector 镜像，执行迁移和真实数据库连通性测试。
  - 不加入部署、EAS 发布、认证、对象存储或生产密钥。

## 公共接口与测试

- `GET /api/v1/health/live` 返回 `200 {status:"ok", requestId}`，不依赖数据库。
- `GET /api/v1/health/ready` 执行数据库查询，返回
  `200 {status:"ok", checks:{database:"ok"}, requestId}` 或符合 RFC 9457 的 `503` Problem Details。
- 所有错误使用 `application/problem+json`，包含 `type`、`title`、`status`、`detail`、
  `code` 和 `requestId`，不暴露堆栈或秘密。
- `@linger/contracts` 导出健康检查响应 schema、Problem Details schema 及其 TypeScript 类型。
- Contracts 和 API 使用 Vitest；覆盖 schema、环境变量校验、live health、ready health、迁移执行和数据库失败路径。
- 移动端执行 TypeScript、ESLint、Expo Doctor、Android/iOS export 与 prebuild 生成验证，不增加组件测试。
- 本地验收要求 Docker Desktop 引擎已启动、API 可连接 PostgreSQL 19/pgvector，Android Dev
  Build 能显示启动页。

## 假设

- 当前机器已安装 Docker CLI 和 Compose，但 Docker 引擎未启动；实施数据库步骤前需要先启动
  Docker Desktop。
- 当前未检测到 Android SDK 和 ADB；移动端真机或模拟器验收前需要安装并配置 Android Studio、
  Android SDK、Platform Tools 和 Emulator。
- Windows 环境不能完成 iOS 原生编译，iOS 首阶段只保证 Expo 配置、prebuild 和 JS bundle 可生成；原生编译留到 macOS/EAS 阶段。
- 出现需求冲突、架构变化或超出本计划范围时立即暂停并询问，不以“顺手实现”为理由继续扩大脚手架。
