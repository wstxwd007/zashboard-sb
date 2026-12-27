# Isolated Native API interoperability

The candidate branch runs an additional integration job against the pinned official sing-box v1.14.11 Linux AMD64 glibc release (plus cross-platform core smoke on Linux ARM64, Windows AMD64, and macOS ARM64). The release asset SHA-256 is recorded in the workflow and checked before executing the binary. It is fetched directly from SagerNet releases.

The test starts a disposable core with a random loopback port, an ephemeral secret, a direct outbound, and no dashboard download. It checks missing/incorrect authentication, CORS preflight for an explicit allowed origin, unary GetVersion, SubscribeStatus streams, ConnectRPC client operations, and real browser smoke against the built static dashboard. It stops and removes its temporary process/configuration on exit. It neither contacts nor changes a production instance.

A passing job is evidence of real Node gRPC-Web and Linux browser interoperability, not proof of resource savings or RouterOS ARM64 hardware behavior. The development-only wire probe remains outside the static bundle.

The official API configuration and protocol references are pinned to v1.14.11 (`APIVersion = 4`). See `docs/sing-box-api-compatibility.md` for `sing-box 1.15.0-beta` protocol tracking.
