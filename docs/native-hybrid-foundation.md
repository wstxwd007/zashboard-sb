# Native / Hybrid foundation (development only)

This increment is based on the reconstructed v1.0.1 API compatibility patch. It does not enable Native or Hybrid in the shipped UI. Existing Clash settings, overview and stable update behavior are untouched.

## Implemented and tested

- `capability-routing.ts`: immutable per-session capability ownership from explicit verified capability evidence. Native-only and Clash-only cannot cross channels. Hybrid requires explicit endpoint pairing; the boolean is a caller attestation, not automatic proof of server identity. Missing capability stays unavailable. No retry/fallback after a dispatched write. UI upgrade additionally requires the existing same-origin hosting and backup safeguards; routing alone does not authorize it.
- `shared-status.ts`: session-scoped shared source for future traffic/memory/count consumers, with cached last sample while active, last-consumer cancellation, disposal, and serialized shutdown/reopen. The source must respect AbortSignal and finish only after stream closure. Errors are reported without automatic reconnect. A stalled transport must be handled by its own deadline; the primitive does not force-close an uncooperative transport. Error reporters must not throw. No production invocation yet.
- `native-ownership.test.mjs`: five deterministic mock tests; no real native server contacted.

## Reference policy

Use the pinned sing-box core API contract as primary source, SagerNet/sing-box-dashboard as a behavioral reference, and Zashboard v3.22.0 as a Vue architecture reference. Do not copy GPL implementation code or distribute unreviewed generated protocol files under an MIT-only claim. Before integration, independently review schema/code generation licensing and exact dependency versions.

## Next integration gate

1. Run the existing read-only Native probe against an isolated sing-box 1.14.9 instance, both CLI and actual browser. Record API version, status stream, authentication, CORS, cancellation, and transport limits. See `docs/sing-box-api-compatibility.md`.
2. Implement a standard ConnectRPC transport and version-pinned reviewed schema. Do not promote the laboratory frame parser to production. Preserve exact 64-bit counters at the boundary.
3. Wire a shared status source into the existing metrics facade on a development branch. Add connection delta reducer, reset/reconnect semantics and session-scoped abort. Test no duplicate streams on view changes or backend switches. Preserve existing overview settings and layout.
4. Add explicit backend pairing, authenticated capability discovery, independent credentials, partial outage indication, and separate native/clash modes. No arbitrary endpoint guessing, no implicit write failover. Keep stable /ui/ entry and validate /dashboard/ separately.
5. Implement bounded backoff in the transport only after real interoperability tests. Test HTTP/1.1 stream connection budget, browser mixed-content/CORS, and native dashboard update lifecycle. Compare actual core CPU/RSS/API bytes/request counts on identical workloads, including native and container installs. Do not claim resource reductions from mock tests.

Release v1.0.1 remains Clash-only; Native/Hybrid are future v1.1.0 candidate capabilities. No production configuration, dependencies or release changes in this increment.
