# 邀请维护 CLI 契约

CLI 直接连接 `DATABASE_URL`，不需要 API 运行。所有命令输出 JSON，不输出 OTP、Bearer token、
SMTP 密码或完整数据库连接串。

## 创建邀请

```powershell
pnpm invite:create -- --email user@example.com
pnpm invite:create -- --email user@example.com --expires-in-days 7
```

输出：

```json
{
  "id": "invitation-uuid",
  "email": "user@example.com",
  "status": "issued",
  "source": "cli",
  "expiresAt": "2026-12-18T10:00:00.000Z",
  "createdAt": "2026-12-11T10:00:00.000Z",
  "reused": false
}
```

同一邮箱已有有效邀请时返回现有记录，`reused` 为 `true`，退出码为 0。

## 查看邀请

```powershell
pnpm invite:list
pnpm invite:list -- --status issued
```

输出邀请数组；默认按创建时间倒序。过期但状态仍为 `issued` 的记录在输出时视为
`effectiveStatus: "expired"`。

## 撤销邀请

```powershell
pnpm invite:revoke -- --id invitation-uuid
```

成功时输出更新后的邀请和 `"revoked": true`；不存在的邀请以退出码 1 失败。

## 退出码

- `0`：命令成功。
- `1`：参数无效、数据库不可用或目标邀请不存在。
- `2`：缺少必需的 `DATABASE_URL` 运行配置。
