# 任务：Linger 工程基座

**输入**：`specs/001-project-foundation/` 下的设计文档

**前置条件**：plan.md、spec.md、research.md、data-model.md、contracts/

**测试策略**：本功能规格明确要求自动化测试，因此先创建契约、配置、健康检查和错误边界测试，
再实现对应代码。

## 格式：`[任务 ID] [P?] [用户故事?] 描述`

- **[P]**：可以和其他标记任务并行，前提是没有未完成依赖且不会修改相同文件。
- **[用户故事]**：仅用于用户故事阶段，对应 spec.md 中的 US1-US4。
- 所有任务均包含仓库内具体文件路径。

---

## 阶段 1：工程初始化

**目的**：建立工作区、版本固定和基础工具。

- [x] T001 创建根目录 `package.json`、`pnpm-workspace.yaml`、`.nvmrc` 和 `.java-version`，声明 Node 26.13.1、pnpm 12.23.0、JDK 17 与三个工作区。
- [x] T002 [P] 创建 `.gitignore`、`.editorconfig` 和 `.prettierignore`，排除依赖、构建产物、本地环境文件、Expo 缓存与生成的原生目录。
- [x] T003 [P] 创建 `tsconfig.base.json`、`eslint.config.mjs` 和 `.prettierrc.json`，启用严格 TypeScript、统一格式与静态检查。
- [x] T004 [P] 创建 `scripts/check-toolchain.mjs`，验证 Node 26、pnpm 12 和 Java 17；Android SDK 缺失时显示跳过信息而不是失败。
- [x] T005 [P] 创建 `.env.example` 和 `docker-compose.yml`，使用 `pgvector/pgvector:pg19`、持久卷和健康检查，不启动服务。

---

## 阶段 2：共享基础

**目的**：建立各用户故事依赖的工作区包结构和公共命令。

- [x] T006 [P] 创建 `packages/contracts/package.json`、`tsconfig.json` 和 `vitest.config.ts`，配置 ESM 构建、声明文件和测试。
- [x] T007 [P] 创建 `apps/api/package.json`、`tsconfig.json` 和 `vitest.config.ts`，声明 API 依赖与测试入口。
- [x] T008 [P] 创建 `apps/mobile/package.json` 和 `tsconfig.json`，使用 Expo 58.1.2、React Native 0.88.2 与 React 19.3.0；使用 Expo 默认 Babel 配置。
- [x] T009 创建根级 `package.json` 脚本，覆盖 `dev:api`、`dev:mobile`、`build`、`lint`、`typecheck`、`test`、`mobile:export`、`db:up`、`db:down` 和 `db:migrate`。

**检查点**：工作区结构、依赖边界和命令约定已就绪。

---

## 阶段 3：用户故事 1 - 验证本地服务可用（优先级 P1）

**目标**：服务进程、REST 健康资源和 RFC 9457 错误边界可以独立运行与测试。

**独立测试**：数据库不可用时存活检查成功、就绪检查返回 503；数据库可用时就绪检查返回 200。

### 用户故事 1 测试

- [x] T010 [P] [US1] 在 `packages/contracts/test/health.test.ts` 与 `packages/contracts/test/problem.test.ts` 编写健康响应和 Problem Details 校验测试。
- [x] T011 [P] [US1] 在 `apps/api/test/config.test.ts` 编写环境变量默认值、合法值和无效值测试。
- [x] T012 [P] [US1] 在 `apps/api/test/health.test.ts` 编写存活、就绪成功、就绪依赖失败、404 和请求标识测试。

### 用户故事 1 实现

- [x] T013 [US1] 在 `packages/contracts/src/health.ts` 和 `packages/contracts/src/problem.ts` 实现 Zod 契约；字段约束引用 `data-model.md` 的 `健康观察.status`、`健康观察.checks.database`、`健康观察.requestId`、`问题详情.type`、`问题详情.title`、`问题详情.status`、`问题详情.detail`、`问题详情.instance`、`问题详情.code` 和 `问题详情.requestId`。
- [x] T014 [US1] 在 `packages/contracts/src/index.ts` 导出健康响应、Problem Details schema 和推导类型。
- [x] T015 [US1] 在 `apps/api/src/core/config/env.ts` 实现配置校验；变量约束引用 `data-model.md` 的 `开发配置.NODE_ENV`、`开发配置.HOST`、`开发配置.PORT`、`开发配置.LOG_LEVEL` 和 `开发配置.DATABASE_URL`。
- [x] T016 [US1] 在 `apps/api/src/core/db/database.ts` 实现 PostgreSQL 连接、数据库探测和资源释放接口。
- [x] T017 [US1] 在 `apps/api/src/core/http/app.ts` 实现请求标识、REST 路由前缀、Problem Details 错误处理、OpenAPI 与服务注入接缝。
- [x] T018 [US1] 在 `apps/api/src/features/health/health.routes.ts` 实现 `/api/v1/health/live` 和 `/api/v1/health/ready` REST 资源。
- [x] T019 [US1] 在 `apps/api/src/server.ts` 实现启动、结构化日志与优雅停机。

**检查点**：用户故事 1 可在没有数据库的环境下测试错误路径，在 CI 数据库服务中验证成功路径。

