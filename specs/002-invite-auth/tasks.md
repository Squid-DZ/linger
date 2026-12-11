# 任务：邀请制邮箱认证

**输入**：`specs/002-invite-auth/` 下的规格、计划、研究、数据模型和接口契约

**测试策略**：规格要求自动化测试，所有用户故事先写失败测试再实现。

## 阶段 1：基础设施与阻塞前置

**目的**：准备依赖、配置、共享契约、数据库结构和公共认证基础设施。

- [x] T001 在 `apps/api/package.json` 和 `pnpm-lock.yaml` 固定 `@fastify/rate-limit` 11.3.0、`nodemailer` 10.6.6 与 `@types/nodemailer` 8.0.2，并允许必要的安装脚本。
- [x] T002 [P] 在 `docker-compose.yml` 增加 `axllent/mailpit:v1.34.1`，暴露 1025/8025，并在 `.env.example` 增加认证和 SMTP 非秘密默认值。
- [x] T003 [P] 创建 `apps/api/drizzle/0001_invite_auth.sql`，实现用户、邀请、验证挑战和会话表；字段约束引用 `data-model.md` 的 `用户.id`、`用户.email`、`用户.status`、`用户.privacy_consent_version`、`用户.created_at`、`用户.updated_at`、`邀请.id`、`邀请.email`、`邀请.source`、`邀请.status`、`邀请.expires_at`、`邀请.accepted_at`、`邀请.revoked_at`、`邀请.created_at`、`邀请.updated_at`、`邮箱验证挑战.id`、`邮箱验证挑战.email`、`邮箱验证挑战.invitation_id`、`邮箱验证挑战.otp_digest`、`邮箱验证挑战.attempts`、`邮箱验证挑战.expires_at`、`邮箱验证挑战.consumed_at`、`邮箱验证挑战.created_at`、`会话.id`、`会话.user_id`、`会话.token_digest`、`会话.expires_at`、`会话.last_seen_at`、`会话.revoked_at`、`会话.created_at`。
- [x] T004 [P] 创建 `packages/contracts/src/auth.ts` 和 `packages/contracts/test/auth.test.ts`，定义挑战、会话、当前用户、邮箱与错误码契约。
- [x] T005 [P] 更新 `packages/contracts/src/index.ts`，导出认证 schema 与推导类型。
- [x] T006 [P] 更新 `apps/api/src/core/config/env.ts` 和 `apps/api/test/config.test.ts`，校验认证、SMTP、隐私版本和 pepper 配置，不记录秘密值。
- [x] T007 [P] 创建 `apps/api/src/features/auth/auth.crypto.ts` 和 `apps/api/test/auth.crypto.test.ts`，实现 OTP HMAC、定时安全比较、随机 OTP、Bearer token 生成和 token 摘要。
- [x] T008 [P] 创建 `apps/api/src/features/auth/mailer.ts` 和 `apps/api/test/auth.mailer.test.ts`，实现可注入 Mailer、SMTP 实现和测试内存实现。
- [x] T009 创建 `apps/api/src/features/auth/auth.repository.ts`，封装用户、邀请、挑战和会话的事务化数据访问。
- [x] T010 创建 `apps/api/src/features/auth/auth.context.ts` 与 `apps/api/src/features/auth/auth.plugin.ts`，实现 Bearer 会话鉴权和请求用户上下文。

**检查点**：认证依赖、表结构、共享契约、加密、邮件、仓储和鉴权基础可独立测试。

---

## 阶段 2：用户故事 1 - 邮箱 OTP 首次账号开通与登录（P1）

**目标**：受邀用户可以请求 OTP、完成首次账号创建并获得会话；已有启用用户也可使用 OTP 登录。

**独立测试**：有效邀请和已知用户产生可验证挑战；未受邀邮箱得到相同外部响应但没有邮件；正确 OTP 创建用户和会话。

### 测试

- [x] T011 [P] [US1] 在 `packages/contracts/test/auth.test.ts` 和 `apps/api/test/auth.api.test.ts` 编写挑战请求、会话响应和限流契约测试。
- [x] T012 [P] [US1] 在 `apps/api/test/auth.integration.test.ts` 编写邀请注册、老用户登录、未受邀邮箱、隐私版本、过期和尝试上限测试。

### 实现

- [x] T013 [US1] 在 `apps/api/src/features/auth/auth.service.ts` 实现验证码资格判断、冷却、限流、OTP 生成和 Mailer 调用；约束引用 `data-model.md` 的 `邮箱验证挑战.email`、`邮箱验证挑战.invitation_id`、`邮箱验证挑战.otp_digest`、`邮箱验证挑战.attempts`、`邮箱验证挑战.expires_at`、`邮箱验证挑战.consumed_at`。
- [x] T014 [US1] 在 `auth.service.ts` 实现并发安全的 OTP 消费、邀请接受、用户创建或激活和会话创建事务。
- [x] T015 [US1] 创建 `apps/api/src/features/auth/auth.routes.ts`，实现 `POST /api/v1/email-verification-challenges` 与 `POST /api/v1/sessions`。
- [x] T016 [US1] 更新 `apps/api/src/core/http/app.ts`，注册认证路由、IP 限流插件、公开错误码和认证日志 redact。

**检查点**：用户故事 1 可通过真实 PostgreSQL 和内存 Mailer 独立验收。

---

## 阶段 3：用户故事 2 - 使用会话访问受保护资源（P1）

