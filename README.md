# Zashboard-SB

An independently maintained, sing-box-only static dashboard derived from [Zashboard](https://github.com/Zephyruso/zashboard) v3.30.0, with v3.22.0 compatibility references. Not an official sing-box or Zashboard release.

基于 Zashboard v3.30.0 的 sing-box 专用轻量化静态前端，支持 Clash、Hybrid 和 Native 三种 API 模式，适用于 Linux、Windows、macOS 和容器等部署环境。保留原作者 Zephyruso 的 MIT 版权及许可证。原始说明见 [README.upstream.md](README.upstream.md)，资源与依赖许可见 [THIRD_PARTY_NOTICES.md](public/THIRD_PARTY_NOTICES.md)。

## 功能 / Features

| 功能 | Clash | Hybrid | Native |
| --- | --- | --- | --- |
| 流量、内存、连接与日志 | 支持 | 支持 | 支持 |
| 代理组、节点选择、关闭连接 | 支持 | 支持 | 支持 |
| 自定义 URL 延迟测试 | 支持 | 支持 | 不提供 |
| 内核配置的原生异步测速 | 不提供 | 本版未启用 | 支持 |
| 规则、DNS 查询及缓存清理 | 支持 | 支持 | 不提供 |
| 在线面板升级（同源 Clash /ui/） | 支持 | 支持 | 不提供 |

三种模式共用同一静态前端，无额外后端、宿主机管理或自动内核升级。原生接口仅在认证及 API version 4 验证通过后启用（尚未适配 `sing-box 1.15.0-beta` 的 API version 6）；CI 互操作基线已更新至 sing-box 1.14.11（v1.1.0/v1.1.1 历史实测见 [收口记录](docs/native-release-closeout.md)）。

### 原生订阅与测速

- Native 和启用对应原生选项的 Hybrid 按通道重连。断流后先释放旧请求，再退避重试，连续失败最多重试 7 次。认证或权限错误需要先更正配置。切换后端会取消旧任务，不重放节点切换、关闭连接或测速请求。
- 原生日志只在日志页可见时订阅。离开或隐藏页面会停止接收并清空面板内的日志列表。返回时从内核获取当前保留的日志，期间已被内核淘汰的记录无法补回。Clash 日志行为保持不变。
- Native 全局测速按出口标签去重，跳过代理组及不适用的出口。面板同时等待最多两个结果，单个出口最长等待 15 秒。测速由内核异步执行，面板停止等待不能撤回内核已经接受的任务。测速期间避免同时使用其他客户端测速，以免时间戳混淆。
- Linux 上，Native 统计显示 sing-box 进程常驻内存（RSS），Clash 统计估算 Go 堆和栈用量。两者都不能直接代表容器总用量。Hybrid 按实际启用的统计来源显示标签。

## 部署 / Deployment

- **Clash：** 保留已有 `experimental.clash_api` 配置，面板填写 Clash API 的地址、端口及 secret。
- **Hybrid：** 保留 Clash API，另外配置 `services` 中的 Native API（`type: api`）；在后端设置内填入第二个 API 地址及独立 secret，确认两端对应同一内核，并选择实际需要的 Native 功能。
- **Native：** 可只启用 Native API，无需 Clash 监听端口。通过独立静态站点访问同一份 dist，选择 Native API，填写地址、端口和 secret。该模式不提供 Clash 专属规则、DNS 及面板在线升级入口。
- 9090（Clash）和 9091（Native）只是示例。实际地址、端口和 CORS origin 均按部署修改。优先使用可信管理网、强 secret 和必要的防火墙限制，禁止公开无认证的控制器。HTTPS 面板应使用兼容的 HTTPS API。
- 静态文件可通过独立 Web 服务部署；Clash 模式也可使用 `external_ui` 指向 dist 内容。Native API 配置示例和安全边界见 [API 兼容性说明](docs/sing-box-api-compatibility.md)（其中历史开发计划不是当前功能清单）。

### 从旧版在线升级

在现有 Clash 同源 `/ui/` 面板上确认已生效的 `external_ui_download_url` 为：

`https://github.com/wstxwd007/zashboard-sb/releases/latest/download/dist.zip`

先在 UI 目录以外备份旧版文件和配置，再检查新版本并确认升级。保留原下载 detour；旧地址若指向其他项目不可直接升级。内核原生 UI 更新不会校验 ZIP SHA256，也不会自动回滚。结果不确定时，先检查版本和日志，不自动重试。升级仅更新面板，不修改内核或 API 配置。

## Build / 构建

Node.js 24、锁定 pnpm 11.20.0、Python 3.9+：

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm type-check
pnpm test:sb
python3 test/package-static-test.py
python3 test/release-engineering-test.py
pnpm exec eslint .
pnpm build
python3 scripts/release-inventory.py
python3 scripts/package-static.py
```

候选 CI 生成静态 ZIP、SHA256、安全审计、依赖清单和许可文本。保留 Critical/High 门禁和正式发布前的完整性校验。已安装依赖清单包含开发依赖，不等同于精确浏览器 bundle SBOM；零高危告警不等于零风险。

正式发布使用既有 `release.yml` 工作流，详见 [发布工程历史说明](docs/RC1-release.md)。候选构建不是正式 Release，不提交真实配置、API secret、cache.db 或导出设置。
