# Standard Native API client (API version 4)

This development checkpoint uses pinned @bufbuild/protobuf 2.13.0, @connectrpc/connect 2.1.2 and @connectrpc/connect-web 2.1.2. The added integrity values and peer graph are from the archived upstream Zashboard 3.22.0 lockfile; the existing lock entries are preserved. Frozen install, audit and notice inventory must pass CI.

The minimal service descriptor represents public RPC names, wire field identifiers and types documented by the sing-box 1.14.9 service contract. It was independently assembled from the interface, not copied from the official GPL dashboard or its generated client. This is not a legal opinion about protocol schema licensing; review before public release. Source reference: https://github.com/SagerNet/sing-box/blob/v1.14.9/daemon/started_service.proto.

Client: src/api/native/client.ts. Explicit endpoint, Bearer authentication, no redirects or ambient cookies, strict API-version gate, session-wide cancellation, finite unary deadlines, caller-controlled stream cancellation, exact bigint counters. No implicit fallback, automatic write replay or credential storage. Current standard client is not yet invoked by the Vue dashboard. Only version, status and initial connection reset are included in the isolated real-core test at this checkpoint. Group, log, mode and mutation methods require separate controlled integration coverage before exposing UI controls.

Do not release Native or Hybrid until browser transport, state adapters, backend pairing, capability gates, real traffic, UI regression, static deployment paths and license/security gates pass. Existing Clash mode remains the only shipped mode.
