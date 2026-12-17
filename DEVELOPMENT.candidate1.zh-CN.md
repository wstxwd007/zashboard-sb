# Zashboard-SB v1.0.0-candidate.1 开发与验收记录

**状态：SOURCE CANDIDATE / 不具备生产发布资格**

## 基线与范围
- 用户上传的 zashboard-3.30.0.zip 为主线；3.22.0 为历史兼容参考。
- 原始许可证 LICENSE 保留。原版 UI 布局、主题、虚拟列表、图表与连接历史结构保留。
- 专用于官方 sing-box Clash API。原生 gRPC 未迁入；不强制引入任何常驻代理服务。
- 未访问或修改 RB5009、生产 UI、配置、证书、DNS、路由或仓库。

## 实际修改
- sing-box 官方版本串识别；未知/非 sing-box 拒绝建立会话；单驱动。
- 删除 dae 驱动、原生认证、专属页面、Honk 状态卡及不适用的 Provider/Rule Hit 概览卡。
- 删除无用 HTTP 请求实现：Provider、内核升级/重启、配置重载、Smart 等；不支持的公共 facade 保留拒绝型 stub，避免破坏既有 UI 类型引用。
- 模式配置写入限制为单一 mode 字段，依据配置实际 mode-list 展示；恢复额外日志级别；恢复旧自定义全局组存储键的读取与缺省回退（本轮无专门设置编辑器）。
- REST Bearer 与 WS token 保留；WebSocket 原生实现，有限指数退避、异常帧忽略、关闭取消定时器；删除原重连库及类型包。
- 保留多实例、现有 Clash API 配置与本地历史；不迁移原生 gRPC/dae 后端；旧设置需先导出。
- 禁止上游自动更新和默认上游发布工作流。

## 源码规模（物理行，非构建体积）
| 指标 | 上游 3.30.0 | 本候选 |
|---|---:|---:|
| src TS/TSX/Vue/CSS 文件数 | 269 | 254 |
| src TS/TSX/Vue/CSS 行数 | 41,887 | 36,084 |
| package.json 直接 dependencies | 34 | 32 |

相较基线，物理源码行减少 5,803（13.9%）。此统计含注释及空行。

## 验收结果
| 项目 | 结果 |
|---|---|
| Node 独立 contract/socket 单元测试 | PASS 7/7 |
| TypeScript AST 语法检查（含 Vue script，不含 template 编译） | PASS 243 文件 |
| 本地模块引用存在性检查 | PASS 1125 处 |
| package.json / pnpm 锁文件直接依赖 specifier 一致性 | PASS |
| 完整 vue-tsc / ESLint / Vite 构建 | PENDING |
| 实际 UI 浏览器 / WebSocket / sing-box 1.14.4 / RB5009 验收 | PENDING |
| 1.15 Stable 兼容性 | PENDING |
| 依赖漏洞审计、构建体积与 gzip 测量 | PENDING |

当前环境有 Node 22.16.0 和全局 TypeScript，但无 pnpm、项目 node_modules，registry.npmjs.org 无法解析。不能生成真实 dist，也不能宣称完整编译通过。Windows 可运行 Build-Candidate.ps1（建议 Node 24 + Corepack）。该脚本要求安装、类型检查、独立测试、Lint 均通过才构建；不触及生产。原版浏览器集成测试夹具未完整重写，不能作为验收证据。

## 剩余限制
- 为降低重构风险，部分通用 capability 键、历史设置项、语言文本、Provider 和 Smart 通用 UI / 类型仍留在源码中，但不适用 API 已拒绝或不调用。尚未达到彻底消除全部遗留代码的目标。
- 能力表以 v1.14.4 官方接口为依据，不是动态探测每个端点。1.15 需正式版复验。
- WebSocket 重试耗尽后需要重新连接后端或刷新页面；没有实机长时间验证。
- 未测浏览器历史设置迁移、前端性能、请求数量及实际 bundle。

