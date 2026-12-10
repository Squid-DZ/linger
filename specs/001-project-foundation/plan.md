# 实施计划：Linger 工程基座

**功能分支**：`feat/001-project-foundation` | **日期**：2026-12-10 | **规格**：[spec.md](./spec.md)

**输入**：来自 `specs/001-project-foundation/spec.md` 的功能规格

**说明**：本计划已完成。用户允许在缺失 Docker 和 Android SDK 的机器上跳过对应环境验证；
静态检查、测试、构建、Expo Doctor 和 Android/iOS 资源导出已通过，数据库与设备检查留在 CI
及具备相应环境的机器执行。

## 摘要

建立一个 pnpm 工作区，包含最小 Expo 移动端空壳、Fastify REST API、共享 Zod 契约、
PostgreSQL 19/pgvector 开发数据库、可重复迁移工具、严格 TypeScript 与静态检查、健康边界的
Vitest 测试以及 CI 质量门禁。固定 Node.js 26、pnpm 12.23.0、TypeScript 6.0.3 和 JDK 17。
不加入认证、日记模型、编辑页面、媒体、地图、AI、对象存储或业务导航。

## 技术上下文

**语言/版本**：TypeScript 6.0.3，运行于 Node.js 26.13.1；Android 原生工具链使用 JDK 17.0.21

**主要依赖**：Fastify 5.12.8、Zod 4.6.7、Drizzle ORM 0.45.4、Expo 58.1.2、React Native
0.88.2、React 19.3.0

**存储**：通过 `pgvector/pgvector:pg19` 使用 PostgreSQL 19 稳定版；本增量不创建业务表

**测试**：共享契约和 API 行为使用 Vitest 5.1.2；移动端使用 Expo 导出与配置检查；CI 执行数据库
迁移冒烟测试

**目标平台**：Windows 开发、Linux CI、Android 优先移动端、兼容 iOS 的 Expo 配置与资源导出

**项目类型**：包含移动应用、服务端应用和共享包的 pnpm 工作区

**性能目标**：没有数据库时，存活检查在 2 秒内可用；数据库恢复后，就绪检查在 30 秒内恢复

**约束**：REST API 使用 `/api/v1` 前缀、复数资源名词、标准 HTTP 方法和 RFC 9457 错误结构；
响应不得包含堆栈或秘密；不得包含业务功能路由或页面；所有依赖版本固定；以 Android 为主要
平台，并在 Windows 上完成 iOS 导出

**规模/范围**：一个受邀用户产品基座；一个移动端空壳、一个 API、一个共享契约包、一个本地
数据库和一套 CI 质量门禁

## 项目宪法检查

_门禁：必须在阶段 0 研究前通过，并在阶段 1 设计完成后重新检查。_

- **规格先行增量交付**：通过。本计划只实现 `specs/001-project-foundation/spec.md`，所有产品
  行为继续暂缓。
- **用户所有权与隐私**：通过。本增量不创建用户数据或业务路由，配置不进入版本控制，错误响应
  不包含堆栈和秘密。
- **用户原文是事实源**：通过。本增量不引入日记或 AI 数据。
- **类型安全模块化单体**：通过。API、移动端和契约是独立工作区包，使用显式校验契约，不引入
  微服务。
- **可验证且可复现交付**：通过。版本固定，根级验证和 CI 覆盖静态检查、类型、测试、构建、
  移动端导出、迁移执行和数据库就绪状态。

**设计后结果**：通过。契约、迁移边界和验证设计满足全部宪法约束，无需例外说明。

## 项目结构

### 文档（本功能）

```text
specs/001-project-foundation/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── http-api.md
├── checklists/
│   └── requirements.md
└── tasks.md
```

### 源代码（仓库根目录）

```text
apps/
├── api/
│   ├── drizzle/
│   │   └── 0000_enable_pgvector.sql
│   ├── src/
│   │   ├── core/
│   │   │   ├── config/
│   │   │   ├── db/
│   │   │   └── http/
│   │   ├── features/
│   │   │   └── health/
│   │   ├── scripts/
│   │   └── server.ts
│   └── test/
└── mobile/
    ├── src/
    │   └── theme/
    ├── App.tsx
    ├── app.json
    └── index.ts

packages/
└── contracts/
    ├── src/
    └── test/

scripts/
└── check-toolchain.mjs

.github/workflows/ci.yml
docker-compose.yml
```

**结构决策**：采用三个 pnpm 工作区，因为移动客户端、服务端和共享契约具有不同运行时与构建
产物，但仍属于同一个可部署的模块化系统。功能代码按业务纵向放在 `apps/api/src/features`，
共享请求和响应结构放在 `packages/contracts`。

## 阶段 0：研究

参见 [research.md](./research.md)。版本、项目布局、健康边界、迁移、移动端空壳和 CI 决策均已
确定。

## 阶段 1：设计

- 接口契约：[contracts/http-api.md](./contracts/http-api.md)
- 基座实体与状态转换：[data-model.md](./data-model.md)
- 运行与验收指南：[quickstart.md](./quickstart.md)

## 实现顺序

1. 创建根工作区、工具链版本固定、忽略规则、质量配置和脚本。
2. 创建带测试的共享契约。
3. 创建 API 配置、数据库适配器、RESTful 健康资源和 RFC 9457 错误边界及测试。
4. 添加 PostgreSQL 19 容器和幂等迁移执行器。
5. 创建最小 Expo 移动端空壳和平台配置。
6. 添加 CI 与文档，然后执行完整本地验证。

## 复杂度跟踪

没有违反项目宪法且需要说明的例外。
