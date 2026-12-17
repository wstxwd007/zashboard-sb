# RC1 开源、发布与升级说明

## 基线与边界

Candidate 4 R2 实机通过（CI 49979741606）；本补丁从 Candidate 2 + 已交付补丁重建源码。真实 Git 历史、远端 HEAD、用户重新生成的 pnpm 锁文件不在本地环境；不覆盖锁文件、不修改依赖。RC1 版本为 1.0.0-rc.1。三图与测速功能不在本轮改动范围。不开启自动内核升级、宿主机管理、额外容器或后端。

## 开源审批清单（必须人工通过）

1. 运行之前交付的 RC1 preflight 工具，核查 Git refs、历史文件、Actions 日志；补查不可获取日志、Artifacts、Issue、提交作者邮箱及仓库设置。只传脱敏报告。
2. 原 MIT LICENSE 必须保留。字体文件与原版一致不等于完整授权链：NotoColorEmoji-flagsonly.ttf（SHA256 bccb829e97ca446771231993cf5bff3449974851201c497be6d6d52e906aae7b）及 TwemojiMozilla-flags.woff2（SHA256 c030920068cc493d59cc8c21ff29000b7a3676c40414cba7e7a5780d02f41cbf）需确认子集来源、许可全文、衍生字体命名/版权要求；原版截图、图标、历史资源一并核查。参考 https://github.com/googlefonts/noto-emoji 和 https://github.com/mozilla/twemoji-colr/blob/master/LICENSE.md 。未解决之前保持私有，不发布资产。
3. 审核 CI 生成的 dependency-licenses.json 和 dist 内 THIRD_PARTY_LICENSES.txt；确认许可证、缺失或 UNKNOWN 项、实际 bundle、非 npm 资源。installed-dependencies.cdx.json 是已安装包清单（含开发依赖），不宣称准确的 bundle 依赖图，也不证明许可证合规。
4. 真实 CI、浏览器、RB5009 实机回归及安全审计通过后，仓库所有者独立批准可见性变更；不要提前运行 gh repo edit。启用 Release 环境审批（GitHub 套餐支持时）、保护 main、限制写权限、开启 2FA，建议启用不可变 Release。禁止重新上传同版本资产。

## Release 工作流

普通 push 只运行 candidate-build.yml，不发布。RC1 构建成功后下载 artifact，审核 ZIP、SHA256、审计报告和依赖清单。完成上述全部审批、公开仓库后，手动触发 release.yml：输入同一 main HEAD 的成功 candidate-build run ID、与 package.json 完全一致的版本及 RELEASE APPROVED。工作流确认 CI 来源/提交、完整性、ZIP 路径、依赖安全门禁和版本文件，先创建 draft、上传资产、再发布。写权限仅发布 job。该审批文本不是自动合规证明。RC 使用 prerelease，不更新 latest；首个稳定版需另行验收并修改版本为 1.0.0，重新构建后才可发布 Stable。

## 原生升级边界

v1.14.4 官方源：experimental/clashapi/api_meta_upgrade.go 的 POST /upgrade/ui；server.go 使用启动配置；configs.go 不返回下载地址；server_resources.go 直接解压覆盖、失败可能清空 UI，且不能依赖它验证 ZIP 路径/哈希。发布侧检查不能等价为终端安装时验证。链接：https://github.com/SagerNet/sing-box/tree/v1.14.4/experimental/clashapi 。

仅在 Stable Release 已发布并审核之后，将配置中的 external_ui_download_url 改成 https://github.com/wstxwd007/zashboard-sb/releases/latest/download/dist.zip ，保留原下载 detour。先备份配置和 UI、用 sing-box check 验证配置、安排维护窗口使配置生效（可能需要重启），确保当前网络可回滚。RC1 本身先走已验证的手动 ZIP 部署，不调用原生升级。配置未生效时不要在 UI 确认。保留原始备份在 UI 外部。API 必须启用强 secret，限制 LAN 管理访问，不公开到 WAN。

