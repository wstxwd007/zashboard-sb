# sing-box API compatibility and Native/Hybrid engineering

Baseline: sing-box v1.14.x (`v1.14.9` initial / `v1.14.11` current CI baseline, `daemon/started_service.proto`, `APIVersion = 4`). Reference: Zashboard v3.22.0's Native client (MIT project). Note: sections below (`v1.0.1 scope` and `v1.1.0 milestone`) are historical engineering plans; Clash, Hybrid, and Native modes are now shipped in `v1.1.1` (see `README.md` and `docs/native-release-closeout.md` for current capabilities and test evidence). The read-only lab under `test/native-api/` remains unbundled.

Upstream references (pin the protocol to the tested core version, not a moving testing branch):

- https://github.com/SagerNet/sing-box/blob/v1.14.11/daemon/started_service.proto
- https://sing-box.sagernet.org/configuration/service/api/
- https://github.com/SagerNet/sing-box/tree/v1.14.11/experimental/clashapi
- https://github.com/Zephyruso/zashboard/tree/v3.22.0

## Capability ownership (target, not shipped Native implementation)

| Capability | Clash | Native | Hybrid target owner |
| --- | --- | --- | --- |
| version and status | version + traffic/memory streams | GetVersion + SubscribeStatus | Native |
| connections | full snapshot stream | SubscribeConnections event stream | Native |
| connection close | DELETE | CloseConnection / CloseAllConnections | Native |
| logs | logs stream | SubscribeLog; GetDefaultLogLevel | Native |
| proxies | proxies snapshot + select | SubscribeGroups / SubscribeOutbounds + SelectOutbound | Native |
| arbitrary test URL / timeout, individual delay | Clash delay APIs | URLTest has outboundTag only | Clash |
| native configured URLTest | Clash delay API semantics differ | URLTest | Native when explicitly requested |
| clash mode | configs | GetClashModeStatus / SubscribeClashMode / SetClashMode | Native |
| rule display, DNS query, cache flushes | supported | no matching RPC in pinned StartedService | Clash |
| panel upgrade | existing same-origin /upgrade/ui flow | Native dashboard download/update lifecycle, not a matching manual RPC | only on the UI's owning service |
| STUN/network quality | no equivalent standard route | dedicated RPC streams | Native, later |
| kernel binary upgrade, restart and file configuration | not implemented by target API | no matching StartedService RPC | none |
| Smart weights / Provider mutation / GEO update / writable TUN fields | absent/no-op/unsupported | no matching StartedService RPC | none |

A native group URLTest is not interchangeable with a synchronous arbitrary node latency result. Do not display a fake millisecond result or imply every individual node is selectable. Preserve existing valid Clash functions. Do not assume all features of the current 1.14.x are available in older cores; unsupported methods should be reported and gated based on actual capability. A successful HTTP status alone is not proof that an operation was performed.

## v1.0.1 scope

- Revert the unpublished browser chart and buffer changes; leave overview settings and chart counts/layout unchanged.
- Coalesce concurrent automatic proxy refreshes and repeated startup version queries. Explicit refresh and mutation-related requests remain separate. Retain socket shutdown and session guards. No polling interval or streaming sampling frequency change.
- Delete obsolete backend entries from the shared settings catalog (therefore also custom settings and settings search); remove several unused core control facades and stubs. Keep existing browser data, group settings and supported Clash operations. Existing hidden preference keys are left harmless rather than deleting user storage. Do not remove browser-side GeoIP/ASN resources.
- FakeIP flush requires explicit confirmation and cancels if the active backend changed. Core release hint is installation-independent. Stable version heading has no commit suffix.
- The new `test/native-api` lab is read-only, manually initiated, and never used by the shipping client. It sends only GetVersion and SubscribeStatus over binary gRPC-Web, requests a 1 s interval (nanoseconds in the historical client), samples three status messages, and cancels. It is a bounded diagnostic probe, not the production protocol implementation. It does not persist or print the secret. No new runtime deps.

## Isolated Native API smoke

Use a **test instance** with a Native API service. Do not replace the production `experimental.clash_api` object or add a duplicate top-level `services` key. Merge an `api` service into the existing `services` array. Example using a separate test IP, replace secrets and allowed origins with your actual test values:

```json
{
  "services": [
    {
      "type": "api",
      "tag": "native-api-lab",
      "listen": "127.0.0.1",
      "listen_port": 9091,
      "secret": "REPLACE-WITH-A-UNIQUE-TEST-SECRET",
      "access_control_allow_origin": ["http://127.0.0.1:18790"],
      "dashboard": false
    }
  ]
}
```

This binds to loopback and is only directly reachable on the same host. For a remote LAN test, bind to a specific trusted management IP, restrict firewall access and CORS to the chosen browser origin, and never expose an unauthenticated controller to the Internet. HTTPS origins need HTTPS API transport (mixed-content restrictions); private-network access may need the corresponding server setting and browser permission. Use `sing-box check -c <test-config>` before starting the test instance. Do not modify/restart the production instance for this lab. A build may omit features; confirm actual API response rather than inferring support from version alone.

