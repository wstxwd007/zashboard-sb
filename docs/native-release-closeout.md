# Three-mode release closeout

Current stable release: `v1.1.1` (`a0527992c448773cd98d02c8b58d52c265494d6c`). Historical v1.1.0 baseline: `328ffa7960857d8209cf2d4e4ac92e8a205a0753`.

The earlier Native foundation documents are historical checkpoints, not the current product capability list. Native-only and Hybrid browser tests passed on Linux AMD64; Linux ARM64, Windows AMD64, and macOS 26 ARM64 passed core API smoke tests during the `v1.1.1` candidate cycle (not browser tests). RouterOS ARM64 remains pending physical acceptance and stays marked unverified until online upgrade testing is completed on hardware.

## Resource evidence
The resource workflow compares three independently configured real sing-box processes in balanced order (three repetitions; `v1.1.0` evidence was collected on `v1.14.9`, and workflows are now bumped to `v1.14.11`). Each mode has no-client idle/load and client idle/load phases, identical eight local tunnels and 16 echo rounds. It records process CPU time, per-core CPU percentage, sampled RSS and received application bytes; a report is valid only after all nine trials complete. The benchmark uses protocol clients, not the dashboard or full network-wire accounting. Do not infer RouterOS savings from Linux x86 results. Compare raw repetitions and separate baseline versus client overhead; no predetermined performance benefit or arbitrary pass threshold.

## Release gate
Keep the existing manual approval workflow and immutable assets. Require same-head build/security evidence, isolated real browser regression, cross-platform core smoke, resource report, third-party license and protocol schema review, documented compatibility limitations, and real RouterOS acceptance (or explicitly mark that platform unverified). Do not switch latest or alter production before approval. The owner authorized `v1.1.0`/`v1.1.1` publication before RouterOS physical acceptance; that platform remains explicitly marked unverified until the owner completes the online upgrade test. Existing publish workflow and security/ZIP/license gates remain intact.

## v1.1.0 / v1.1.1 evidence and v1.14.11 baseline

Real-core benchmark run 50101422081 (sing-box `1.14.9`) passed all nine trials (three per mode). Under the identical 2 MiB echo workload the median received application bytes were Clash 28,298, Hybrid 11,458, Native 11,436. Core CPU was approximately 0.25% of one logical core in each mode (short sample and clock granularity); median load RSS was 58.23, 60.59 and 60.19 MiB respectively. These are protocol-client measurements, not browser CPU, exact network wire bytes, or RouterOS evidence. No resource advantage is guaranteed.

CI interoperability workflows (`native-interop.yml`, `native-platforms.yml`, `native-resource.yml`) have been updated to pin official `sing-box v1.14.11` assets (`APIVersion = 4`, unchanged `daemon/started_service.proto` vs `v1.14.9`). Re-run candidate CI on the updated branch before tagging any subsequent release.