浏览器使用固定 GitHub API URL、无认证信息、24 小时成功缓存，启动/重新可见时检查及支持手动更新；失败保留已知版本，不自动升级。仅同源 /ui/ 页、已认证 sing-box、明确输入下载地址并确认完整备份后才能发起单次原生升级。发起前重新检查版本及后端身份。HTTP 成功并且同源新版本 marker 一致才显示成功；失败或结果不确定不得自动重试。PWA 仅请求本 UI scope 的更新，不清除其他站点数据。无法证明运行内核实际下载地址、原生升级无原子切换/自动回滚、并发标签页需由操作者避免。必要时恢复 UI 备份并使用无痕窗口。

内核提醒不执行 POST /upgrade，不改二进制，不调宿主机，默认只看 Stable。GitHub API 访问依赖浏览器网络，不走 sing-box 下载 detour 的强制路由。RC1 的真实 Release 检测和原生升级尚待实机；在第一个 Stable 产物发布前面板升级按钮不会可用。

## RC1 R2 (1.0.0-rc.2)

- RC1 CI 50003940826, commit 7cc9abfb1f8550000e34ca89521bc84b3291714b, passed; real device showed core 1.14.4 and latest detected 1.14.9. The 95 path findings in seven Actions logs were confirmed by the owner as GitHub runner paths. No secret-rule findings, not a proof of complete absence. No need to repeat the unchanged history review; review new commits/logs before making public.
- `releases/latest` 404 is ambiguous: a second unauthenticated repository metadata request distinguishes an accessible public repository without a latest stable release from inaccessible/private/absent repositories. Rate limits and other errors are separate; only a successful cached result displays a cached timestamp. An unavailable channel cannot authorize native upgrade. A confirmed no-stable result clears the old cached release. All requests use fixed public endpoints without credentials.
- `bundle-license-review.json` is a new CI artifact: Vite main output module IDs yield conservative positive package name/version evidence, correlated against the installed-package license inventory. No absolute paths are exported. It does not cover every worker, CSS, copied assets or inlined module, so non-matches are not a license exemption. A missing main output inventory fails candidate packaging. Do not release merely because this report exists.
- RC1 installed-package inventory showed 17 missing separate license files. Review the new main output report and actual package archives, including embedded license comments and upstream copyright text, before distribution. Exact flag subset provenance is still unresolved. Do not substitute a generic license template for actual copyright notices. Removed Earth notice applies only to the current distribution; preserve historical notices where historical assets exist.
- Source and all Release assets remain private until explicit owner approval after license and repository metadata review. No core upgrade, RouterOS changes, or additional runtime dependency.

## First stable candidate (1.0.0)

- The package version is now 1.0.0 for a **private build candidate**, not approval or publication. RC1 is already installed and supports comparison against a Stable 1.0.0. No intermediate R2 installation is required.
- Use `python scripts/collect-release-licenses.py --out <new-directory> --install-notices` on the owner machine with `gh` authenticated. It fetches pinned license texts, verifies Git blob identity, and compares both existing fonts against upstream file metadata. Review the JSON and Twemoji history; a byte match to Zashboard alone does not prove original subset lineage. If evidence is incomplete, stop before release. Copy the license texts into the source only after review; do not publish private evidence or font downloads.
- First Stable staging requires the actual main bundle license report and the four named font-license texts in the ZIP. The report is also attached to Release. These checks cannot determine legal compliance or replace review of non-main chunks, worker, CSS, assets, historical resources, or the repo settings. CI generates `workbox-marker-review.json` comparing emitted markers to installed module version-marker files; review this evidence (do not equate internal marker strings to npm versions without evidence).
- After private CI passes, independently review the latest artifacts, new commits/logs, history resources and repository metadata. Only after explicit release approval change visibility and dispatch `release.yml` with the successful run ID and version `1.0.0`. Never publish a prerelease as `latest` or overwrite a tag. Test anonymous download and checksum.
- Back up current UI/config outside the served directory; set `external_ui_download_url` to the fixed own-release URL, preserve detour, validate configuration, arrange reload/restart. Open the existing RC1 at its own `/ui/` origin, force version check and confirm URL/backup. Click native upgrade once, verify marker and refresh. Do not upload or extract the new ZIP on the production host. If upgrade is uncertain, inspect marker and logs before retrying; recover from existing backup if necessary. Native upgrade still does not enforce digest verification or rollback.