CLI (does not validate browser CORS):

```powershell
# PowerShell: enter a temporary test secret without putting it on the command line.
$ss = Read-Host 'Test Native API secret' -AsSecureString
$env:SINGBOX_NATIVE_SECRET = (New-Object System.Net.NetworkCredential('', $ss)).Password
try { node test/native-api/probe.mjs http://127.0.0.1:9091 3 }
finally { Remove-Item Env:SINGBOX_NATIVE_SECRET -ErrorAction SilentlyContinue; Remove-Variable ss }
```

Browser (real browser gRPC-Web and CORS): from repository root, run `python -m http.server 18790 --bind 127.0.0.1 --directory test/native-api`, then open `http://127.0.0.1:18790/probe.html`. Enter API base and secret and click start. Stop the local server when done. Check actual returned version/API version, three samples and cancellation. This browser origin is for the lab only; the future Hybrid UI served by the Clash port needs its own origin permitted.

## Next implementation milestone: v1.1.0 Native & Hybrid beta

1. Generate or author an interoperable, licensed minimal protocol schema from the pinned official contract. Compare old v3.22.0 definitions and actual supported RPCs; do not redistribute unreviewed GPL-covered source as MIT. Reuse the standard browser Protobuf/ConnectRPC approach; audit exact versions and regenerate lockfile in a candidate branch. Do not ship the lab's small hand-written wire parser as production transport.
2. Add `clash`, `native`, `hybrid` backend types with separate address/secret, preserve old records by migration, probe each endpoint before commit. Never silently attach a second core just because the version matches. Require explicit pairing confirmation. No simultaneous subscriptions for the same feature. Old links and setups must continue to work without new fields. Native-only must not fall back to arbitrary Clash address.
3. Route a feature to exactly one verified owner per session. Start with one shared `SubscribeStatus` stream (traffic, memory, totals, counts), then implement connections delta reducer with initial reset, duplicates, reconnect, close and 64-bit counters. Match UI ordering and semantics; do not infer inbound/outbound counts equal the old active connection list. Convert data into the existing UI model without lying about unavailable fields. Preserve log history/reset semantics and existing preference handling.
4. Add group/outbound mapping, native selection and mode, URLTest semantics, and logs. In Hybrid use Clash for arbitrary URL/timeout tests, rules, DNS, cache operations. Route writes by verified ownership; never retry uncertain writes via the other channel. Explicitly distinguish channel outage and partial feature unavailability. Reconnect and stale-request guards must be bound to an immutable backend/session snapshot. Limit subscriptions and confirm HTTP/1.1 browser connection budget (v3.22.0 used a WebSocket transport for permanent streams); review current server support and security before reusing it. No unchecked automatic fallback or duplicate cross-channel requests.
5. Make UI asset paths work under `/ui/`, `/dashboard/` and independent static hosting. Keep existing `/ui/` update flow bound to actual owning Clash origin; native service update lifecycle is different and must not be advertised as a manual upgrade endpoint. For Hybrid keep 9090 as the familiar entry and optional Native port 9091 as the API; both are examples, not fixed defaults. Do not share writable dashboard directories across services without evidence that their download lifecycles are compatible.
6. Candidate tests: existing Clash suite on released and target core, isolated Native-only and paired Hybrid; startup/reconnect/auth/CORS/PNA/HTTPS; one stream per feature and no duplicates; backend switch with delayed read and uncertain writes; chart count 1/2/3, folded sidebar, theme and saved preferences; proxy/connection/log behavior; native update semantics. Compare identical workload CPU, RSS, bytes/sec, API request counts and active subscriptions on native Linux and container (including ARM64) before claiming resource savings. Maintain the public release and high/critical security and license gates.

Do not publish incomplete Native support as v1.0.1. Keep the production RB5009 running the existing stable UI and current API until the candidate is verified. The lab can run independently of any panel deployment.

## Upstream protocol tracking (v1.14.11 & v1.15.0-beta)

- **sing-box `v1.14.11` (stable)**: `daemon/started_service.proto` has no changes compared to `v1.14.9` and `APIVersion` remains `4`. CI interoperability workflows have been bumped to `v1.14.11`.
- **sing-box `v1.15.0-beta.6` (pre-release)**: `APIVersion` is bumped to `6` in `daemon/started_service.go`. `daemon/started_service.proto` adds unified VPN status/auth RPCs, `TailscaleReauthenticate`, `USBIPServerStatus.readOnly`, and an optional `Log.defaultLevel = 3` field. None of the 13 core RPCs consumed by `src/api/native/client.ts` change wire layout, but because the client enforces `NATIVE_API_VERSION === 4` fail-closed, Native mode will currently decline `1.15.0` cores until `1.15.0` stabilizes and is explicitly verified against a real core.