**目标**：有效会话可以读取当前用户；缺失、过期、撤销和禁用用户的会话被拒绝。

**独立测试**：`GET /api/v1/users/me` 只返回当前会话用户，不接受客户端 `user_id`。

### 测试

- [x] T017 [P] [US2] 在 `apps/api/test/auth.api.test.ts` 编写无 Bearer、有效 token 和限流响应测试。
- [x] T018 [P] [US2] 在 `apps/api/test/auth.integration.test.ts` 增加用户禁用、撤销会话和 `last_seen_at` 更新测试。

### 实现

- [x] T019 [US2] 在 `auth.repository.ts` 实现有效会话查询和用户状态校验；约束引用 `data-model.md` 的 `用户.status`、`会话.token_digest`、`会话.expires_at`、`会话.last_seen_at`、`会话.revoked_at`。
- [x] T020 [US2] 在 `auth.plugin.ts` 完成 Bearer 解析、摘要查询、请求用户注入和 15 分钟 `last_seen_at` 节流更新。
- [x] T021 [US2] 在 `auth.routes.ts` 实现 `GET /api/v1/users/me`，响应只包含当前会话用户。

**检查点**：受保护资源和用户边界可独立验收。

---

## 阶段 4：用户故事 3 - 退出并撤销当前会话（P1）

**目标**：退出当前设备立即撤销该会话，多设备会话互不影响。

**独立测试**：撤销后原 token 立即返回 401，另一设备的 token 继续有效。

### 测试

- [x] T022 [P] [US3] 在 `apps/api/test/auth.api.test.ts` 增加退出测试，并在 `apps/api/test/auth.integration.test.ts` 增加 token 重放和多会话测试。
- [x] T023 [P] [US3] 在 `apps/api/test/auth.integration.test.ts` 增加撤销传播测试。

### 实现

- [x] T024 [US3] 在 `auth.repository.ts` 实现当前会话撤销；约束引用 `data-model.md` 的 `会话.revoked_at`。
- [x] T025 [US3] 在 `auth.routes.ts` 实现 `DELETE /api/v1/sessions/current`，成功返回 204。

**检查点**：会话撤销和多设备行为可独立验收。

---

## 阶段 5：用户故事 4 - 维护者签发和撤销邀请（P2）

**目标**：维护者通过 CLI 创建、查看和撤销邮箱邀请。

**独立测试**：CLI 创建邀请后可用于 OTP 注册；撤销后不能使用；重复创建返回现有有效邀请。

### 测试

- [x] T026 [P] [US4] 创建 `apps/api/test/invite.integration.test.ts`，验证创建、重复创建、列表和撤销邀请。

### 实现

- [x] T027 [US4] 创建 `apps/api/src/scripts/invite.ts`，实现 `create`、`list`、`revoke` 子命令和 JSON 输出；约束引用 `data-model.md` 的 `邀请.email`、`邀请.source`、`邀请.status`、`邀请.expires_at`、`邀请.accepted_at`、`邀请.revoked_at`。
- [x] T028 [US4] 更新根 `package.json` 和 `apps/api/package.json`，增加 `invite:create`、`invite:list`、`invite:revoke` 脚本。

**检查点**：邀请维护无需 API 或管理员后台即可独立验收。

---

## 阶段 6：收尾与安全验证

- [x] T029 更新 `README.md` 和 `specs/002-invite-auth/quickstart.md`，记录 Mailpit、配置、邀请、登录、退出和故障排查。
- [x] T030 创建 `apps/api/test/auth.logging.test.ts`，验证 Authorization、OTP、SMTP 密码和邮箱验证码不进入日志。
- [x] T031 更新 `apps/api/package.json` 的 `test:db` 以显式运行迁移、认证和邀请集成测试，并更新 `apps/api/test/database.integration.test.ts`，验证 `0001_invite_auth.sql` 在隔离 schema 中可应用且重复执行安全。
- [x] T032 运行 `pnpm install`、`pnpm verify`、`pnpm verify:db`、`docker compose config`、`git diff --check` 和 Spec Kit 一致性检查，修复发现的问题并勾选全部任务。

---

## 依赖与执行顺序

- 阶段 1 阻塞全部用户故事。
- US1 依赖认证仓储、加密、邮件、契约和数据库表。
- US2 依赖 US1 生成的会话；可先使用 US1 测试夹具创建会话。
- US3 依赖 US2 的鉴权上下文。
- US4 可在阶段 1 后与 US1-US3 并行开发，但最终验证依赖认证表。
- 收尾依赖全部用户故事完成。

## 并行机会

- T002-T008 可在不同文件中并行实现。
- T011、T017、T022、T026 位于不同测试文件，可并行编写。
- US4 邀请 CLI 与 US1 认证服务可在仓储结构稳定后并行推进。

## 实现策略

1. 完成数据库、契约、配置、加密、邮件和鉴权基础。
2. 完成 US1，取得可运行的最小认证闭环。
3. 完成 US2 和 US3，确保身份访问和退出可靠。
4. 完成邀请 CLI。
5. 完成日志、数据库和全量质量验收。

## 备注

- 本增量不实现密码、公开注册、JWT、refresh token、账号删除或日记业务。
- 所有数据库测试继续使用唯一 schema，不依赖 public schema 当前状态。
- 缺少 Docker 时数据库测试只能跳过；完成验收必须使用当前已运行的 PostgreSQL 19。
