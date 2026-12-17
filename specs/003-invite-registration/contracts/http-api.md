# 注册与登录接口契约

所有路径相对于 `/api/v1`。请求使用 JSON，错误沿用 Problem Details。当前隐私政策版本取部署配置 `CURRENT_PRIVACY_VERSION`。开发环境可访问 `/api/v1/docs` 查看动态 OpenAPI。

## 受邀注册

1. `POST /email-verification-challenges` 传入 `email` 和 `purpose: "register"`。合法请求返回 202 和 `{"status":"accepted"}`，不保证投递。注册和登录共享邮箱冷却和小时配额，各自只接受最新的六位验证码。
2. `POST /registration-verifications` 提交以下请求。邀请码为区分大小写的 16 位随机字符串，示例无效。验证码验证成功即消费，即使邀请码错误也须重新获取验证码。

```json
{
  "email": "user@example.com",
  "code": "012345",
  "invitationCode": "Example_Code-123"
}
```

成功返回 201，响应含一次性的 `registrationToken` 和以秒计的 `expiresIn`（600）。此时未创建账号，也未占用邀请码。

3. `POST /users` 传入 `registrationToken`、`password` 和 `privacyConsentVersion`。注册和登录的密码长度均为 8 至 128 个 UTF-16 代码单元，不接受纯空白，保留首尾空格。密码或政策版本校验失败可在资格到期前重试。成功返回 201，会话结构同登录。注册失败不会额外消耗邀请码。

## 登录、资料与退出

- `POST /sessions` 必传 `email`、`privacyConsentVersion`。密码登录传 `method: "password"` 和 `password`。验证码登录先请求 `purpose: "login"` 的验证码，再传 `method: "email_code"` 和 `code`。兼容旧客户端省略 `purpose` 或验证码登录的 `method`。不能混用两种凭据。
- 登录成功返回 201，包含 `sessionToken`、`expiresAt` 和 `user`。用户字段为 `id`、`email`、`nickname`、`status`、`privacyConsentVersion`、`createdAt`。旧账号无密码时仅支持验证码。
- 以下请求携带 `Authorization: Bearer <sessionToken>`。注销当前会话后不能继续使用该凭证。

| 请求                     | 成功结果                                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------- |
| GET /users/me            | 200，返回当前用户                                                                                  |
| PATCH /users/me          | 仅接受 `{"nickname":"小铃铛"}`，去除首尾空白后长度 1 至 254，禁止控制字符，返回 200 和更新后的用户 |
| DELETE /sessions/current | 204，无响应体，其他设备保持登录                                                                    |

## 失败与重试

- 400 `validation_error` 表示字段不符合契约，`privacy_consent_required` 表示提交的版本已失效。
- 401 `invalid_credentials` 统一表示凭据或资格无效，含邀请码冲突、重复注册和凭证重放。已禁用账号凭据验证通过后返回 `account_disabled`。会话无效返回 `unauthenticated`。
- 429 `rate_limited` 表示触发邮箱或 IP 限流，应稍后重试。
