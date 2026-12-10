# Linger 工程基座快速验收指南

## 前置条件

- Node.js 26.13.1
- pnpm 12.23.0
- JDK 17
- Docker Desktop，且 Docker 引擎已经启动
- Android Studio、Android SDK、Platform Tools、Emulator，以及用于交互式启动验收的模拟器或设备

## 安装并验证工具链

```powershell
nvm use 26.13.1
pnpm install
pnpm toolchain:check
```

预期：Node 和 Java 主版本分别为 26 和 17。

## 在数据库不可用时启动 API

```powershell
$env:DATABASE_URL = 'postgresql://linger:linger@localhost:5432/linger'
pnpm dev:api
```

在另一个终端中：

```powershell
Invoke-RestMethod http://localhost:3000/api/v1/health/live
```

预期：`status` 为 `ok`，响应包含非空 `requestId`。

## 启动数据库并验证就绪恢复

```powershell
pnpm db:up
pnpm db:migrate
pnpm db:migrate
Invoke-RestMethod http://localhost:3000/api/v1/health/ready
```

预期：第二次迁移为空操作；就绪检查返回 `status: ok` 和 `checks.database: ok`。使用
`pnpm db:down` 停止容器。

## 验证数据库不可用路径

保持 API 运行，停止数据库，然后请求就绪检查：

```powershell
pnpm db:down
try { Invoke-RestMethod http://localhost:3000/api/v1/health/ready } catch { $_.ErrorDetails.Message }
```

预期：返回 HTTP 503，错误码为 `not_ready`；存活检查仍然成功。

## 启动移动端空壳

```powershell
pnpm dev:mobile
```

根据已安装的原生工具选择 Expo 开发构建或 Expo Go。预期：显示 Linger 启动界面，不发起认证、
日记或 AI 请求。

## 完整验证

```powershell
pnpm verify
```

预期：工具链检查、静态检查、类型检查、测试、API 与契约构建、Expo Doctor、Android 导出和
iOS 导出全部成功。

## 故障排查

- 提示 `Unsupported Node version`：执行 `nvm use 26.13.1`。
- 提示 `Unsupported Java version`：选择已安装的 Microsoft OpenJDK 17，或设置 `JAVA_HOME`。
- 就绪检查返回 `503`：检查 `pnpm db:up`、容器健康状态和 `DATABASE_URL`。
- Android 导出失败：执行 `pnpm --filter @linger/mobile doctor`，清理 Expo 缓存，并确认当前
  Java 运行时为 JDK 17。
- Windows 不执行原生 iOS 编译；本增量只要求完成配置和 JavaScript 资源导出。