---

## 阶段 4：用户故事 2 - 启动移动端空壳（优先级 P1）

**目标**：Android 优先、兼容 iOS 导出的 Linger 启动空壳可构建。

**独立测试**：配置检查确认应用身份和平台；Android/iOS Expo 资源导出成功。

### 用户故事 2 测试

- [x] T020 [P] [US2] 创建 `scripts/check-mobile-config.mjs`，验证 `apps/mobile/app.json` 中的名称、slug、scheme、应用标识和平台范围。

### 用户故事 2 实现

- [x] T021 [P] [US2] 创建 `apps/mobile/src/theme/tokens.ts`，定义最小颜色、间距和排版 token。
- [x] T022 [US2] 创建 `apps/mobile/App.tsx` 和 `apps/mobile/index.ts` 对应的启动界面，只显示 Linger 标识与基础状态。
- [x] T023 [US2] 创建 `apps/mobile/app.json`，设置 `Linger`、`linger`、`com.squiddz.linger`，仅声明 Android 与 iOS。
- [x] T024 [US2] 在 `apps/mobile/package.json` 增加 `doctor`、`config:check`、`export:android` 和 `export:ios` 脚本。

**检查点**：移动端空壳不包含登录、业务导航、媒体或编辑器依赖。

---

## 阶段 5：用户故事 3 - 一条命令执行质量门禁（优先级 P2）

**目标**：本地与 CI 使用相同检查，缺少 Docker/Android 环境时明确跳过而不产生虚假成功。

**独立测试**：`pnpm verify` 执行静态检查、类型、测试、构建、移动端配置与导出；数据库检查由单独的 CI 作业执行。

- [x] T025 [US3] 在根 `package.json` 实现 `verify`，按工具链、静态检查、类型、测试、构建、移动端配置和导出顺序执行。
- [x] T026 [US3] 创建 `.github/workflows/ci.yml`，使用 Node 26、JDK 17、pnpm 12.23.0，并运行相同的静态门禁。
- [x] T027 [US3] 在 `.github/workflows/ci.yml` 增加 PostgreSQL 19/pgvector 数据库作业，执行两次迁移、真实连通性测试和 API 就绪测试。

**检查点**：任一门禁失败时命令和 CI 均返回非成功状态。

---

## 阶段 6：用户故事 4 - 复现数据库初始化（优先级 P3）

**目标**：PG19 容器和迁移执行器可重复初始化，不创建业务表。

**独立测试**：在可用数据库上连续执行两次迁移均成功，第二次为空操作。

- [x] T028 [US4] 创建 `apps/api/drizzle/0000_enable_pgvector.sql`，只执行 `CREATE EXTENSION IF NOT EXISTS vector`。
- [x] T029 [US4] 创建 `apps/api/src/scripts/migrate.ts`，按文件名顺序执行未应用 SQL，并在事务中记录到迁移表。
- [x] T030 [US4] 创建 `apps/api/test/database.integration.test.ts`，在存在 `DATABASE_URL` 时验证连接和迁移幂等性，否则明确标记为跳过。

**检查点**：本地没有 Docker 时测试标记为跳过；CI 必须实际执行。

---

## 阶段 7：收尾与交付

**目的**：补充运行说明并完成验证。

- [x] T031 [P] 创建中文 `README.md`，记录安装、API 启动、数据库、移动端和跳过规则。
- [x] T032 将 `spec.md` 状态更新为已批准，运行 `pnpm install`、`pnpm verify`、`git diff --check` 和 Spec Kit 一致性检查，修复发现的问题。

---

## 依赖与执行顺序

- **阶段 1** 无依赖，可立即执行。
- **阶段 2** 依赖阶段 1；阶段 2 阻塞全部用户故事。
- **US1** 依赖阶段 2；先测试后实现。
- **US2** 依赖阶段 2，可与 US1 并行，不修改相同文件。
- **US3** 依赖 US1 与 US2 的脚本存在。
- **US4** 依赖阶段 2 和 API 数据库适配器结构。
- **收尾** 依赖所有已选用户故事完成。

## 并行机会

- T002-T005 可并行创建根级配置、工具链脚本和容器定义。
- T006-T008 可并行创建三个工作区包。
- T010-T012 可并行编写不同目录的测试。
- US1 与 US2 的实现涉及不同目录，可由不同开发者并行推进。
- T020、T021 与 T028 可并行处理移动端配置检查、视觉 token 与迁移 SQL。

## 实现策略

1. 完成阶段 1 和阶段 2，建立可安装、可检查的工作区。
2. 先完成 US1，取得可测试的最小 API 价值。
3. 完成 US2，得到移动端空壳。
4. 完成 US3 与 US4，使验证和数据库初始化可复现。
5. 最后补充 README、执行完整验收并勾选任务。

## 备注

- `[P]` 仅表示计划上可并行，不代表本会话会使用并行子代理。
- 缺少 Docker 时不得伪造数据库成功；缺少 Android SDK 时不执行设备启动，但保留配置、Doctor 与资源导出验证。
- 测试任务先于实现任务，失败测试用于确认验收边界真实生效。
