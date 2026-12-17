# Zashboard-SB v1.0.0-candidate.2 开发验收

状态：SOURCE CANDIDATE，完整构建和 RB5009 联调 PENDING；禁止作为生产 dist 部署。

## 实施范围

基线为用户提供的 candidate.1 源码 ZIP；原始 v3.30.0、v3.22.0 ZIP 保留。保留 Vue/TS/Vite、sing-box Clash API 和静态部署架构，不引入 Rust、WASM、常驻后端。保留连接、代理、日志、规则、图表、DNS、主题、国旗字体、多实例。未连接或修改生产设备、配置、缓存、证书、DNS、路由及任何远端仓库。

本轮实际删除 EarthGlobeCard、earth 渲染和城市库 Worker、贴图（约 872 KiB 的磁盘占用）、外部 UI 字体加载和字体选择、已无引用的规则命中图表、内核升级及配置重载弹窗、不支持的端口/TUN/升级设置页面。卡片排序旧存储值自动滤除废弃卡片；系统字体取代原文字字体选择，本地国旗字体保留。删除 7 个直接依赖（6 dependencies、1 devDependency），并移除已确认不共享的对应 lock 条目；未重新生成完整锁文件，可能留有不再可达的传递依赖条目。去除不适用操作 UI，保留 DNS/FakeIP 缓存操作。部分 Provider、Smart、通用类型、能力开关及旧设置兼容代码仍在，未声称全部清除。可选 IP 地理诊断仍可能联网。

## 规模对照（源代码物理行，非 bundle）

| 项目 | v3.30.0 | candidate.1 | candidate.2 |
|---|---:|---:|---:|
| src TS/TSX/Vue/CSS 文件 | 269 | 254 | 235 |
| src TS/TSX/Vue/CSS 物理行 | 41,887 | 36,084 | 31,488 |
| 直接 dependencies | 34 | 32 | 26 |
| 直接 devDependencies | 23 | 23 | 22 |

相比原始版本减少 10,399 行（24.83%），相比 Candidate 1 减少 4,596 行（12.74%）。不包含构建压缩率、运行内存或 CPU 收益结论。

## 已执行的验收

- Node 独立单元/源码约束测试 10/10 PASS，见 test/singbox-contract.result.txt（API contract/WS 原测试 7 项，本轮 3 项源码约束）。
- Python 打包脚本临时夹具 3/3 PASS（真实生成测试 ZIP、校验 SHA256、拒绝敏感文件、拒绝缺失 JS 引用），见 test/package-static.result.txt。夹具产物不交付，不能证明 Vite 构建通过。
- TypeScript AST 脚本语法检查 224 文件，1030 处本地模块引用存在性检查，0 错误；不含 Vue template 完整编译和类型检查，见 test/source-static.result.json。
- package.json / pnpm 锁文件 importer specifier 对照一致；GitHub Actions YAML 可解析，权限 contents: read。
- 当前环境 Node v22.16.0；registry.npmjs.org 域名无法解析，无 pnpm 或完整项目 node_modules。因此真实 Vite、完整 vue-tsc、ESLint、锁文件 frozen 安装、依赖审计、GitHub CI 执行和实际浏览器测试 PENDING。

## 构建交付机制

新增 `.github/workflows/candidate-build.yml`，推送 main / candidate/** 或手动触发，Node 24、项目锁定 pnpm，依次执行 frozen 安装、类型检查、10 项测试、3 项打包夹具测试、ESLint、Vite 和真实 ZIP 打包。任何前置失败均不上传候选 dist。生成 dist.zip、SHA256、build-metrics.json（实际 JS/CSS/HTML 原始及 gzip 字节、静态文件数、ZIP 字节）、依赖审计 JSON / stderr / 退出码。审计只报告，不作为无漏洞证明。没有 Release、Docker Push、SSH、生产部署步骤；尚未远端运行。Windows 同样可用 Build-Candidate.ps1（需 Python 和 Corepack）。

## 后续门禁

1. 远端 CI 真实构建、完整 lint/typecheck、依赖审计并处理高风险问题。
2. 独立浏览器及 sing-box 1.14.4 API 兼容验收，检查节点切换、延迟、四种 WebSocket、连接关闭、规则及 DNS；确认不支持的操作不显示、不产生请求风暴。
3. 原版用户设置迁移、移动端交互、长时间内存与后台行为。保留生产 UI 直到用户批准切换。
4. sing-box 1.15 Stable 发布后再实机验收，未预设不存在的 API。

部署与回滚见 README.md，上一版完整报告保留在 DEVELOPMENT.candidate1.zh-CN.md。
