# Isolated Native API interoperability

The candidate branch runs an additional read-only integration job against the pinned official sing-box v1.14.9 Linux AMD64 glibc release. The release asset SHA-256 is recorded in the workflow and checked before executing the binary. It is fetched directly from SagerNet releases.

The test starts a disposable core with a random loopback port, an ephemeral secret, a direct outbound, and no dashboard download. It checks missing/incorrect authentication, CORS preflight for an explicit allowed origin, unary GetVersion, and two short SubscribeStatus streams. It stops and removes its temporary process/configuration on exit. It neither contacts nor changes a production instance.

A passing job is evidence of real Node gRPC-Web interoperability and the server's CORS response, not proof of browser runtime behavior, resource savings, or a production Native Driver. The development-only wire probe remains outside the static bundle.

The official API configuration and protocol references are pinned to v1.14.9. A later integration job should exercise a standard ConnectRPC client, real browser CORS and reconnect, and connection event decoding under controlled traffic before enabling Hybrid in the UI.