## 建议的实机验收
先用独立 UI 目录/浏览器配置，检查登录、四种 WS、节点选择和测速、规则读取、模式切换、连接关闭及 DNS 操作。禁止未经授权替换 /etc/sing-box/ui；不修改 config.json / cache.db / 证书及路由。

## API 核验依据
- https://github.com/SagerNet/sing-box/blob/v1.14.4/experimental/clashapi/server.go
- https://github.com/SagerNet/sing-box/blob/v1.14.4/experimental/clashapi/provider.go
- https://github.com/SagerNet/sing-box/blob/v1.14.4/experimental/clashapi/ruleprovider.go
- https://github.com/SagerNet/sing-box/blob/v1.14.4/experimental/clashapi/configs.go
- https://github.com/SagerNet/sing-box/blob/v1.14.4/experimental/clashapi/cache.go
- https://github.com/SagerNet/sing-box/blob/v1.14.4/experimental/clashapi/api_meta.go

## 变更清单（生成报告前）
修改 38，删除 23，新增 7 个文件。

### 修改
- `README.md`
- `index.html`
- `package.json`
- `pnpm-lock.yaml`
- `src/App.vue`
- `src/api/clash.ts`
- `src/api/http.ts`
- `src/assembly/backend.ts`
- `src/assembly/config.ts`
- `src/assembly/driver/index.ts`
- `src/assembly/driver/types.ts`
- `src/assembly/logs.ts`
- `src/assembly/overview.ts`
- `src/assembly/proxies/actions.ts`
- `src/assembly/rules.ts`
- `src/assembly/session.ts`
- `src/assembly/version.ts`
- `src/components/connections/ConnectionDetails.vue`
- `src/components/controls/ProxiesCtrl.tsx`
- `src/components/overview/OverviewCardSettingsDialog.vue`
- `src/components/settings/backend/BackendForm.vue`
- `src/components/settings/backend/BackendManager.vue`
- `src/components/settings/backend/BackendSettings.vue`
- `src/components/settings/backend/DnsDiagnostics.vue`
- `src/components/settings/general/ZashboardSettings.vue`
- `src/config/settings-items.ts`
- `src/constant/index.ts`
- `src/helper/backend-actions.ts`
- `src/helper/proxies.ts`
- `src/helper/utils.ts`
- `src/store/settings.ts`
- `src/store/setup.ts`
- `src/types/index.d.ts`
- `src/views/OverviewPage.vue`
- `src/views/RulesPage.vue`
- `src/views/SetupPage.vue`
- `test/mock-server.mjs`
- `vite.config.ts`

### 删除
- `.github/workflows/deploy.yml`
- `src/api/dae-auth.ts`
- `src/api/dae.ts`
- `src/assembly/capabilities.ts`
- `src/assembly/dae.ts`
- `src/assembly/driver/clash.ts`
- `src/assembly/driver/dae.ts`
- `src/assets/images/dae.jpg`
- `src/assets/images/honk.svg`
- `src/assets/images/metacubex.jpg`
- `src/components/dae/DaeConfigPanel.vue`
- `src/components/dae/DaeDnsPanel.vue`
- `src/components/dae/DaeEntryPanel.vue`
- `src/components/dae/DaeGeoDataPanel.vue`
- `src/components/dae/DaeRoutingPanel.vue`
- `src/components/dae/DaeRuntimePanel.vue`
- `src/components/overview/HonkStatsCard.vue`
- `src/components/overview/ProviderTrafficOverview.vue`
- `src/components/overview/RuleHitCountCard.vue`
- `src/components/proxies/DaeEntryModal.vue`
- `src/components/settings/backend/DaeConfigModal.vue`
- `src/types/dae.d.ts`
- `test/mock-dae-server.mjs`

### 新增
- `Build-Candidate.ps1`
- `README.upstream.md`
- `src/api/singbox-socket.ts`
- `src/assembly/driver/singbox.ts`
- `src/assembly/singbox-contract.ts`
- `src/assets/images/sing-box.svg`
- `test/singbox-contract.test.mjs`
