# Zashboard-SB

An independently maintained, sing-box-only derivative of [Zashboard](https://github.com/Zephyruso/zashboard), based on v3.30.0 with v3.22.0 compatibility references. Not an official release of Zashboard or sing-box.

基于 Zashboard v3.30.0 的 sing-box 专用轻量化静态前端，保留原作者 Zephyruso 的 MIT 版权与许可证。原始说明见 [README.upstream.md](README.upstream.md)，第三方资源见 [THIRD_PARTY_NOTICES.md](public/THIRD_PARTY_NOTICES.md)。首次正式版构建候选；通过许可、历史、实机审核后方可发布。

## Features / 功能

- sing-box Clash API：流量、内存、连接、代理组、延迟、日志、规则及 DNS 诊断。
- 三图侧栏滚动、多实例、移动端、主题、PWA。无额外后端或宿主机控制。
- 面板及内核 Stable 版本检查；内核仅提示，绝不自行升级。
- 面板原生升级需同源 `/ui/`、API 认证、已生效的自有发布地址及完整备份；不会自动升级。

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

GitHub Actions `candidate-build.yml` 生成候选 ZIP、SHA256、安全审计、已安装依赖清单及许可文本。保留供应链发布时间策略及 Critical/High 门禁。构建清单包含开发依赖，不等同于精确浏览器 bundle SBOM；零高危告警不等于零风险。

## Deployment / 部署

将 dist ZIP 内容放入 sing-box `external_ui` 指向的目录；先备份旧目录及浏览器设置，核对 SHA256，再在隔离环境验收。不提交 `config.json`、API secret、cache.db 或导出设置。原生 UI 升级使用内核启动时加载的下载地址，不校验 ZIP 哈希，也不自动回滚。原有地址若指向其他项目，不得直接调用升级按钮。

Release 和开源审核步骤见 [docs/RC1-release.md](docs/RC1-release.md)。首次 Stable 的版本号为 1.0.0；构建候选不等于已批准发布。
