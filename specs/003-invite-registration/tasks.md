# 实施任务

2026-12-17 规格与计划已通过。先完成基础契约，再依次验证各场景，最后执行回归。

- [x] T001 在 packages/contracts/src/auth.ts 和 apps/api/drizzle/0002_registration.sql 定义用途、注册资格和昵称，覆盖 FR-005、FR-007。
- [x] T002 [US1] 在 apps/api/src/scripts/invite.ts 和认证仓储实现单次邀请码签发、列出与撤销，验证列表不含明文，覆盖 FR-001。
- [x] T003 [US1] 在 apps/api/src/features/auth 实现双重验证和原子注册，在 apps/api/test/auth.integration.test.ts 验证重放、过期及并发，覆盖 FR-002、FR-003。
- [x] T004 [US2] 在同一认证模块实现密码及验证码登录，验证旧账号、禁用与退出，覆盖 FR-004、FR-005。
- [x] T005 [US3] 在认证路由、服务和仓储实现本人昵称修改及权限测试，覆盖 FR-006。
- [x] T006 更新 README.md 与动态 OpenAPI，检查日志脱敏、类型、构建、迁移与自动化测试，覆盖 FR-007。
