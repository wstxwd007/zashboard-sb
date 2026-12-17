# Three-mode release closeout (candidate only)

Baseline: 328ffa7960857d8209cf2d4e4ac92e8a205a0753. Stable channel remains v1.0.0. No production changes.

The historical Native foundation documents are checkpoints, not the current product capability list. Native-only and Hybrid browser tests passed on Linux AMD64; Windows AMD64 and Linux ARM64 passed core API smoke tests, not browser tests. macOS ARM64 was cancelled on the initial matrix. RouterOS ARM64 remains pending physical acceptance.

## Resource evidence
The resource workflow compares three independently configured real sing-box 1.14.9 processes in balanced order (three repetitions). Each mode has no-client idle/load and client idle/load phases, identical eight local tunnels and 16 echo rounds. It records process CPU time, per-core CPU percentage, sampled RSS and received application bytes; a report is valid only after all nine trials complete. The benchmark uses protocol clients, not the dashboard or full network-wire accounting. Do not infer RouterOS savings from Linux x86 results. Compare raw repetitions and separate baseline versus client overhead; no predetermined performance benefit or arbitrary pass threshold.

## Release gate
Keep the existing manual approval workflow and immutable assets. Require same-head build/security evidence, isolated real browser regression, cross-platform core smoke, resource report, third-party license and protocol schema review, documented compatibility limitations, and real RouterOS acceptance (or explicitly mark that platform unverified). Do not switch latest or alter production before approval. The feature release is numbered v1.1.0. The owner has authorized publication before RouterOS physical acceptance; this platform must be explicitly marked unverified until the owner completes the online upgrade test. macOS cancellation is not a passing result. Existing publish workflow and security/ZIP/license gates remain intact.

## v1.1.0 resource and platform evidence

Real-core benchmark run 50101422081 passed all nine trials (three per mode). Under the identical 2 MiB echo workload the median received application bytes were Clash 28,298, Hybrid 11,458, Native 11,436. Core CPU was approximately 0.25% of one logical core in each mode (short sample and clock granularity); median load RSS was 58.23, 60.59 and 60.19 MiB respectively. These are protocol-client measurements, not browser CPU, exact network wire bytes, or RouterOS evidence. No resource advantage is guaranteed. The benchmark-only lint correction does not change runtime code.
