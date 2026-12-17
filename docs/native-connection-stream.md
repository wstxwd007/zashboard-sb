# Native connection stream reducer (development checkpoint)

Based on the public protocol and observed server behavior in sing-box v1.14.9:
- https://github.com/SagerNet/sing-box/blob/v1.14.9/daemon/started_service.proto
- https://github.com/SagerNet/sing-box/blob/v1.14.9/daemon/started_service.go

Independent TypeScript state reducer, not copied server or official dashboard implementation. Not wired into the deployed UI.

- Every new stream must start with a reset. Initial NEW events may describe active or already closed connections.
- NEW and metadata-bearing CLOSED carry authoritative totals. UPDATE carries byte deltas; zero updates are meaningful.
- A metadata-free CLOSED preserves the last known totals and marks them incomplete, rather than inventing final values.
- Preserve signed 64-bit nonnegative counters as bigint. Do not silently convert to JavaScript number or assume deltas are a per-second speed.
- Ignore callbacks from old stream generations; clear on disconnect or invalid event; require new reset after desynchronization.
- Bound closed history by newest close timestamp; do not cap active connections. No per-event full active list traversal. A caller may choose a lower closed history capacity.
- Snapshot rows are shallow frozen; nested generated metadata must be treated as immutable by transport adapters.
- Unit tests cover reset, reconnect, duplicate events, stale callbacks, unknown updates, overflow, closed history, and final totals.

Next: review the licensing of generated protocol descriptors, pin compatible ConnectRPC dependencies and validate a real isolated 1.14.x API service before wiring Native mode into the Vue UI. No production server or API credentials needed by these unit tests.
