# Zashboard-SB 1.0.0-candidate.2

基于 Zashboard v3.30.0 的 sing-box Clash API 专用轻量前端，参考 v3.22.0 的 sing-box 兼容逻辑。MIT，保留原作者版权，见 LICENSE、README.upstream.md 和 public/THIRD_PARTY_NOTICES.md。

**源码候选版，完整 Vue 构建和实机验收仍待执行，不可直接覆盖生产 UI。**

## GitHub Actions 云端构建（推荐）

将本目录的内容（包括隐藏目录 `.github`）放入自己的 GitHub 仓库根目录，不要提交生产 `config.json`、密钥、缓存或证书。推送到 main 或 candidate/** 分支，或在 Actions 中手工运行 **Build sing-box static UI candidate**。构建通过后在该次运行的 Artifacts 下载 `zashboard-sb-candidate-<commit>`，里面包含 dist ZIP、SHA256、体积统计及依赖审计结果。不会自动发 Release、上传 Docker Hub 或访问路由器。依赖审计退出码需单独审核，构建成功不代表依赖无漏洞。

## 本地构建

Node.js 24 LTS、Corepack（如未安装需先安装）、项目锁定 pnpm 11.20.0 和 Python 3.9+：

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm type-check
pnpm test:sb
pnpm exec eslint .
pnpm build
python3 scripts/package-static.py
```

Windows 可执行 `powershell -ExecutionPolicy Bypass -File .\Build-Candidate.ps1`，需 `python` 在 PATH。构建和打包成功后产物位于 `artifacts/`。若任意门禁失败，不要跳过门禁或将源码 ZIP 当成 dist。

## 功能与部署

仅支持官方 sing-box Clash API，连接时填 external_controller 地址和 secret。保留常用图表、节点、连接、日志、规则、DNS 管理、主题、移动端、多实例以及本地国旗字体。移除 3D 地球与城市库下载、外部 UI 字体加载、无效内核升级与 TUN/端口编辑页面。旧卡片顺序会滤除已删除卡片；旧字体设置不再使用。外部 IP 诊断与可选地理库查询等功能仍可能使用网络，不能视为全面离线。原生 gRPC 不纳入本候选版。

将 dist ZIP 内容（不是外层目录）放入独立 UI 测试目录，先通过隔离 sing-box 实例或独立测试静态站验证。不要直接替换生产 `/etc/sing-box/ui`。测试前导出浏览器设置并备份现有 UI（含 zashboard-settings.json）。如出现问题恢复原 UI 文件并清理该 UI 作用域的旧 Service Worker 缓存；不得删除 sing-box cache.db、证书、密钥或 config.json。

验收状态见 DEVELOPMENT.zh-CN.md。
